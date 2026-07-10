from __future__ import annotations

import argparse
import json
import os
import re
import sys
from argparse import Namespace
from datetime import datetime, timezone
from pathlib import Path

from env_loader import load_local_env
from ingest_note import ingest_note


ROOT = Path(__file__).resolve().parents[1]
load_local_env(ROOT)
NOTE_PREFIX_RE = re.compile(r"^\s*(?:/note|/笔记|笔记[:：]|note[:：])\s*", re.I)
PRIORITY_MARKER_RE = re.compile(r"(^|[\s，。,.；;:：])/(p[0-5])(?![0-9a-z])", re.I)


def read_message(args: argparse.Namespace) -> str:
    if args.text:
        return args.text
    data = sys.stdin.buffer.read()
    if not data:
        return ""
    if b"\x00" in data[:64]:
        return data.decode("utf-16-le", errors="replace").strip()
    for encoding in ("utf-8-sig", "gb18030"):
        try:
            return data.decode(encoding).strip()
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace").strip()


def strip_note_prefix(text: str) -> str:
    return NOTE_PREFIX_RE.sub("", text or "", count=1).strip()


def extract_priority(text: str) -> tuple[str, str]:
    priority = "P5"
    found_marker = False

    def replace_marker(match: re.Match) -> str:
        nonlocal found_marker, priority
        if not found_marker:
            priority = match.group(2).upper()
            found_marker = True
        return match.group(1)

    cleaned = PRIORITY_MARKER_RE.sub(replace_marker, text or "").strip()
    cleaned = re.sub(r"\s+([，。,.；;:：])", r"\1", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned, priority


def write_invocation_log(args: argparse.Namespace, raw_text: str, parsed_text: str, priority: str) -> None:
    try:
        log_path = ROOT / "data" / "clawbot_note_invocations.jsonl"
        log_path.parent.mkdir(parents=True, exist_ok=True)
        preview = re.sub(r"\s+", " ", parsed_text or raw_text or "").strip()[:120]
        payload = {
            "called_at": datetime.now(timezone.utc).isoformat(),
            "input_mode": "arg" if args.text else "stdin",
            "raw_len": len(raw_text or ""),
            "parsed_len": len(parsed_text or ""),
            "priority": priority,
            "has_text": bool((parsed_text or "").strip()),
            "source_message_id": args.source_message_id,
            "sender": args.sender,
            "conversation_id": args.conversation_id,
            "preview": preview,
        }
        with log_path.open("a", encoding="utf-8") as file:
            file.write(json.dumps(payload, ensure_ascii=False) + "\n")
    except Exception:
        pass


def main() -> int:
    parser = argparse.ArgumentParser(description="Receive a WeChat ClawBot note and store it in ai-research SQLite.")
    parser.add_argument("--text", default="", help="raw message text; if omitted, stdin is used")
    parser.add_argument("--source-message-id", default="", help="OpenClaw/WeChat message id for dedupe")
    parser.add_argument("--sender", default="", help="sender display name or id")
    parser.add_argument("--conversation-id", default="", help="OpenClaw/WeChat conversation id")
    parser.add_argument("--note-date", default="", help="YYYY-MM-DD date used for calendar placement")
    parser.add_argument("--received-at", default="", help="ISO timestamp from the upstream message")
    parser.add_argument("--process", action="store_true", help="process this note with DeepSeek after ingest")
    parser.add_argument("--no-process", action="store_true", help="store only; skip automatic DeepSeek processing")
    args = parser.parse_args()

    raw_message = read_message(args)
    text, priority = extract_priority(strip_note_prefix(raw_message))
    write_invocation_log(args, raw_message, text, priority)
    if not text:
        raise SystemExit("empty note body")

    result = ingest_note(
        Namespace(
            text=text,
            source="wechat",
            source_message_id=args.source_message_id,
            sender=args.sender,
            conversation_id=args.conversation_id,
            note_date=args.note_date,
            received_at=args.received_at,
            title="",
            priority=priority,
            metadata=json.dumps({"ingest_tool": "scripts/clawbot_note.py"}, ensure_ascii=False),
        )
    )
    processed = None
    should_process = not args.no_process or args.process
    if should_process:
        if os.environ.get("DEEPSEEK_API_KEY", "").strip():
            from process_notes import process_notes

            processed = process_notes(1, dry_run=False, note_id=result["id"])
        else:
            processed = {"skipped": "DEEPSEEK_API_KEY is not set"}

    print(json.dumps({"note": result, "process": processed}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
