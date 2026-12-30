#!/usr/bin/python3
"""Loopback HTTP backend for the native Velo Installer app.

Pure Python stdlib, Python 3.9.6+ compatible. Wraps the repository's tested
ae/installer/core.py transaction engine (verbatim copy: installer_core.py).
"""
from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import signal
import mimetypes
from pathlib import Path
import platform
import subprocess
import sys
import threading
import time
import urllib.parse
import uuid

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import installer_core as core  # noqa: E402
import transaction_hardening  # noqa: E402

transaction_hardening.apply(core)


class BackendState:
    def __init__(self, payload: Path, web: Path, token: str) -> None:
        self.payload = payload
        self.web = web
        self.token = token
        self.jobs = {}
        self.jobs_lock = threading.Lock()
        self.busy = threading.Lock()

    def payload_report(self) -> dict:
        try:
            manifest = core.verify_payload(self.payload)
            return {"ok": True, "version": manifest.get("version"), "files": len(manifest.get("files", {}))}
        except Exception as exc:  # InstallError or IO
            return {"ok": False, "error": str(exc)}

    def start_job(self, kind: str, params: dict, lang: str) -> dict:
        self.busy.acquire()
        try:
            with self.jobs_lock:
                for existing in self.jobs.values():
                    if existing["status"] == "running":
                        raise core.InstallError("Another install/restore job is currently running.")
            job_id = uuid.uuid4().hex[:12]
            job = {
                "id": job_id,
                "kind": kind,
                "status": "running",
                "percent": 2,
                "message": "正在准备事务…" if lang == "zh" else "Preparing transaction…",
                "result": None,
                "error": None,
                "rolledBack": False,
                "startedAt": time.time(),
            }
            with self.jobs_lock:
                self.jobs[job_id] = job
            thread = threading.Thread(target=self._run_job, args=(job, params, lang), daemon=False)
            thread.start()
            return {"jobId": job_id}
        except Exception:
            self.busy.release()
            raise

    def _update(self, job: dict, percent: int, message: str) -> None:
        with self.jobs_lock:
            job["percent"] = max(1, min(100, int(percent)))
            job["message"] = message

    def _run_job(self, job: dict, params: dict, lang: str) -> None:
        zh = lang == "zh"
        try:
            root = Path(params["root"]).expanduser()
            backup = bool(params.get("backup", True))
            mapping = {15: 12, 45: 38, 65: 62, 90: 88}

            def progress(pct: int) -> None:
                msg = {
                    15: "离线包 SHA-256 校验通过，开始暂存…" if zh else "Payload verified, staging…",
                    45: "正在暂存并核对文件哈希…" if zh else "Staging and hashing files…",
                    65: "正在执行原子替换并备份…" if zh else "Atomic replace & backup…",
                    90: "写入完成，正在收尾…" if zh else "Finalizing…",
                }.get(pct, "")
                self._update(job, mapping.get(pct, pct), msg)

            target_dir = root / core.BUNDLE_ID
            prev_hashes = None
            if target_dir.is_dir():
                try:
                    prev_hashes = core.file_hashes(target_dir)
                except Exception:
                    prev_hashes = None

            if job["kind"] == "restore":
                directory = Path(params["backupPath"]).expanduser()
                self._update(job, 5, "正在验证备份完整性…" if zh else "Verifying backup integrity…")
                result = core.restore_backup(root, directory, backup=True, progress=progress)
                with self.jobs_lock:
                    job["result"] = {
                        "action": "restore",
                        "version": result.get("version"),
                        "target": result.get("target"),
                        "backup": result.get("backup"),
                        "files": len(result.get("files", {})),
                    }
                    job["percent"] = 100
                    job["status"] = "done"
                    job["message"] = (
                        f"备份已恢复（v{result.get('version')}）" if zh else f"Backup restored (v{result.get('version')})"
                    )
                return

            # install
            report = self.payload_report()
            if not report["ok"]:
                raise core.InstallError(report.get("error", "Payload verification failed"))
            result = core.install_panel(self.payload, root, backup=backup, progress=progress)
            debug_error = None
            if params.get("csxs"):
                csxs = str(params.get("csxsVersion", "7"))
                if csxs not in {"7", "8", "9", "10", "11", "12"}:
                    debug_error = "Unsupported CSXS version"
                elif platform.system() == "Darwin":
                    proc = subprocess.run(
                        ["defaults", "write", f"com.adobe.CSXS.{csxs}", "PlayerDebugMode", "1"],
                        capture_output=True, text=True, timeout=15,
                    )
                    if proc.returncode != 0:
                        debug_error = (proc.stderr or "defaults write failed").strip()
            with self.jobs_lock:
                job["result"] = {
                    "action": "install",
                    "version": result.get("version"),
                    "target": result.get("target"),
                    "backup": result.get("backup"),
                    "files": len(result.get("files", {})),
                }
                job["percent"] = 100
                if debug_error:
                    job["status"] = "partial"
                    job["error"] = ("面板已安装到 v" if zh else "Panel installed to v") + str(result.get("version")) + (
                        "，但 PlayerDebugMode 未写入成功：" if zh else ", but PlayerDebugMode write failed: "
                    ) + debug_error
                    job["message"] = job["error"]
                else:
                    job["status"] = "done"
                    job["message"] = (
                        f"安装完成（v{result.get('version')}）" if zh else f"Install complete (v{result.get('version')})"
                    )
        except Exception as exc:
            rolled_back = False
            try:
                tdir = Path(params["root"]).expanduser() / core.BUNDLE_ID
                if prev_hashes is not None and tdir.is_dir():
                    rolled_back = (core.file_hashes(tdir) == prev_hashes)
                elif prev_hashes is None:
                    rolled_back = not tdir.exists()
            except Exception:
                rolled_back = False
            with self.jobs_lock:
                job["status"] = "error"
                job["rolledBack"] = rolled_back
                job["error"] = str(exc)
                job["message"] = str(exc)
        finally:
            try:
                if self.busy.locked():
                    self.busy.release()
            except RuntimeError:
                pass



