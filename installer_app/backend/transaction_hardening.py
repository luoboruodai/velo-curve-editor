"""Hardened transaction functions for the standalone VeloInstaller.app backend.

Wraps ae/installer/core.py (copied verbatim as installer_core.py) without editing
the repository's shared core.py:
  1. Backup manifest is written BEFORE moving the original panel out of place.
  2. Every move of the original panel happens inside the rollback-protected try block.
  3. restore_backup accepts the backup's own sourceVersion as expected version so
     cross-version backups (e.g. 1.3.0) can actually be restored.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import tempfile
import uuid


def apply(core):
    VERSION = core.VERSION
    BUNDLE_ID = core.BUNDLE_ID

    def replace_panel(candidate: Path, root: Path, backup: bool, expected_version: str | None = None) -> Path | None:
        target = core.safe_destination(root)
        expected = expected_version or VERSION
        previous = None
        backup_dir = None
        # Write backup manifest BEFORE touching the existing panel.
        if target.exists() and backup:
            backup_dir = core.new_backup_dir(root)
            backup_dir.mkdir(parents=True, exist_ok=False)
            manifest = core.backup_manifest(target)
            with (backup_dir / 'manifest.json').open('w', encoding='utf-8', newline='\n') as handle:
                handle.write(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
            previous = backup_dir / BUNDLE_ID
        elif target.exists():
            previous = target.parent / f'.{BUNDLE_ID}.previous-{uuid.uuid4().hex}'
        original_moved = False
        candidate_installed = False
        try:
            if previous is not None and not previous.exists():
                os.replace(target, previous)
                original_moved = True
            os.replace(candidate, target)
            candidate_installed = True
            if core.installed_version(target) != expected:
                raise core.InstallError('Installed version differs from the expected version.')
            if (target / '.debug').exists():
                raise core.InstallError('A debug file was found after installation.')
        except Exception:
            # Only remove a directory that THIS transaction installed — never delete an untouched original.
            if candidate_installed and target.exists():
                shutil.rmtree(target)
            if original_moved and previous and previous.exists():
                os.replace(previous, target)
            if backup_dir and backup_dir.exists() and not original_moved:
                shutil.rmtree(backup_dir, ignore_errors=True)
            elif backup_dir and backup_dir.exists() and original_moved:
                shutil.rmtree(backup_dir, ignore_errors=True)
            raise
        if previous and not backup and previous.exists():
            shutil.rmtree(previous)
        return backup_dir

    def install_panel(payload: Path, root: Path, backup: bool = True, progress=None) -> dict:
        core.verify_payload(Path(payload))
        root = Path(root).expanduser()
        target = core.safe_destination(root)
        root.mkdir(parents=True, exist_ok=True)
        transaction = Path(tempfile.mkdtemp(prefix='.velo-install-', dir=root))
        try:
            candidate = transaction / BUNDLE_ID
            shutil.copytree(Path(payload) / BUNDLE_ID, candidate)
            if progress:
                progress(45)
            if core.file_hashes(candidate) != core.file_hashes(Path(payload) / BUNDLE_ID):
                raise core.InstallError('Staged panel files differ from the payload.')
            if progress:
                progress(65)
            backup_dir = replace_panel(candidate, root, backup, expected_version=VERSION)
            if progress:
                progress(90)
            return {
                'action': 'install',
                'version': VERSION,
                'target': str(target),
                'backup': str(backup_dir) if backup_dir else None,
                'files': core.file_hashes(target),
                'settingsPreserved': True,
                'requiresRestart': True,
            }
        finally:
            shutil.rmtree(transaction, ignore_errors=True)

    def restore_backup(root: Path, directory: Path, backup: bool = True, progress=None) -> dict:
        root = Path(root).expanduser()
        directory = Path(directory)
        manifest = core.verify_backup(root, directory)
        expected_version = manifest.get('sourceVersion') or VERSION
        if progress:
            progress(15)
        core.safe_destination(root)
        root.mkdir(parents=True, exist_ok=True)
        transaction = Path(tempfile.mkdtemp(prefix='.velo-restore-', dir=root))
        try:
            candidate = transaction / BUNDLE_ID
            shutil.copytree(directory / BUNDLE_ID, candidate)
            if progress:
                progress(45)
            if core.file_hashes(candidate) != manifest['files']:
                raise core.InstallError('Staged backup files differ from the backup manifest.')
            if progress:
                progress(65)
            current_backup = replace_panel(candidate, root, backup, expected_version=expected_version)
            if progress:
                progress(90)
            return {
                'action': 'restore',
                'version': core.installed_version(root / BUNDLE_ID),
                'target': str(root / BUNDLE_ID),
                'backup': str(current_backup) if current_backup else None,
                'restoredFrom': str(directory),
                'files': core.file_hashes(root / BUNDLE_ID),
                'settingsPreserved': True,
                'requiresRestart': True,
            }
        finally:
            shutil.rmtree(transaction, ignore_errors=True)

    core.replace_panel = replace_panel
    core.install_panel = install_panel
    core.restore_backup = restore_backup
    return core
