from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from argparse import Namespace
from datetime import datetime
from pathlib import Path

from clawbot_note import extract_priority, strip_note_prefix
from ingest_note import ingest_note
from process_notes import process_notes


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SESSIONS_DIR = Path.home() / ".openclaw" / "agents" / "main" / "sessions"
STATE_PATH = ROOT / "data" / "openclaw_note_bridge_state.json"
SKIP_TEXTS = {"[OpenClaw heartbeat poll]", "/status"}


def ts() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def load_state() -> dict:
    try:
        state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        state = {}
    processed = state.get("processed_message_ids")
    if not isinstance(processed, list):
        processed = []
    return {"processed_message_ids": processed[-5000:]}


def save_state(state: dict) -> None:
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATE_PATH.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")


def iter_session_messages(sessions_dir: Path):
    if not sessions_dir.exists():
        return
    for path in sorted(sessions_dir.glob("*.jsonl"), key=lambda item: item.stat().st_mtime):
        if ".trajectory" in path.name or path.name.endswith(".codex-app-server.json"):
            continue
        try:
            lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            continue
        for line in lines:
            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue
            message = item.get("message") or {}
            if message.get("role") != "user":
                continue
            if message.get("sourceChannel") != "openclaw-weixin":
                continue
            content = message.get("content")
            if not isinstance(content, str):
                continue
            text = content
            if not text.strip():
                continue
            yield path, item, message, text


def ingest_openclaw_message(item: dict, message: dict, text: str, process: bool) -> dict:
    message_id = str(item.get("id") or "")
    cleaned, priority = extract_priority(strip_note_prefix(text))
    metadata = {
        "ingest_tool": "scripts/watch_openclaw_notes.py",
        "openclaw_message_id": message_id,
        "openclaw_mirror_id": (message.get("__openclaw") or {}).get("mirrorIdentity") or "",
        "openclaw_source_channel": message.get("sourceChannel") or "",
    }
    result = ingest_note(
        Namespace(
            text=cleaned,
            source="wechat",
            source_message_id=message_id,
            sender="",
            conversation_id="",
            note_date="",
            received_at=item.get("timestamp") or "",
            title="",
            priority=priority,
            metadata=json.dumps(metadata, ensure_ascii=False),
        )
    )
    processed = None
    if process and not result.get("deduped"):
        processed = process_notes(1, dry_run=False, note_id=result["id"])
    return {"note": result, "process": processed}


def bridge_once(sessions_dir: Path, process: bool, max_items: int) -> dict:
    state = load_state()
    processed_ids = set(state["processed_message_ids"])
    added_ids: list[str] = []
    ingested = []
    scanned = 0
    flush_needed = False

    for _path, item, message, text in iter_session_messages(sessions_dir) or []:
        message_id = str(item.get("id") or "")
        if not message_id or message_id in processed_ids:
            continue
        scanned += 1
        if text in SKIP_TEXTS:
            ingested.append({"message_id": message_id, "skipped": text})
            processed_ids.add(message_id)
            added_ids.append(message_id)
            if text == "/status":
                flush_needed = True
            if len(added_ids) >= max_items:
                break
            continue
        try:
            result = ingest_openclaw_message(item, message, text, process=process)
            ingested.append({"message_id": message_id, **result})
        except Exception as exc:
            ingested.append({"message_id": message_id, "error": str(exc)})
            continue
        processed_ids.add(message_id)
        added_ids.append(message_id)
        flush_needed = True
        if len(added_ids) >= max_items:
            break

    if added_ids:
        state["processed_message_ids"] = (state["processed_message_ids"] + added_ids)[-5000:]
        save_state(state)
    return {"scanned_new": scanned, "handled": len(added_ids), "flush_needed": flush_needed, "results": ingested}


def flush_pending_investment_news() -> dict:
    script = ROOT / "scripts" / "sync_investment_news.py"
    result = subprocess.run(
        [sys.executable, str(script), "--send-pending-only", "--force-send"],
        cwd=str(ROOT),
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        timeout=900,
    )
    if result.returncode != 0:
        return {"ok": False, "error": (result.stderr or result.stdout or "push retry failed").strip()[-1200:]}
    try:
        return {"ok": True, "result": json.loads(result.stdout.splitlines()[-1])}
    except (IndexError, json.JSONDecodeError):
        return {"ok": True, "stdout": result.stdout[-1200:]}


def main() -> int:
    parser = argparse.ArgumentParser(description="Bridge OpenClaw WeChat session messages directly into notes.")
    parser.add_argument("--sessions-dir", default=str(DEFAULT_SESSIONS_DIR), help="OpenClaw sessions directory")
    parser.add_argument("--interval", type=int, default=10, help="polling interval in seconds")
    parser.add_argument("--limit", type=int, default=20, help="max new messages per pass")
    parser.add_argument("--once", action="store_true", help="run one pass and exit")
    parser.add_argument("--no-process", action="store_true", help="store only; skip automatic DeepSeek processing")
    parser.add_argument("--no-push-flush", action="store_true", help="do not retry failed Investment News pushes after inbound WeChat messages")
    args = parser.parse_args()

    sessions_dir = Path(args.sessions_dir)
    interval = max(3, args.interval)
    limit = max(1, args.limit)
    print(f"[{ts()}] openclaw note bridge started; sessions={sessions_dir} interval={interval}s", flush=True)

    while True:
        try:
            result = bridge_once(sessions_dir, process=not args.no_process, max_items=limit)
            if result["handled"]:
                if result.get("flush_needed") and not args.no_push_flush:
                    result["investment_news_push_retry"] = flush_pending_investment_news()
                print(f"[{ts()}] {json.dumps(result, ensure_ascii=False)}", flush=True)
        except Exception as exc:
            print(f"[{ts()}] bridge error: {exc}", flush=True)
        if args.once:
            break
        time.sleep(interval)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