def check_writable(root: Path) -> bool:
    try:
        p = root.expanduser().absolute()
        while not p.exists() and p.parent != p:
            p = p.parent
        return bool(p.is_dir() and os.access(p, os.W_OK))
    except Exception:
        return False


def root_error(root: Path) -> str | None:
    try:
        core.safe_destination(root)
        return None
    except Exception as exc:
        return str(exc)

class Handler(BaseHTTPRequestHandler):
    server_version = "VeloInstallerBackend/1.4"

    def log_message(self, fmt: str, *args) -> None:  # keep stdout clean for Swift
        pass

    def _state(self) -> BackendState:
        return self.server.backend  # type: ignore[attr-defined]

    def _json(self, code: int, payload: dict) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _authorized(self) -> bool:
        if self.headers.get("X-Velo-Token", "") != self._state().token:
            self._json(403, {"error": "Forbidden"})
            return False
        return True

    def _read_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        if length > 1024 * 1024:
            raise core.InstallError("Request too large")
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path == "/api/job":
            if not self._authorized():
                return
            job_id = urllib.parse.parse_qs(parsed.query).get("id", [""])[0]
            state = self._state()
            with state.jobs_lock:
                job = dict(state.jobs.get(job_id) or {})
            if not job:
                self._json(404, {"error": "Job not found"})
            else:
                self._json(200, job)
            return

        if parsed.path.startswith("/api/"):
            if not self._authorized():
                return
            if parsed.path == "/api/state":
                state = self._state()
                query = urllib.parse.parse_qs(parsed.query)
                raw_root = query.get("root", [""])[0]
                default_root = core.default_extensions_dir()
                root = Path(raw_root).expanduser() if raw_root.strip() else default_root
                target = root / core.BUNDLE_ID
                try:
                    target = core.safe_destination(root)
                except Exception:
                    pass
                try:
                    installed = core.installed_version(target)
                except Exception:
                    installed = None
                backups = [
                    {"path": b.get("path"), "sourceVersion": b.get("sourceVersion"), "createdAt": b.get("createdAt")}
                    for b in core.list_backups(root)
                ]
                self._json(200, {
                    "version": core.VERSION,
                    "payload": state.payload_report(),
                    "root": str(root),
                    "defaultRoot": str(default_root),
                    "target": str(target),
                    "installedVersion": installed,
                    "backups": backups,
                    "rootWritable": check_writable(root),
                    "rootError": root_error(root),
                })
                return
            self._json(404, {"error": "Not found"})
            return

        # Static frontend
        state = self._state()
        rel = urllib.parse.unquote(parsed.path.lstrip("/")) or "index.html"
        candidate = (state.web / rel).resolve()
        try:
            candidate.relative_to(state.web.resolve())
        except ValueError:
            self._json(403, {"error": "Forbidden"})
            return
        if not candidate.is_file():
            candidate = state.web / "index.html"
        data = candidate.read_bytes()
        if candidate.name == "index.html":
            marker = "</head>".encode("utf-8")
            inject = (
                f'<script>window.__VELO_LIVE__ = {{ token: "{state.token}" }};</script>'.encode("utf-8")
            )
            data = data.replace(marker, inject + marker, 1) if marker in data else inject + data
        ctype = mimetypes.guess_type(str(candidate))[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        if not parsed.path.startswith("/api/"):
            self._json(404, {"error": "Not found"})
            return
        if not self._authorized():
            return
        try:
            body = self._read_body()
            state = self._state()
            if parsed.path == "/api/install":
                root = str(body.get("root", "")).strip()
                if not root or "\x00" in root:
                    raise core.InstallError("Install folder is required")
                out = state.start_job("install", body, str(body.get("lang", "zh")))
                self._json(200, out)
                return
            if parsed.path == "/api/restore":
                root = str(body.get("root", "")).strip()
                backup_path = str(body.get("backupPath", "")).strip()
                if not root or not backup_path:
                    raise core.InstallError("Backup path and install folder are required")
                out = state.start_job("restore", body, str(body.get("lang", "zh")))
                self._json(200, out)
                return
            if parsed.path == "/api/reveal":
                target = Path(str(body.get("path", ""))).expanduser()
                if platform.system() == "Darwin" and target.exists():
                    subprocess.Popen(["open", str(target)])
                self._json(200, {"ok": True})
                return
            self._json(404, {"error": "Not found"})
        except Exception as exc:
            self._json(400, {"error": str(exc)})


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--payload", required=True)
    parser.add_argument("--web", required=True)
    parser.add_argument("--token", required=True)
    parser.add_argument("--port", type=int, default=0)
    args = parser.parse_args()

    httpd = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    httpd.daemon_threads = True
    httpd.backend = BackendState(Path(args.payload).resolve(), Path(args.web).resolve(), args.token)  # type: ignore[attr-defined]
    port = httpd.server_address[1]
    sys.stdout.write(json.dumps({"port": port}) + "\n")
    sys.stdout.flush()
    draining = {"started": False}

    def _on_sigterm(signum, frame):
        if draining["started"]:
            return
        draining["started"] = True

        def _wait_idle():
            st = httpd.backend  # type: ignore[attr-defined]
            st.busy.acquire()
            st.busy.release()
            httpd.shutdown()

        threading.Thread(target=_wait_idle, daemon=True).start()

    signal.signal(signal.SIGTERM, _on_sigterm)
    signal.signal(signal.SIGINT, _on_sigterm)
    try:
        httpd.serve_forever(poll_interval=0.25)
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
