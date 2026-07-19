from __future__ import annotations

from collections.abc import Callable
import hashlib
import json
from pathlib import Path
import sqlite3


Migration = Callable[[sqlite3.Connection, Path], None]


def _baseline_schema(conn: sqlite3.Connection, schema_path: Path) -> None:
    conn.executescript(schema_path.read_text(encoding="utf-8"))


def _runtime_schema_upgrades(conn: sqlite3.Connection, _schema_path: Path) -> None:
    stock_columns = {row[1] for row in conn.execute("PRAGMA table_info(stock_master)")}
    if "pinyin_aliases" not in stock_columns:
        conn.execute("ALTER TABLE stock_master ADD COLUMN pinyin_aliases TEXT NOT NULL DEFAULT ''")

    note_columns = {row[1] for row in conn.execute("PRAGMA table_info(notes)")}
    if "priority" not in note_columns:
        conn.execute("ALTER TABLE notes ADD COLUMN priority TEXT NOT NULL DEFAULT 'P5'")

    output_columns = {row[1] for row in conn.execute("PRAGMA table_info(note_ai_outputs)")}
    if "detailed_summary" not in output_columns:
        conn.execute("ALTER TABLE note_ai_outputs ADD COLUMN detailed_summary TEXT NOT NULL DEFAULT ''")
    if "key_points_json" not in output_columns:
        conn.execute("ALTER TABLE note_ai_outputs ADD COLUMN key_points_json TEXT NOT NULL DEFAULT '[]'")

    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS investment_news_item_analysis (
          id TEXT PRIMARY KEY,
          source_url TEXT NOT NULL DEFAULT '',
          item_text TEXT NOT NULL DEFAULT '',
          source_title TEXT NOT NULL DEFAULT '',
          source_summary TEXT NOT NULL DEFAULT '',
          article_text TEXT NOT NULL DEFAULT '',
          article_status TEXT NOT NULL DEFAULT '',
          article_error TEXT NOT NULL DEFAULT '',
          analysis_json TEXT NOT NULL DEFAULT '{}',
          request_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_investment_news_item_analysis_url
          ON investment_news_item_analysis(source_url);
        """
    )


def repair_orphan_references(conn: sqlite3.Connection, _schema_path: Path | None = None) -> None:
    conn.execute(
        """
        DELETE FROM note_links
        WHERE note_id NOT IN (SELECT id FROM notes)
           OR node_id NOT IN (SELECT id FROM graph_nodes)
        """
    )


def _split_frontier_digests_from_notes(conn: sqlite3.Connection, _schema_path: Path) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS investment_news_digests (
          id TEXT PRIMARY KEY,
          source_key TEXT NOT NULL UNIQUE,
          industry_key TEXT NOT NULL DEFAULT '',
          industry_name TEXT NOT NULL DEFAULT '',
          digest_date TEXT NOT NULL,
          generated_at TEXT NOT NULL DEFAULT '',
          digest_text TEXT NOT NULL DEFAULT '',
          source_items_json TEXT NOT NULL DEFAULT '[]',
          metadata_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_investment_news_digests_date
          ON investment_news_digests(digest_date DESC, industry_key);
        """
    )
    rows = conn.execute(
        """
        SELECT id, source_message_id, title, raw_text, note_date, received_at, metadata_json
        FROM notes
        WHERE source IN ('investment_news', 'vibe_research')
           OR raw_text LIKE 'Investment News 今日要点%'
        """
    ).fetchall()
    note_ids: list[str] = []
    for row in rows:
        note_id, source_message_id, title, raw_text, note_date, received_at, metadata_json = row
        try:
            metadata = json.loads(metadata_json or "{}")
        except json.JSONDecodeError:
            metadata = {}
        source_key = str(source_message_id or f"legacy:{note_id}")
        digest_id = f"investment-digest:{hashlib.sha256(source_key.encode('utf-8')).hexdigest()[:20]}"
        industry_key = str(metadata.get("industry_key") or "")
        industry_name = str(metadata.get("industry_name") or title or industry_key)
        generated_at = str(metadata.get("generated_at") or received_at or note_date or "")
        source_items = metadata.get("source_items") if isinstance(metadata.get("source_items"), list) else []
        conn.execute(
            """
            INSERT INTO investment_news_digests (
              id, source_key, industry_key, industry_name, digest_date,
              generated_at, digest_text, source_items_json, metadata_json, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(source_key) DO UPDATE SET
              industry_key = excluded.industry_key,
              industry_name = excluded.industry_name,
              digest_date = excluded.digest_date,
              generated_at = excluded.generated_at,
              digest_text = excluded.digest_text,
              source_items_json = excluded.source_items_json,
              metadata_json = excluded.metadata_json,
              updated_at = CURRENT_TIMESTAMP
            """,
            (
                digest_id,
                source_key,
                industry_key,
                industry_name,
                str(note_date or "")[:10],
                generated_at,
                str(raw_text or ""),
                json.dumps(source_items, ensure_ascii=False),
                json.dumps({**metadata, "migrated_from_note_id": note_id}, ensure_ascii=False),
            ),
        )
        note_ids.append(str(note_id))

    if not note_ids:
        return
    placeholders = ",".join("?" for _ in note_ids)
    conn.execute(f"DELETE FROM note_links WHERE note_id IN ({placeholders})", note_ids)
    conn.execute(f"DELETE FROM note_ai_outputs WHERE note_id IN ({placeholders})", note_ids)
    conn.execute(f"DELETE FROM note_ingest_logs WHERE note_id IN ({placeholders})", note_ids)
    conn.execute(f"DELETE FROM notes WHERE id IN ({placeholders})", note_ids)


