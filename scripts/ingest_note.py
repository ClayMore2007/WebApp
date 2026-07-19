from __future__ import annotations

import argparse
from contextlib import closing
import hashlib
import json
import re
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"
SCHEMA_PATH = ROOT / "backend" / "app" / "db" / "schema.sql"
_MIGRATED_DATABASES: set[Path] = set()
sys.path.insert(0, str(ROOT))

from backend.app.db.migrations import apply_migrations  # noqa: E402
try:
    LOCAL_TZ = ZoneInfo("Asia/Shanghai")
except ZoneInfoNotFoundError:
    LOCAL_TZ = timezone(timedelta(hours=8))


def clean_text(value: str) -> str:
    value = (value or "").encode("utf-8", errors="replace").decode("utf-8")
    return re.sub(r"\s+", " ", value or "").strip()


def preserve_text(value: str) -> str:
    return (value or "").encode("utf-8", errors="replace").decode("utf-8")


def normalize_priority(value: str) -> str:
    priority = str(value or "").strip().upper()
    return priority if re.fullmatch(r"P[0-5]", priority) else "P5"


def note_hash(text: str, source: str, source_message_id: str) -> str:
    return hashlib.sha256("\n".join([source, source_message_id, clean_text(text)]).encode("utf-8")).hexdigest()


def note_id_for(content_hash: str) -> str:
    return f"note:{content_hash[:18]}"


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def local_today() -> str:
    return datetime.now(LOCAL_TZ).date().isoformat()


def ensure_notes_schema(conn: sqlite3.Connection) -> None:
    database_path = DB_PATH.resolve()
    if database_path in _MIGRATED_DATABASES:
        return
    apply_migrations(conn, SCHEMA_PATH)
    _MIGRATED_DATABASES.add(database_path)


def ingest_note(args: argparse.Namespace) -> dict:
    raw_text = preserve_text(args.text)
    normalized_text = clean_text(raw_text)
    if not normalized_text:
        raise SystemExit("note text is required")

    source = args.source.strip() or "manual"
    source_message_id = args.source_message_id.strip()
    priority = normalize_priority(getattr(args, "priority", ""))
    content_hash = note_hash(raw_text, source, source_message_id)
    note_id = note_id_for(content_hash)
    metadata = {
        "ingest_tool": "scripts/ingest_note.py",
    }
    if args.metadata:
        metadata.update(json.loads(args.metadata))

    with closing(sqlite3.connect(DB_PATH)) as conn, conn:
        conn.row_factory = sqlite3.Row
        ensure_notes_schema(conn)
        if source_message_id:
            existing = conn.execute(
                "SELECT * FROM notes WHERE source = ? AND source_message_id = ?",
                (source, source_message_id),
            ).fetchone()
            if existing:
                return {"id": existing["id"], "deduped": True}
        existing = conn.execute("SELECT * FROM notes WHERE content_hash = ?", (content_hash,)).fetchone()
        if existing:
            return {"id": existing["id"], "deduped": True}
        if source == "wechat" and not source_message_id:
            existing = conn.execute(
                """
                SELECT * FROM notes
                WHERE source = 'wechat'
                  AND normalized_text = ?
                  AND source_message_id IS NOT NULL
                ORDER BY received_at DESC
                LIMIT 1
                """,
                (normalized_text,),
            ).fetchone()
            if existing:
                return {"id": existing["id"], "deduped": True}

        conn.execute(
            """
            INSERT INTO notes (
              id, source, source_message_id, sender, conversation_id, raw_text,
              normalized_text, note_date, received_at, status, ai_status,
              priority, title, summary, content_hash, metadata_json
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                note_id,
                source,
                source_message_id or None,
                args.sender,
                args.conversation_id,
                raw_text,
                normalized_text,
                args.note_date or local_today(),
                args.received_at or utc_now(),
                "raw_imported",
                "pending",
                priority,
                args.title,
                "",
                content_hash,
                json.dumps(metadata, ensure_ascii=False),
            ),
        )
        conn.execute(
            """
            INSERT INTO note_ingest_logs (id, note_id, source, payload_json, status)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                f"note-log:{int(datetime.now().timestamp() * 1000)}:{content_hash[:8]}",
                note_id,
                source,
                json.dumps(vars(args), ensure_ascii=False),
                "received",
            ),
        )
    return {"id": note_id, "deduped": False, "priority": priority}


def main() -> int:
    parser = argparse.ArgumentParser(description="Ingest a note into the local AI research database.")
    parser.add_argument("--text", required=True, help="raw note text")
    parser.add_argument("--source", default="manual", help="note source, e.g. manual or wechat")
    parser.add_argument("--source-message-id", default="", help="upstream message id for dedupe")
    parser.add_argument("--sender", default="", help="sender display name or id")
    parser.add_argument("--conversation-id", default="", help="wechat/openclaw conversation id")
    parser.add_argument("--note-date", default="", help="YYYY-MM-DD date used for calendar placement")
    parser.add_argument("--received-at", default="", help="ISO timestamp; defaults to now")
    parser.add_argument("--title", default="", help="optional manual title")
    parser.add_argument("--priority", default="", help="note priority: P0-P5")
    parser.add_argument("--metadata", default="", help="optional JSON metadata")
    args = parser.parse_args()
    result = ingest_note(args)
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
