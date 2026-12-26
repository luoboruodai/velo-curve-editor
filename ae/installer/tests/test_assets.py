from __future__ import annotations

import os
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from ae.installer.build_installer import verify_public_archive
from ae.installer.core import VERSION, InstallError, verify_payload
from ae.installer.velo_installer import resource_path
from ae.installer.verify_assets import verify_assets

ROOT = Path(__file__).resolve().parents[3]


class AssetTests(unittest.TestCase):
    def test_version_file_and_installer_constant_are_synchronized(self):
        self.assertEqual(VERSION, '1.3.0')
        self.assertEqual((ROOT / 'VERSION').read_text(encoding='utf-8'), f'{VERSION}\n')

    def test_installer_sources_have_no_stale_version_literals(self):
        from ae.installer.ui import RELEASE_URL
        installer = Path(__file__).resolve().parents[1]
        stale = tuple(f'1.2.{patch}' for patch in (0, 1))
        for path in sorted(list(installer.glob('*.py')) + list((installer / 'tests').glob('*.py'))):
            source = path.read_text(encoding='utf-8')
            for version in stale:
                self.assertNotIn(version, source, path.name)
        self.assertTrue(RELEASE_URL.endswith(f'/releases/tag/v{VERSION}'))

    def test_frozen_icon_assets_are_valid(self):
        manifest = verify_assets()
        self.assertGreaterEqual(len(manifest['files']), 11)

    def test_ico_directory_precedes_complete_png_frames(self):
        import struct
        from ae.installer.icons import make_ico
        images = {size: (Path(__file__).parents[1] / 'assets' / f'icon{size}.png').read_bytes() for size in (16, 24, 256)}
        ico = make_ico(images)
        expected_offset = 6 + 16 * len(images)
        for index, (size, data) in enumerate(images.items()):
            width, height, _, _, _, _, length, offset = struct.unpack_from('<BBBBHHII', ico, 6 + index * 16)
            self.assertEqual((width or 256, height or 256), (size, size))
            self.assertEqual(length, len(data))
            self.assertEqual(offset, expected_offset)
            self.assertEqual(ico[offset:offset + length], data)
            expected_offset += length
        self.assertEqual(expected_offset, len(ico))

    def test_standard_pyinstaller_payload_link_is_accepted_only_exactly(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            payload = base / 'Contents' / 'Resources' / 'payload'
            payload.mkdir(parents=True)
            linked = base / 'Contents' / 'Frameworks' / 'payload'
            linked.parent.mkdir()
            linked.symlink_to('../Resources/payload', target_is_directory=True)
            with patch.object(sys, '_MEIPASS', str(linked.parent), create=True):
                self.assertTrue(os.path.samefile(resource_path('payload'), payload))
                self.assertEqual(resource_path('payload').is_symlink(), False)
            other = base / 'Contents' / 'Elsewhere' / 'other'
            other.parent.mkdir(parents=True)
            other.symlink_to('../Resources/other-payload', target_is_directory=True)
            with patch.object(sys, '_MEIPASS', str(other.parent), create=True):
                self.assertEqual(resource_path('payload'), other.parent / 'payload')
                with self.assertRaises(InstallError):
                    verify_payload(other)

    def test_privacy_scan_rejects_real_private_paths_not_standard_examples(self):
        with tempfile.TemporaryDirectory() as temporary:
            archive = Path(temporary) / 'sample.zip'
            with zipfile.ZipFile(archive, 'w') as bundle:
                bundle.writestr('example.txt', b'~/Library/Application Support/Adobe/CEP/extensions\n')
                bundle.writestr('windows.txt', b'C:/Program Files/Common Files/Adobe/CEP/extensions\n')
                bundle.writestr('ease.js', b'var outEase = 1;\nlet easeBuffer = null;\n')
            verify_public_archive(archive)
            with zipfile.ZipFile(archive, 'a') as bundle:
                bundle.writestr('private.txt', b'/Users/alice/x')
            with self.assertRaises(RuntimeError):
                verify_public_archive(archive)

    def test_privacy_scan_rejects_generic_user_paths_and_private_tokens(self):
        rejected = (
            b'/Users/alice/x',
            b'/Users/bob/Library/Preferences',
            b'C:\\Users\\alice\\AppData',
            b'C:/Users/alice/AppData',
            b'/home/alice/velo',
            b'private/verification/notes.md',
            b'see PROJECT.md',
            b'see PRODUCT.md',
            b'.tower/config',
            b'.kimi-code/state',
            b'ghp_0123456789abcdef',
            b'github_pat_0123456789',
            b'-----BEGIN RSA PRIVATE KEY-----',
        )
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            for index, sample in enumerate(rejected):
                with self.subTest(sample=sample):
                    archive = base / f'sample-{index}.zip'
                    with zipfile.ZipFile(archive, 'w') as bundle:
                        bundle.writestr('leak.txt', sample)
                    with self.assertRaises(RuntimeError):
                        verify_public_archive(archive)
                    executable = base / f'sample-{index}.exe'
                    executable.write_bytes(b'MZ' + sample)
                    with self.assertRaises(RuntimeError):
                        verify_public_archive(executable)
            named = base / 'named.zip'
            with zipfile.ZipFile(named, 'w') as bundle:
                bundle.writestr('/Users/alice/x.txt', b'clean body')
            with self.assertRaises(RuntimeError):
                verify_public_archive(named)

    def test_privacy_scan_allows_bundled_runtime_examples_only(self):
        workstation = b'/Users/x/' + b'vibe' + b'coding_prj' + b'/velo'
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            allowed = base / 'runtime.zip'
            with zipfile.ZipFile(allowed, 'w') as bundle:
                bundle.writestr(
                    'VeloInstaller.app/Contents/Resources/base_library.zip',
                    b"splitroot('C:/Users/Barney')",
                )
                bundle.writestr(
                    'VeloInstaller.app/Contents/Frameworks/libpython3.12.dylib',
                    b'/private/tmp/build C:/Users/Barney',
                )
            verify_public_archive(allowed)

            first_party = base / 'first-party.zip'
            with zipfile.ZipFile(first_party, 'w') as bundle:
                bundle.writestr(
                    'VeloInstaller.app/Contents/Resources/base_library.zip',
                    b"splitroot('C:/Users/Barney')",
                )
                bundle.writestr(
                    'VeloInstaller.app/Contents/Resources/payload/index.html',
                    b'C:/Users/alice/AppData',
                )
            with self.assertRaises(RuntimeError):
                verify_public_archive(first_party)

            for index, sample in enumerate((
                b'ghp_0123456789abcdef',
                b'see PROJECT.md',
                b'Tease curve',
                workstation,
            )):
                with self.subTest(sample=sample):
                    archive = base / f'runtime-leak-{index}.zip'
                    with zipfile.ZipFile(archive, 'w') as bundle:
                        bundle.writestr('VeloInstaller.app/Contents/Resources/base_library.zip', sample)
                    with self.assertRaises(RuntimeError):
                        verify_public_archive(archive)
                    framework = base / f'framework-leak-{index}.zip'
                    with zipfile.ZipFile(framework, 'w') as bundle:
                        bundle.writestr('VeloInstaller.app/Contents/Frameworks/libpython3.12.dylib', sample)
                    with self.assertRaises(RuntimeError):
                        verify_public_archive(framework)

            named = base / 'runtime-named.zip'
            with zipfile.ZipFile(named, 'w') as bundle:
                bundle.writestr('VeloInstaller.app/Contents/Frameworks//Users/alice/x.dylib', b'clean body')
            with self.assertRaises(RuntimeError):
                verify_public_archive(named)

    def test_installer_sources_contain_no_developer_username(self):
        installer = Path(__file__).resolve().parents[1]
        sources = sorted(list(installer.glob('*.py')) + list((installer / 'tests').glob('*.py')))
        self.assertTrue(sources)
        needles = ['vibe' + 'coding_prj', '/Users/' + 'user']
        local_user = Path.home().name
        if local_user and local_user != '/':
            needles += [f'/Users/{local_user}', f'C:/Users/{local_user}', f'C:\\Users\\{local_user}']
        for path in sources:
            source = path.read_text(encoding='utf-8')
            for needle in needles:
                self.assertNotIn(needle, source, path.name)
        builder = (installer / 'build_installer.py').read_text(encoding='utf-8')
        self.assertNotIn("b'/Users/", builder)

    def test_mac_bundle_version_is_synchronized(self):
        import plistlib
        from ae.installer.build_installer import set_mac_version
        with tempfile.TemporaryDirectory() as temporary:
            app = Path(temporary) / 'VeloInstaller.app'
            info = app / 'Contents' / 'Info.plist'
            info.parent.mkdir(parents=True)
            info.write_bytes(plistlib.dumps({'CFBundleIdentifier': 'com.velo.installer', 'CFBundleShortVersionString': '0.0.0'}))
            set_mac_version(app)
            metadata = plistlib.loads(info.read_bytes())
            self.assertEqual(metadata['CFBundleShortVersionString'], VERSION)
            self.assertEqual(metadata['CFBundleVersion'], VERSION)
            self.assertEqual(metadata['CFBundleIdentifier'], 'com.velo.installer')

    def test_windows_version_resource_is_synchronized(self):
        from ae.installer.build_installer import windows_version_text
        text = windows_version_text()
        expected = tuple(int(part) for part in VERSION.split('.')) + (0,)
        self.assertEqual(expected, (1, 3, 0, 0))
        for field in ('filevers', 'prodvers'):
            self.assertIn(f'{field}={expected}', text)
        self.assertIn(f"StringStruct('FileVersion', '{VERSION}')", text)
        self.assertIn(f"StringStruct('ProductVersion', '{VERSION}')", text)
        self.assertIn("StringStruct('OriginalFilename', 'VeloInstaller.exe')", text)


if __name__ == '__main__':
    unittest.main()