def _add_note_overview_analyses(conn: sqlite3.Connection, _schema_path: Path) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS note_overview_analyses (
          id TEXT PRIMARY KEY,
          notes_signature TEXT NOT NULL,
          note_count INTEGER NOT NULL DEFAULT 0,
          provider TEXT NOT NULL DEFAULT 'deepseek',
          model TEXT NOT NULL DEFAULT '',
          analysis_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_note_overview_created
          ON note_overview_analyses(created_at DESC);
        """
    )


def _detach_industry_card_names(conn: sqlite3.Connection, _schema_path: Path) -> None:
    detached_types = ("stage", "segment", "material", "component", "process")
    placeholders = ",".join("?" for _ in detached_types)
    rows = conn.execute(
        f"""
        SELECT id, label, summary, metadata_json
        FROM graph_nodes
        WHERE type IN ({placeholders})
        """,
        detached_types,
    ).fetchall()
    for node_id, label, summary, metadata_json in rows:
        try:
            metadata = json.loads(metadata_json or "{}")
        except json.JSONDecodeError:
            metadata = {}
        entity_id = str(metadata.pop("entity_id", "") or "")
        profile = conn.execute(
            "SELECT label, summary, metadata_json FROM entity_profiles WHERE id = ?",
            (entity_id,),
        ).fetchone() if entity_id else None
        if profile:
            try:
                profile_metadata = json.loads(profile[2] or "{}")
            except json.JSONDecodeError:
                profile_metadata = {}
            metadata = {**metadata, **profile_metadata}
            label = profile[0] or label
            summary = profile[1] or summary
        metadata.pop("entity_id", None)
        conn.execute(
            "UPDATE graph_nodes SET label = ?, summary = ?, metadata_json = ? WHERE id = ?",
            (label, summary or "", json.dumps(metadata, ensure_ascii=False), node_id),
        )
    conn.execute(
        f"DELETE FROM entity_profiles WHERE entity_type IN ({placeholders})",
        detached_types,
    )


MIGRATIONS: tuple[tuple[int, str, Migration], ...] = (
    (1, "baseline_schema", _baseline_schema),
    (2, "runtime_schema_upgrades", _runtime_schema_upgrades),
    (3, "repair_orphan_references", repair_orphan_references),
    (4, "split_frontier_digests_from_notes", _split_frontier_digests_from_notes),
    (5, "add_note_overview_analyses", _add_note_overview_analyses),
    (6, "detach_industry_card_names", _detach_industry_card_names),
)


def apply_migrations(conn: sqlite3.Connection, schema_path: Path) -> int:
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    applied = {row[0] for row in conn.execute("SELECT version FROM schema_migrations")}
    for version, name, migration in MIGRATIONS:
        if version in applied:
            continue
        migration(conn, schema_path)
        conn.execute(
            "INSERT INTO schema_migrations (version, name) VALUES (?, ?)",
            (version, name),
        )
        conn.commit()
    return max((version for version, _name, _migration in MIGRATIONS), default=0)
