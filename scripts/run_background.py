from __future__ import annotations

import argparse
import ctypes
import os
from pathlib import Path
import socket
import subprocess
import sys
import time


ROOT = Path(__file__).resolve().parents[1]
LOG_DIR = ROOT / "logs"
CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
STARTF_USESHOWWINDOW = getattr(subprocess, "STARTF_USESHOWWINDOW", 1)
SW_HIDE = 0


def hidden_startup_info() -> subprocess.STARTUPINFO:
    info = subprocess.STARTUPINFO()
    info.dwFlags |= STARTF_USESHOWWINDOW
    info.wShowWindow = SW_HIDE
    return info


def pythonw_executable() -> str:
    executable = Path(sys.executable)
    candidate = executable.with_name("pythonw.exe")
    return str(candidate if candidate.exists() else executable)


def process_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    handle = ctypes.windll.kernel32.OpenProcess(0x1000, False, pid)
    if not handle:
        return False
    ctypes.windll.kernel32.CloseHandle(handle)
    return True


def pid_file_alive(path: Path) -> bool:
    try:
        return process_alive(int(path.read_text(encoding="ascii").strip()))
    except (FileNotFoundError, OSError, ValueError):
        return False


def port_is_open(host: str, port: int) -> bool:
    try:
        with socket.create_connection((host, port), timeout=0.4):
            return True
    except OSError:
        return False


def run_hidden(command: list[str], stdout_path: Path, stderr_path: Path) -> int:
    stdout_path.parent.mkdir(parents=True, exist_ok=True)
    with stdout_path.open("a", encoding="utf-8") as stdout, stderr_path.open("a", encoding="utf-8") as stderr:
        result = subprocess.run(
            command,
            cwd=ROOT,
            stdin=subprocess.DEVNULL,
            stdout=stdout,
            stderr=stderr,
            creationflags=CREATE_NO_WINDOW,
            startupinfo=hidden_startup_info(),
            check=False,
        )
    return result.returncode


def spawn_hidden(command: list[str], pid_path: Path, stdout_path: Path, stderr_path: Path) -> int:
    if pid_file_alive(pid_path):
        return 0
    stdout_path.parent.mkdir(parents=True, exist_ok=True)
    stdout = stdout_path.open("a", encoding="utf-8")
    stderr = stderr_path.open("a", encoding="utf-8")
    try:
        process = subprocess.Popen(
            command,
            cwd=ROOT,
            stdin=subprocess.DEVNULL,
            stdout=stdout,
            stderr=stderr,
            creationflags=CREATE_NO_WINDOW,
            startupinfo=hidden_startup_info(),
            close_fds=True,
        )
    finally:
        stdout.close()
        stderr.close()
    pid_path.write_text(str(process.pid), encoding="ascii")
    return 0


def frontend_build_required() -> bool:
    dist_index = ROOT / "frontend" / "dist" / "index.html"
    if not dist_index.exists():
        return True
    inputs = list((ROOT / "frontend" / "src").rglob("*"))
    inputs.extend([ROOT / "frontend" / "index.html", ROOT / "frontend" / "package.json"])
    latest_input = max((path.stat().st_mtime for path in inputs if path.is_file()), default=0)
    return latest_input > dist_index.stat().st_mtime


def ensure_database() -> None:
    if (ROOT / "data" / "app.db").exists():
        return
    for script in ("init_db.py", "seed_db.py", "seed_segments.py", "seed_semiconductor_chains.py", "seed_evidence.py"):
        code = run_hidden(
            [pythonw_executable(), str(ROOT / "scripts" / script)],
            LOG_DIR / "ai-research-app.out.log",
            LOG_DIR / "ai-research-app.err.log",
        )
        if code:
            raise RuntimeError(f"database setup failed: {script} ({code})")


def start_app() -> int:
    if port_is_open("127.0.0.1", 8787):
        return 0
    ensure_database()
    if frontend_build_required():
        code = run_hidden(
            [
                str(Path(os.environ.get("WINDIR", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"),
                "-NoLogo",
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(ROOT / "scripts" / "build_frontend.ps1"),
            ],
            LOG_DIR / "ai-research-app.out.log",
            LOG_DIR / "ai-research-app.err.log",
        )
        if code:
            raise RuntimeError(f"frontend build failed ({code})")
    code = spawn_hidden(
        [pythonw_executable(), "-m", "backend.app.main"],
        LOG_DIR / "ai-research-app.pid",
        LOG_DIR / "ai-research-app.out.log",
        LOG_DIR / "ai-research-app.err.log",
    )
    if code:
        return code
    for _ in range(30):
        if port_is_open("127.0.0.1", 8787):
            return 0
        time.sleep(0.1)
    raise RuntimeError("AI Research app did not open port 8787")


def start_note_worker() -> int:
    return spawn_hidden(
        [pythonw_executable(), "-u", str(ROOT / "scripts" / "watch_notes.py"), "--interval", "10", "--limit", "3"],
        LOG_DIR / "note-worker.pid",
        LOG_DIR / "note-worker.log",
        LOG_DIR / "note-worker.err.log",
    )


def start_note_bridge() -> int:
    return spawn_hidden(
        [
            pythonw_executable(),
            "-u",
            str(ROOT / "scripts" / "watch_openclaw_notes.py"),
            "--interval",
            "3",
            "--limit",
            "20",
            "--no-process",
        ],
        LOG_DIR / "openclaw-note-bridge.pid",
        LOG_DIR / "openclaw-note-bridge.log",
        LOG_DIR / "openclaw-note-bridge.err.log",
    )


def run_investment_sync() -> int:
    return run_hidden(
        [pythonw_executable(), str(ROOT / "scripts" / "sync_investment_news.py"), "--once"],
        LOG_DIR / "investment-news-auto-sync-runs.log",
        LOG_DIR / "investment-news-auto-sync-runs.err.log",
    )


def write_launcher_error(message: str) -> None:
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with (LOG_DIR / "background-launcher.err.log").open("a", encoding="utf-8") as log:
        log.write(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {message}\n")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("app", "note-worker", "note-bridge", "investment-sync"))
    args = parser.parse_args()
    handlers = {
        "app": start_app,
        "note-worker": start_note_worker,
        "note-bridge": start_note_bridge,
        "investment-sync": run_investment_sync,
    }
    try:
        return handlers[args.mode]()
    except Exception as exc:  # noqa: BLE001
        write_launcher_error(f"{args.mode}: {exc}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
