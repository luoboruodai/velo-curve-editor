#!/usr/bin/env python3
"""Build native VeloInstaller.app (Swift WKWebView + BoardUI UI + Python core.py backend).

Run with Python 3.12: ~/.local/bin/python3.12 installer_app/build_app.py [--install]
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import plistlib
import shutil
import signal
import subprocess
import sys

sys.dont_write_bytecode = True
import tempfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
HERE = Path(__file__).resolve().parent
BUILD_DIR = HERE / "build"
APP_PATH = BUILD_DIR / "VeloInstaller.app"
BOARDUI = HERE / "ui"

sys.path.insert(0, str(ROOT))


def run(cmd: list[str], cwd: Path | None = None, timeout: int = 300, env: dict | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=str(cwd) if cwd else None, timeout=timeout, check=True, capture_output=True, text=True, env=env)


def build_payload_and_backend(stage: Path) -> Path:
    sys.path.insert(0, str(ROOT / "ae" / "installer"))
    from ae.installer.build_payload import build_payload  # type: ignore

    payload_dir = stage / "payload"
    manifest = build_payload(payload_dir)
    print(f"[payload] built version={manifest['version']} files={len(manifest['files'])}")

    backend_res = stage / "backend"
    backend_res.mkdir(parents=True, exist_ok=True)
    shutil.copy2(HERE / "backend" / "server.py", backend_res / "server.py")
    shutil.copy2(ROOT / "ae" / "installer" / "core.py", backend_res / "installer_core.py")
    shutil.copy2(HERE / "backend" / "transaction_hardening.py", backend_res / "transaction_hardening.py")
    return payload_dir


def build_frontend(stage: Path) -> Path:
    web_dest = stage / "web"
    if web_dest.exists():
        shutil.rmtree(web_dest)
    shutil.copytree(BOARDUI / "dist", web_dest)
    print(f"[frontend] copied dist -> {web_dest}")
    return web_dest


def build_native_app(payload_dir: Path, backend_dir: Path, web_dir: Path, swift_src: Path) -> Path:
    if APP_PATH.exists():
        shutil.rmtree(APP_PATH)
    contents = APP_PATH / "Contents"
    macos = contents / "MacOS"
    resources = contents / "Resources"
    macos.mkdir(parents=True)
    shutil.copytree(backend_dir, resources / "backend")
    shutil.copytree(payload_dir, resources / "payload")
    shutil.copytree(web_dir, resources / "web")
    icns_new = HERE / "icon" / "VeloIcon.icns"
    icns_src = icns_new if icns_new.is_file() else (ROOT / "ae" / "installer" / "assets" / "Velo.icns")
    shutil.copy2(icns_src, resources / "Velo.icns")

    plist = {
        "CFBundleName": "VeloInstaller",
        "CFBundleDisplayName": "Velo 安装器",
        "CFBundleIdentifier": "com.velo.installer",
        "CFBundleVersion": "1.4.0",
        "CFBundleShortVersionString": "1.4.0",
        "CFBundlePackageType": "APPL",
        "CFBundleExecutable": "VeloInstaller",
        "CFBundleIconFile": "Velo",
        "LSMinimumSystemVersion": "13.0",
        "LSMultipleInstancesProhibited": True,
        "NSHighResolutionCapable": True,
        "NSPrincipalClass": "NSApplication",
    }
    (contents / "Info.plist").write_bytes(plistlib.dumps(plist))

    exe = macos / "VeloInstaller"
    run([
        "swiftc", "-O", "-target", "arm64-apple-macos13.0",
        str(swift_src), "-o", str(exe),
    ], timeout=180)
    print(f"[swift] compiled -> {exe}")

    run(["codesign", "--force", "--deep", "--sign", "-", str(APP_PATH)], timeout=120)
    run(["codesign", "--verify", "--deep", "--strict", str(APP_PATH)], timeout=120)
    print("[codesign] ad-hoc signed and verified")
    return APP_PATH


def http_json(base: str, path: str, token: str, method: str = "GET", body: dict | None = None) -> dict:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method, headers={
        "Content-Type": "application/json", "X-Velo-Token": token,
    })
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def test_backend_isolated(app: Path) -> dict:
    """Run the app's real backend on /usr/bin/python3 against isolated temp CEP dirs."""
    payload = app / "Contents" / "Resources" / "payload"
    backend = app / "Contents" / "Resources" / "backend"
    web = app / "Contents" / "Resources" / "web"
    token = "test-token-" + os.urandom(4).hex()

    proc = subprocess.Popen([
        "/usr/bin/python3", "-B", str(backend / "server.py"),
        "--payload", str(payload), "--web", str(web), "--token", token, "--port", "0",
    ], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    try:
        line = proc.stdout.readline()
        port = json.loads(line)["port"]
        base = f"http://127.0.0.1:{port}"

        # index.html should inject __VELO_LIVE__
        html = urllib.request.urlopen(base + "/", timeout=10).read().decode("utf-8")
        assert "__VELO_LIVE__" in html, "live bootstrap missing"

        with tempfile.TemporaryDirectory(prefix="velo-native-test-") as tmp:
            root = Path(tmp) / "cep"
            target = root / "com.velo.curveeditor"
            # Seed a pre-existing 1.4.0 panel with an extra user sentinel file (11 files)
            shutil.copytree(payload / "com.velo.curveeditor", target)
            (target / "user-notes.txt").write_text("keep me on backup", encoding="utf-8")

            st = http_json(base, "/api/state?root=" + str(root), token)
            assert st["installedVersion"] == "1.4.0" and st["payload"]["ok"] is True

            def run_job(path, params):
                jid = http_json(base, path, token, "POST", params)["jobId"]
                for _ in range(150):
                    time.sleep(0.05)
                    job = http_json(base, f"/api/job?id={jid}", token)
                    if job["status"] != "running":
                        return job
                raise AssertionError("job timeout")

            # 1) Real install into isolated temp dir -> replaces with exact 10 payload files + backup of 11
            job1 = run_job("/api/install", {"root": str(root), "backup": True, "csxs": False, "lang": "zh"})
            assert job1["status"] == "done", job1
            st1 = http_json(base, "/api/state?root=" + str(root), token)
            assert st1["installedVersion"] == "1.4.0" and len(st1["backups"]) == 1

            # 2) Restore backup -> sentinel file comes back, version still 1.4.0
            bkp_path = st1["backups"][0]["path"]
            job2 = run_job("/api/restore", {"root": str(root), "backupPath": bkp_path, "lang": "zh"})
            assert job2["status"] == "done", job2
            assert (target / "user-notes.txt").is_file(), "backup restore lost sentinel file"
            assert job2["result"]["files"] == 11

            # 3) Fresh install with backup=False -> clean 10 files exact match payload hashes, no .debug
            job3 = run_job("/api/install", {"root": str(root), "backup": False, "csxs": False, "lang": "zh"})
            assert job3["status"] == "done", job3
            assert not (target / ".debug").exists() and not (target / "user-notes.txt").exists()

            # 4) Failure rejection: root is an existing regular file -> real error job, target untouched
            blocker_file = Path(tmp) / "not_a_dir"
            blocker_file.write_text("file", encoding="utf-8")
            jfail = run_job("/api/install", {"root": str(blocker_file), "backup": True, "csxs": False, "lang": "zh"})
            assert jfail["status"] == "error", jfail

            sys.path.insert(0, str(app / "Contents" / "Resources" / "backend"))
            import installer_core as core_mod  # type: ignore

            core_mod.verify_payload(payload)
            hashes = core_mod.file_hashes(target)
            manifest = json.loads((payload / "manifest.json").read_text(encoding="utf-8"))
            assert hashes == manifest["files"], "installed files do not match payload hashes"

            # 5) Token guard
            forbidden = False
            try:
                http_json(base, "/api/state", "wrong-token")
            except urllib.error.HTTPError as e:
                forbidden = e.code == 403
            assert forbidden, "token guard failed"

                # Cross-version restore test (1.3.0 backup)
            legacy_bkp = root / "Velo-backup" / "manual-legacy-1.3.0"
            legacy_bkp.mkdir(parents=True)
            shutil.copytree(target, legacy_bkp / "com.velo.curveeditor")
            man_path = legacy_bkp / "com.velo.curveeditor" / "CSXS" / "manifest.xml"
            man_path.write_text(man_path.read_text(encoding="utf-8").replace('ExtensionBundleVersion="1.4.0"', 'ExtensionBundleVersion="1.3.0"'), encoding="utf-8")
            sys.path.insert(0, str(app / "Contents" / "Resources" / "backend"))
            import installer_core as core_mod  # type: ignore
            import transaction_hardening  # type: ignore
            transaction_hardening.apply(core_mod)
            bfiles = core_mod.file_hashes(legacy_bkp / "com.velo.curveeditor")
            (legacy_bkp / "manifest.json").write_text(json.dumps({
                "format": "velo-installer-backup", "backupFormat": 1, "bundle": "com.velo.curveeditor",
                "sourceVersion": "1.3.0", "createdAt": "2026-12-01T00:00:00+00:00", "files": bfiles,
            }), encoding="utf-8")
            jleg = run_job("/api/restore", {"root": str(root), "backupPath": str(legacy_bkp), "lang": "zh"})
            assert jleg["status"] == "done", jleg
            cross_version_restored = (core_mod.installed_version(target) == "1.3.0")
            assert cross_version_restored, "cross-version restore to 1.3.0 failed"

            # Fault injection inside transaction (fail mid replace after target moved)
            fault_script = (
                "import sys, os\n"
                "from pathlib import Path\n"
                "sys.path.insert(0, sys.argv[1])\n"
                "import installer_core as c\n"
                "import transaction_hardening\n"
                "transaction_hardening.apply(c)\n"
                "root = Path(sys.argv[2])\n"
                "target = root / 'com.velo.curveeditor'\n"
                "before = c.file_hashes(target)\n"
                "real_replace = os.replace\n"
                "state = {'armed': False}\n"
                "def flaky(src, dst):\n"
                "    sp, dp = Path(src), Path(dst)\n"
                "    if sp.parent.name.startswith('.velo-install-') and dp == target:\n"
                "        raise OSError('injected mid-transaction write failure')\n"
                "    return real_replace(src, dst)\n"
                "os.replace = flaky\n"
                "try:\n"
                "    c.install_panel(Path(sys.argv[3]), root, backup=True)\n"
                "    sys.exit(9)\n"
                "except OSError:\n"
                "    pass\n"
                "finally:\n"
                "    os.replace = real_replace\n"
                "assert c.file_hashes(target) == before, 'original not restored'\n"
                "print('ROLLBACK_OK')\n"
            )
            fp = subprocess.run(["/usr/bin/python3", "-B", "-c", fault_script, str(backend), str(root), str(payload)], capture_output=True, text=True, timeout=30)
            assert fp.returncode == 0 and "ROLLBACK_OK" in fp.stdout, f"fault rollback failed: {fp.stderr}"
            first_move_script = (
                "import sys, os\n"
                "from pathlib import Path\n"
                "sys.path.insert(0, sys.argv[1])\n"
                "import installer_core as c\n"
                "import transaction_hardening\n"
                "transaction_hardening.apply(c)\n"
                "backup_flag = (sys.argv[4] == '1')\n"
                "root = Path(sys.argv[2])\n"
                "target = root / 'com.velo.curveeditor'\n"
                "before = c.file_hashes(target)\n"
                "bdir = root / 'Velo-backup'\n"
                "before_bcount = len(list(bdir.iterdir())) if bdir.is_dir() else 0\n"
                "real_replace = os.replace\n"
                "def flaky(src, dst):\n"
                "    if Path(src) == target:\n"
                "        raise OSError('injected first-move failure')\n"
                "    return real_replace(src, dst)\n"
                "os.replace = flaky\n"
                "try:\n"
                "    c.install_panel(Path(sys.argv[3]), root, backup=backup_flag)\n"
                "    sys.exit(9)\n"
                "except OSError:\n"
                "    pass\n"
                "finally:\n"
                "    os.replace = real_replace\n"
                "assert target.is_dir() and c.file_hashes(target) == before, 'original deleted on first-move failure'\n"
                "after_bcount = len(list(bdir.iterdir())) if bdir.is_dir() else 0\n"
                "assert after_bcount == before_bcount, 'new leftover backup dirs'\n"
                "print('FIRST_MOVE_OK delta=0')\n"
            )
            for bflag in ("1", "0"):
                fp2 = subprocess.run(["/usr/bin/python3", "-B", "-c", first_move_script, str(backend), str(root), str(payload), bflag], capture_output=True, text=True, timeout=30)
                assert fp2.returncode == 0 and "FIRST_MOVE_OK" in fp2.stdout, f"first-move rollback failed (backup={bflag}): {fp2.stderr}"
        return {
                "ok": True,
                "panelFiles": len(hashes),
                "installVersion": st1["installedVersion"],
                "backupRestoredFiles": job2["result"]["files"],
                "cleanInstallAfterRestore": hashes == manifest["files"],
                "failureJobStatus": jfail["status"],
                "tokenGuard403": forbidden,
            "crossVersionRestored": cross_version_restored,
            "faultRollbackVerified": True,
            "firstMoveRollbackBackupModes": True,
            }
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--install", action="store_true", help="Copy verified app to /Applications/VeloInstaller.app")
    parser.add_argument("--skip-frontend-build", action="store_true", help="Reuse existing installer_app/ui/dist")
    args = parser.parse_args()

    if BUILD_DIR.exists():
        shutil.rmtree(BUILD_DIR)
    BUILD_DIR.mkdir(parents=True)

    payload_dir = build_payload_and_backend(BUILD_DIR / "staging_payload")
    backend_dir = BUILD_DIR / "staging_payload" / "backend"
    payload_only = BUILD_DIR / "payload_only"
    shutil.move(str(payload_dir), str(payload_only))
    backend_res = BUILD_DIR / "backend_only"
    shutil.move(str(backend_dir), str(backend_res))
    shutil.rmtree(BUILD_DIR / "staging_payload", ignore_errors=True)

    if not args.skip_frontend_build:
        run([str(BOARDUI / "node_modules" / ".bin" / "vite"), "build"], cwd=BOARDUI, timeout=900)
    web_dir = build_frontend(BUILD_DIR / "web_staging")
    app = build_native_app(payload_only, backend_res, web_dir, HERE / "native" / "VeloInstaller.swift")

    result = test_backend_isolated(app)
    print("[isolated backend test]", json.dumps(result, ensure_ascii=False))
    assert result["ok"]

    if args.install:
        dest = Path("/Applications/VeloInstaller.app")
        if dest.exists():
            shutil.rmtree(dest)
        shutil.copytree(app, dest)
        run(["codesign", "--force", "--deep", "--sign", "-", str(dest)], timeout=120)
        print(f"[install] copied to {dest}")
        # Prevent Spotlight/LaunchServices from indexing the intermediate build .app
        lsreg = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
        subprocess.run([lsreg, "-u", str(APP_PATH)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        shutil.rmtree(APP_PATH, ignore_errors=True)


if __name__ == "__main__":
    main()
