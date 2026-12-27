from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from ae.installer.build_payload import build_payload
from ae.installer.core import (
    BUNDLE_ID,
    VERSION,
    InstallError,
    default_extensions_dir,
    file_hashes,
    install_panel,
    list_backups,
    restore_backup,
    verify_backup,
    verify_payload,
)
from ae.tools import build_release

ROOT = Path(__file__).resolve().parents[3]


class InstallerCoreTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='velo-installer-test-')
        self.root = Path(self.temporary.name) / 'extensions'
        self.payload = Path(self.temporary.name) / 'payload'
        build_payload(self.payload)
        self.target = self.root / BUNDLE_ID

    def tearDown(self):
        self.temporary.cleanup()

    def test_reviewed_payload_is_valid(self):
        manifest = verify_payload(self.payload)
        self.assertEqual(VERSION, (ROOT / 'VERSION').read_text(encoding='utf-8').strip())
        self.assertEqual(manifest['version'], VERSION)
        self.assertEqual(set(manifest['files']), set(build_release.PANEL_FILES))
        self.assertEqual(len(manifest['documents']), len(build_release.GUIDE_FILES))

    def test_payload_includes_physics_plan_module(self):
        self.assertIn('js/physics-plan.js', build_release.PANEL_FILES)
        manifest = verify_payload(self.payload)
        self.assertIn('js/physics-plan.js', manifest['files'])
        report = install_panel(self.payload, self.root)
        self.assertIn('js/physics-plan.js', report['files'])
        self.assertTrue((self.target / 'js' / 'physics-plan.js').is_file())

    def test_payload_auto_derives_future_panel_files_from_release_whitelist(self):
        with tempfile.TemporaryDirectory(prefix='velo-panel-probe-') as temporary:
            panel = Path(temporary) / 'VeloAE'
            shutil.copytree(build_release.PANEL, panel)
            probe = panel / 'js' / 'future-probe.js'
            probe.write_text('window.__veloProbe = true;\n', encoding='utf-8')
            extended = tuple(build_release.PANEL_FILES) + ('js/future-probe.js',)
            destination = Path(temporary) / 'payload'
            with patch.object(build_release, 'PANEL', panel), patch.object(build_release, 'PANEL_FILES', extended):
                manifest = build_payload(destination)
            self.assertEqual(set(manifest['files']), set(extended))
            self.assertEqual(verify_payload(destination)['files']['js/future-probe.js'], hashlib.sha256(probe.read_bytes()).hexdigest())

    def test_first_install(self):
        report = install_panel(self.payload, self.root)
        self.assertTrue(report['ok'] if 'ok' in report else True)
        self.assertEqual(report['version'], VERSION)
        self.assertIsNone(report['backup'])
        self.assertTrue((self.target / 'index.html').is_file())
        self.assertFalse((self.target / '.debug').exists())
        self.assertTrue(report['settingsPreserved'])

    def test_upgrade_has_complete_backup_and_preserves_external_preferences(self):
        install_panel(self.payload, self.root)
        custom = self.target / 'legacy-custom.txt'
        custom.write_text('keep this legacy file', encoding='utf-8')
        preferences = self.root / 'preferences.json'
        preferences.write_text('{"theme":"amber"}', encoding='utf-8')
        before = file_hashes(self.target)
        report = install_panel(self.payload, self.root)
        backup = Path(report['backup'])
        self.assertEqual(file_hashes(backup / BUNDLE_ID), before)
        self.assertEqual(verify_backup(self.root, backup)['sourceVersion'], VERSION)
        self.assertEqual(preferences.read_text(encoding='utf-8'), '{"theme":"amber"}')
        self.assertEqual(len(list_backups(self.root)), 1)

    def test_tampered_payload_does_not_touch_existing_installation(self):
        install_panel(self.payload, self.root)
        before = file_hashes(self.target)
        (self.payload / BUNDLE_ID / 'index.html').write_text('<html>tampered</html>', encoding='utf-8')
        with self.assertRaises(InstallError):
            install_panel(self.payload, self.root)
        self.assertEqual(file_hashes(self.target), before)

    def test_unexpected_payload_member_is_rejected(self):
        (self.payload / BUNDLE_ID / 'unexpected.txt').write_text('unexpected', encoding='utf-8')
        with self.assertRaises(InstallError):
            verify_payload(self.payload)

    def test_debug_file_is_rejected(self):
        (self.payload / BUNDLE_ID / '.debug').write_text('<ExtensionList/>', encoding='utf-8')
        with self.assertRaises(InstallError):
            verify_payload(self.payload)

    def test_replace_failure_rolls_back_and_cleans_staging(self):
        install_panel(self.payload, self.root)
        before = file_hashes(self.target)
        original_replace = os.replace
        failed = False

        def fail_candidate(source, destination):
            nonlocal failed
            if '.velo-install-' in str(source) and not failed:
                failed = True
                raise OSError('simulated locked destination')
            return original_replace(source, destination)

        with patch('ae.installer.core.os.replace', side_effect=fail_candidate):
            with self.assertRaises(OSError):
                install_panel(self.payload, self.root)
        self.assertTrue(failed)
        self.assertEqual(file_hashes(self.target), before)
        self.assertFalse(list(self.root.glob('.velo-install-*')))

    def test_first_install_failure_leaves_no_partial_panel(self):
        original_replace = os.replace

        def fail_candidate(source, destination):
            if '.velo-install-' in str(source):
                raise OSError('simulated first-install failure')
            return original_replace(source, destination)

        with patch('ae.installer.core.os.replace', side_effect=fail_candidate):
            with self.assertRaises(OSError):
                install_panel(self.payload, self.root)
        self.assertFalse(self.target.exists())
        self.assertFalse(list(self.root.glob('.velo-install-*')))

    def test_restore_valid_backup_and_retain_original(self):
        install_panel(self.payload, self.root)
        report = install_panel(self.payload, self.root)
        backup = Path(report['backup'])
        original = file_hashes(backup / BUNDLE_ID)
        (self.target / 'js' / 'main.js').write_text('changed by a later edit', encoding='utf-8')
        restored = restore_backup(self.root, backup)
        self.assertEqual(restored['version'], VERSION)
        self.assertEqual(file_hashes(self.target), original)
        self.assertEqual(file_hashes(backup / BUNDLE_ID), original)
        self.assertIsNotNone(restored['backup'])

    def test_changed_backup_is_rejected_without_replacing_current(self):
        install_panel(self.payload, self.root)
        report = install_panel(self.payload, self.root)
        before = file_hashes(self.target)
        backup = Path(report['backup'])
        (backup / BUNDLE_ID / 'index.html').write_text('changed backup', encoding='utf-8')
        with self.assertRaises(InstallError):
            restore_backup(self.root, backup)
        self.assertEqual(file_hashes(self.target), before)

    def test_backup_outside_the_owned_directory_is_rejected(self):
        outside = Path(self.temporary.name) / 'outside'
        with self.assertRaises(InstallError):
            verify_backup(self.root, outside)

    def test_symlinked_target_is_rejected(self):
        self.root.mkdir(parents=True)
        try:
            os.symlink(self.payload / BUNDLE_ID, self.target, target_is_directory=True)
        except OSError as error:
            self.skipTest(f'Symlinks unavailable: {error}')
        with self.assertRaises(InstallError):
            install_panel(self.payload, self.root)

    def test_symlinked_backup_is_rejected(self):
        install_panel(self.payload, self.root)
        report = install_panel(self.payload, self.root)
        backup = Path(report['backup'])
        link = backup.parent / 'linked-backup'
        try:
            os.symlink(backup, link, target_is_directory=True)
        except OSError as error:
            self.skipTest(f'Symlinks unavailable: {error}')
        with self.assertRaises(InstallError):
            verify_backup(self.root, link)

    def test_default_windows_path_uses_roaming_appdata(self):
        with patch.dict(os.environ, {'APPDATA': r'C:\\Users\\Example\\AppData\\Roaming'}):
            path = default_extensions_dir('nt', Path('C:/Users/Example'))
            self.assertTrue(str(path).endswith('Adobe/CEP/extensions') or str(path).endswith(r'Adobe\CEP\extensions'))
            self.assertIn('Roaming', str(path))

    def test_cli_install_writes_a_real_report(self):
        report_path = Path(self.temporary.name) / 'report.json'
        command = [
            sys.executable, '-m', 'ae.installer.velo_installer', '--cli',
            '--payload', str(self.payload), '--target', str(self.root), '--report', str(report_path),
        ]
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(report_path.read_text(encoding='utf-8'))
        self.assertTrue(report['ok'])
        self.assertEqual(report['version'], VERSION)
        self.assertTrue((self.target / 'CSXS' / 'manifest.xml').is_file())

    def test_install_and_restore_report_monotonic_progress(self):
        steps = []
        install_panel(self.payload, self.root, progress=steps.append)
        self.assertTrue(steps)
        self.assertEqual(steps, sorted(set(steps)))
        self.assertTrue(all(0 < step < 100 for step in steps))
        report = install_panel(self.payload, self.root)
        restore_steps = []
        restore_backup(self.root, Path(report['backup']), progress=restore_steps.append)
        self.assertEqual(restore_steps, steps)

    def test_restore_requires_explicit_cli_confirmation(self):
        install_panel(self.payload, self.root)
        report = install_panel(self.payload, self.root)
        command = [sys.executable, '-m', 'ae.installer.velo_installer', '--cli', '--payload', str(self.payload), '--target', str(self.root), '--restore', report['backup']]
        result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('--yes', result.stderr)

    def test_backup_detail_keeps_footer_reachable(self):
        from ae.installer.ui import backup_detail
        backup = self.root / 'Velo-backup' / '20261106-090125-c446f48d'
        for language in ('zh', 'en'):
            detail = backup_detail(backup, language)
            self.assertIn('Velo-backup/20261106-090125-c446f48d', detail)
            self.assertNotIn(str(self.root), detail)
            self.assertNotIn('\n', detail)
            self.assertLessEqual(len(detail), 80)

    def test_text_catalogs_share_the_same_keys(self):
        from ae.installer.ui import TEXT
        self.assertEqual(set(TEXT['zh']), set(TEXT['en']))

    def test_format_percent_keeps_a_fixed_width(self):
        from ae.installer.ui import format_percent
        self.assertEqual(format_percent(0), '  0%')
        self.assertEqual(format_percent(9), '  9%')
        self.assertEqual(format_percent(10), ' 10%')
        self.assertEqual(format_percent(100), '100%')
        self.assertEqual(format_percent(-5), '  0%')
        self.assertEqual(format_percent(140), '100%')
        for value in range(-5, 140):
            self.assertEqual(len(format_percent(value)), 4)

    def test_install_blocker_explains_every_disabled_state(self):
        from ae.installer.ui import install_blocker
        self.assertEqual(install_blocker(False, str(self.root)), 'payload')
        self.assertEqual(install_blocker(True, '   '), 'path')
        occupied = Path(self.temporary.name) / 'not-a-folder'
        occupied.write_text('file in the way', encoding='utf-8')
        self.assertEqual(install_blocker(True, str(occupied)), 'blocked')
        self.assertIsNone(install_blocker(True, str(self.root)))
        with patch('ae.installer.ui.os.access', return_value=False):
            self.assertEqual(install_blocker(True, str(self.root)), 'permission')

    def test_describe_error_gives_plain_language_and_a_next_action(self):
        from ae.installer.ui import describe_error
        cases = [
            (PermissionError(13, 'Permission denied'), 'install', 'browse'),
            (InstallError('Payload checksum failed: index.html'), 'install', None),
            (InstallError('Installation path cannot be a link: /tmp/x'), 'install', 'browse'),
            (InstallError('The backup has no file manifest.'), 'restore', 'restore'),
            (OSError('simulated locked destination'), 'install', 'retry'),
            (RuntimeError('unexpected failure'), 'install', 'retry'),
        ]
        for error, action, expected_next in cases:
            for language in ('zh', 'en'):
                info = describe_error(error, language, action)
                self.assertEqual(info['next'], expected_next, (error, language))
                self.assertTrue(info['title'].strip())
                self.assertTrue(info['detail'].strip())
                self.assertEqual(info['raw'], str(error))
                self.assertNotIn(str(error), info['title'])
                self.assertNotIn('Errno', info['title'])
                self.assertNotIn('Traceback', info['title'])

    def test_native_ui_reserves_room_and_explains_disabled_install(self):
        import tkinter as tk
        from ae.installer.ui import InstallerApp, TEXT
        try:
            app = InstallerApp(self.payload, self.root)
        except tk.TclError as error:
            self.skipTest(f'Tk display unavailable: {error}')
        try:
            app.root.withdraw()
            app.root.update_idletasks()
            widths = set()
            for value in (0, 9, 10, 100):
                app._set_progress(value)
                app.root.update_idletasks()
                widths.add(app.percent_label.winfo_reqwidth())
            self.assertEqual(len(widths), 1)

            heights = {}
            for language in ('zh', 'en'):
                app.language = language
                app._refresh_text()
                app._refresh_status()
                heights[f'{language}:ready'] = app.outer.winfo_reqheight()
                app._set_status(TEXT[language]['working'], '#f2b35d')
                app._set_progress(45)
                app.root.update_idletasks()
                heights[f'{language}:working'] = app.outer.winfo_reqheight()
                app.last_error = PermissionError(13, 'Permission denied')
                app._render_error(app.last_error)
                app.root.update_idletasks()
                heights[f'{language}:error'] = app.outer.winfo_reqheight()
                self.assertEqual(app.next_action, 'browse')
                self.assertEqual(app.action_link.cget('text'), TEXT[language]['chooseFolder'])
                app.last_error = None
            self.assertEqual(len(set(heights.values())), 1, f'layout height jumped (font={app.family}): {heights}')

            app.target_text.set('')
            app.root.update_idletasks()
            self.assertIn('disabled', app.install_button.state())
            self.assertEqual(app.install_hint.cget('text'), TEXT[app.language]['block_path'])
            app.target_text.set(str(self.root))
            app.root.update_idletasks()
            self.assertNotIn('disabled', app.install_button.state())
            self.assertEqual(app.install_hint.cget('text'), TEXT[app.language]['settings'])
        finally:
            app.root.destroy()


if __name__ == '__main__':
    unittest.main()
