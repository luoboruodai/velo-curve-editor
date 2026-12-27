from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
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
        expected = (ROOT / 'VERSION').read_text(encoding='utf-8')
        self.assertEqual(VERSION, expected.strip())
        self.assertEqual(expected, f'{VERSION}\n')

    def test_installer_sources_have_no_stale_version_literals(self):
        from ae.installer.ui import RELEASE_URL
        installer = Path(__file__).resolve().parents[1]
        current = (ROOT / 'VERSION').read_text(encoding='utf-8').strip()
        # Pinned packager versions and the 0.0.0 plist sentinel are not release versions.
        pinned = re.compile(r'PyInstaller==\d+\.\d+\.\d+')
        literal = re.compile(r'(?<![\d.])\d+\.\d+\.\d+(?![\d.])')
        for path in sorted(list(installer.glob('*.py')) + list((installer / 'tests').glob('*.py'))):
            source = pinned.sub('', path.read_text(encoding='utf-8'))
            stale = sorted({version for version in literal.findall(source) if version not in (current, '0.0.0')})
            self.assertEqual(stale, [], f'{path.name}: stale version literals {stale}')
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
        release = tuple(int(part) for part in (ROOT / 'VERSION').read_text(encoding='utf-8').strip().split('.')) + (0,)
        self.assertEqual(expected, release)
        for field in ('filevers', 'prodvers'):
            self.assertIn(f'{field}={expected}', text)
        self.assertIn(f"StringStruct('FileVersion', '{VERSION}')", text)
        self.assertIn(f"StringStruct('ProductVersion', '{VERSION}')", text)
        self.assertIn("StringStruct('OriginalFilename', 'VeloInstaller.exe')", text)

    def test_sha256sums_is_lf_only_and_accepted_by_shasum(self):
        import inspect
        from ae.installer import build_installer
        self.assertIn('write_sha256sums(', inspect.getsource(build_installer.build))
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            artifact = directory / f'VeloInstaller_v{VERSION}_macOS.zip'
            artifact.write_bytes(b'velo-installer-artifact')
            sums = directory / f'VeloInstaller_v{VERSION}_macos_SHA256SUMS.txt'
            real_open = Path.open
            newlines = []

            def spy_open(self, mode='r', *args, **kwargs):
                # write_sha256sums uses Path.open(newline=...) rather than Path.write_text(newline=...)
                # so the installer also runs on macOS system Python 3.9. Only inspect write opens.
                if 'w' in mode:
                    newlines.append(kwargs.get('newline'))
                return real_open(self, mode, *args, **kwargs)

            with patch.object(Path, 'open', spy_open):
                build_installer.write_sha256sums(sums, artifact)
            # Explicit newline='\n' is what stops Windows from writing '\r\n'.
            self.assertEqual(newlines, ['\n'])
            raw = sums.read_bytes()
            self.assertNotIn(b'\r', raw)
            digest = hashlib.sha256(artifact.read_bytes()).hexdigest()
            self.assertEqual(raw, f'{digest}  {artifact.name}\n'.encode('utf-8'))
            self.assertRegex(raw.decode('utf-8'), r'\A[0-9a-f]{64}  [^\r\n]+\n\Z')
            shasum = shutil.which('shasum')
            # Strawberry Perl's shasum.BAT shim fails on Windows runners with
            # "Can't find ... shasum.BAT on PATH, '.' not in PATH". The byte-level
            # assertions above already cover LF-only output and digest format.
            if shasum and not shasum.lower().endswith(('.bat', '.cmd')):
                result = subprocess.run([shasum, '-a', '256', '-c', str(sums)], cwd=directory, capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn(f'{artifact.name}: OK', result.stdout)


if __name__ == '__main__':
    unittest.main()
