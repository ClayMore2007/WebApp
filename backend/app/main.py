from __future__ import annotations

import json
import hashlib
import os
import re
import subprocess
import sys
from html import unescape
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse
import sqlite3
import time
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from urllib.error import HTTPError
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[2]
DB_PATH = ROOT / "data" / "app.db"
FRONTEND_ROOT = ROOT / "frontend" / "dist"
if not FRONTEND_ROOT.exists():
    FRONTEND_ROOT = ROOT / "frontend"
HOST = "127.0.0.1"
PORT = 8787
try:
    LOCAL_TZ = ZoneInfo("Asia/Shanghai")
except ZoneInfoNotFoundError:
    LOCAL_TZ = timezone(timedelta(hours=8))


def load_local_env() -> None:
    env_path = ROOT / ".env.local"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


load_local_env()


def row_to_dict(row: sqlite3.Row) -> dict:
    result = dict(row)
    for key in ("metadata_json", "config_json"):
        if key in result:
            try:
                result[key.replace("_json", "")] = json.loads(result.pop(key) or "{}")
            except json.JSONDecodeError:
                result[key.replace("_json", "")] = {}
    return result


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    ensure_entity_schema(conn)
    ensure_stock_schema(conn)
    ensure_notes_schema(conn)
    return conn


SHAREABLE_ENTITY_TYPES = {"company", "stage", "segment", "material", "component", "process"}
SHARED_METADATA_KEYS = {
    "note",
    "holding",
    "focus_watch",
    "focus_reason",
    "not_started",
    "startup_time",
    "info_source",
    "importance_level",
    "ticker",
    "stock_code",
    "exchange",
    "board",
    "industry",
    "pinyin_initials",
    "pinyin_aliases",
    "stock_source",
    "watch_status",
    "mapping_status",
    "website",
    "aliases",
}


def ensure_entity_schema(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS entity_profiles (
          id TEXT PRIMARY KEY,
          entity_type TEXT NOT NULL,
          label TEXT NOT NULL,
          summary TEXT NOT NULL DEFAULT '',
          metadata_json TEXT NOT NULL DEFAULT '{}',
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_entity_profiles_type ON entity_profiles(entity_type)")


def ensure_stock_schema(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS stock_master (
          ticker TEXT PRIMARY KEY,
          code TEXT NOT NULL,
          name TEXT NOT NULL,
          exchange TEXT NOT NULL,
          market TEXT NOT NULL DEFAULT 'A股',
          board TEXT NOT NULL DEFAULT '',
          industry TEXT NOT NULL DEFAULT '',
          pinyin_initials TEXT NOT NULL DEFAULT '',
          pinyin_aliases TEXT NOT NULL DEFAULT '',
          search_text TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    existing_columns = {row[1] for row in conn.execute("PRAGMA table_info(stock_master)")}
    if "pinyin_aliases" not in existing_columns:
        conn.execute("ALTER TABLE stock_master ADD COLUMN pinyin_aliases TEXT NOT NULL DEFAULT ''")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_stock_master_code ON stock_master(code)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_stock_master_name ON stock_master(name)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_stock_master_initials ON stock_master(pinyin_initials)")


def ensure_notes_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS notes (
          id TEXT PRIMARY KEY,
          source TEXT NOT NULL DEFAULT 'manual',
          source_message_id TEXT,
          sender TEXT NOT NULL DEFAULT '',
          conversation_id TEXT NOT NULL DEFAULT '',
          raw_text TEXT NOT NULL,
          normalized_text TEXT NOT NULL DEFAULT '',
          note_date TEXT NOT NULL,
          received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          status TEXT NOT NULL DEFAULT 'raw_imported',
          ai_status TEXT NOT NULL DEFAULT 'pending',
          priority TEXT NOT NULL DEFAULT 'P5',
          title TEXT NOT NULL DEFAULT '',
          summary TEXT NOT NULL DEFAULT '',
          content_hash TEXT NOT NULL,
          metadata_json TEXT NOT NULL DEFAULT '{}'
        );

        CREATE TABLE IF NOT EXISTS note_ai_outputs (
          id TEXT PRIMARY KEY,
          note_id TEXT NOT NULL,
          provider TEXT NOT NULL DEFAULT 'deepseek',
          model TEXT NOT NULL DEFAULT '',
          prompt_version TEXT NOT NULL DEFAULT 'notes-v1',
          short_title TEXT NOT NULL DEFAULT '',
          summary TEXT NOT NULL DEFAULT '',
          detailed_summary TEXT NOT NULL DEFAULT '',
          key_points_json TEXT NOT NULL DEFAULT '[]',
          tags_json TEXT NOT NULL DEFAULT '[]',
          entities_json TEXT NOT NULL DEFAULT '[]',
          action_items_json TEXT NOT NULL DEFAULT '[]',
          related_node_ids_json TEXT NOT NULL DEFAULT '[]',
          importance_level TEXT NOT NULL DEFAULT '',
          confidence TEXT NOT NULL DEFAULT 'medium',
          raw_response_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (note_id) REFERENCES notes(id)
        );

        CREATE TABLE IF NOT EXISTS note_links (
          id TEXT PRIMARY KEY,
          note_id TEXT NOT NULL,
          node_id TEXT NOT NULL,
          relation_type TEXT NOT NULL DEFAULT 'mentions',
          confidence TEXT NOT NULL DEFAULT 'candidate',
          review_status TEXT NOT NULL DEFAULT 'pending',
          metadata_json TEXT NOT NULL DEFAULT '{}',
          FOREIGN KEY (note_id) REFERENCES notes(id),
          FOREIGN KEY (node_id) REFERENCES graph_nodes(id)
        );

        CREATE TABLE IF NOT EXISTS note_ingest_logs (
          id TEXT PRIMARY KEY,
          note_id TEXT,
          source TEXT NOT NULL DEFAULT '',
          payload_json TEXT NOT NULL DEFAULT '{}',
          status TEXT NOT NULL DEFAULT 'received',
          error TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (note_id) REFERENCES notes(id)
        );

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

        CREATE UNIQUE INDEX IF NOT EXISTS idx_notes_source_message ON notes(source, source_message_id) WHERE source_message_id IS NOT NULL AND source_message_id != '';
        CREATE INDEX IF NOT EXISTS idx_notes_note_date ON notes(note_date);
        CREATE INDEX IF NOT EXISTS idx_notes_status ON notes(status);
        CREATE INDEX IF NOT EXISTS idx_notes_ai_status ON notes(ai_status);
        CREATE INDEX IF NOT EXISTS idx_notes_content_hash ON notes(content_hash);
        CREATE INDEX IF NOT EXISTS idx_note_ai_outputs_note ON note_ai_outputs(note_id);
        CREATE INDEX IF NOT EXISTS idx_note_links_note ON note_links(note_id);
        CREATE INDEX IF NOT EXISTS idx_note_links_node ON note_links(node_id);
        CREATE INDEX IF NOT EXISTS idx_investment_news_item_analysis_url ON investment_news_item_analysis(source_url);
        """
    )
    existing_columns = {row[1] for row in conn.execute("PRAGMA table_info(notes)")}
    if "priority" not in existing_columns:
        conn.execute("ALTER TABLE notes ADD COLUMN priority TEXT NOT NULL DEFAULT 'P5'")
    existing_output_columns = {row[1] for row in conn.execute("PRAGMA table_info(note_ai_outputs)")}
    if "detailed_summary" not in existing_output_columns:
        conn.execute("ALTER TABLE note_ai_outputs ADD COLUMN detailed_summary TEXT NOT NULL DEFAULT ''")
    if "key_points_json" not in existing_output_columns:
        conn.execute("ALTER TABLE note_ai_outputs ADD COLUMN key_points_json TEXT NOT NULL DEFAULT '[]'")


def load_metadata(value: str | None) -> dict:
    try:
        result = json.loads(value or "{}")
    except json.JSONDecodeError:
        return {}
    return result if isinstance(result, dict) else {}


def shared_metadata(metadata: dict) -> dict:
    return {key: metadata[key] for key in SHARED_METADATA_KEYS if key in metadata}


def merge_shared_metadata(*items: dict) -> dict:
    merged: dict = {}
    for item in items:
        for key, value in shared_metadata(item).items():
            if key not in merged:
                merged[key] = value
    return merged


def stock_metadata_for_company(conn: sqlite3.Connection, label: str) -> dict:
    if not label:
        return {}
    try:
        row = conn.execute(
            """
            SELECT ticker, code, exchange, board, industry, pinyin_initials, pinyin_aliases, source
            FROM stock_master
            WHERE name = ?
            LIMIT 1
            """,
            (label,),
        ).fetchone()
    except sqlite3.OperationalError:
        return {}
    if not row:
        return {}
    return {
        "ticker": row["ticker"],
        "stock_code": row["code"],
        "exchange": row["exchange"],
        "board": row["board"],
        "industry": row["industry"],
        "pinyin_initials": row["pinyin_initials"],
        "pinyin_aliases": row["pinyin_aliases"],
        "stock_source": row["source"],
    }


def normalize_entity_key(value: str) -> str:
    return re.sub(r"\s+", "", value.strip().lower())


def entity_natural_key(node_type: str, label: str, metadata: dict) -> str:
    if node_type == "company":
        return label
    return str(metadata.get("ticker") or label or "")


def entity_id_for(node_type: str, label: str, metadata: dict) -> str | None:
    if node_type not in SHAREABLE_ENTITY_TYPES:
        return None
    natural_key = entity_natural_key(node_type, label, metadata).strip()
    if not natural_key:
        return None
    digest = hashlib.sha1(f"{node_type}:{normalize_entity_key(natural_key)}".encode("utf-8")).hexdigest()[:16]
    return f"entity:{node_type}:{digest}"


def merge_entity_profile(conn: sqlite3.Connection, old_entity_id: str | None, entity_id: str) -> None:
    if not old_entity_id or old_entity_id == entity_id:
        return
    old_profile = conn.execute("SELECT * FROM entity_profiles WHERE id = ?", (old_entity_id,)).fetchone()
    if not old_profile:
        return
    new_profile = conn.execute("SELECT * FROM entity_profiles WHERE id = ?", (entity_id,)).fetchone()
    if not new_profile:
        conn.execute("UPDATE entity_profiles SET id = ?, updated_at = ? WHERE id = ?", (entity_id, time.strftime("%Y-%m-%d %H:%M:%S"), old_entity_id))
        return

    old_metadata = load_metadata(old_profile["metadata_json"])
    new_metadata = load_metadata(new_profile["metadata_json"])
    merged_metadata = {**old_metadata, **new_metadata}
    updates = {
        "label": new_profile["label"] or old_profile["label"],
        "summary": new_profile["summary"] or old_profile["summary"],
        "metadata_json": json.dumps(merged_metadata, ensure_ascii=False),
        "updated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    conn.execute(
        """
        UPDATE entity_profiles
        SET label = ?, summary = ?, metadata_json = ?, updated_at = ?
        WHERE id = ?
        """,
        (updates["label"], updates["summary"], updates["metadata_json"], updates["updated_at"], entity_id),
    )
    conn.execute("DELETE FROM entity_profiles WHERE id = ?", (old_entity_id,))


def sync_entity_profile(conn: sqlite3.Connection, entity_id: str, node: dict) -> sqlite3.Row:
    exists = conn.execute("SELECT * FROM entity_profiles WHERE id = ?", (entity_id,)).fetchone()
    metadata = node.get("metadata") or {}
    if node.get("type") == "company":
        metadata = {**stock_metadata_for_company(conn, str(node.get("label") or "")), **metadata}
    if not exists:
        conn.execute(
            """
            INSERT INTO entity_profiles (id, entity_type, label, summary, metadata_json)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                entity_id,
                node.get("type") or "unknown",
                node.get("label") or "",
                node.get("summary") or "",
                json.dumps(shared_metadata(metadata), ensure_ascii=False),
            ),
        )
        return conn.execute("SELECT * FROM entity_profiles WHERE id = ?", (entity_id,)).fetchone()

    current_metadata = load_metadata(exists["metadata_json"])
    incoming_metadata = shared_metadata(metadata)
    merged_metadata = merge_shared_metadata(current_metadata, incoming_metadata)
    updates = {}
    if merged_metadata != current_metadata:
        updates["metadata_json"] = json.dumps(merged_metadata, ensure_ascii=False)
    if not exists["summary"] and node.get("summary"):
        updates["summary"] = node.get("summary") or ""
    if updates:
        updates["updated_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
        assignments = ", ".join(f"{key} = ?" for key in updates)
        conn.execute(f"UPDATE entity_profiles SET {assignments} WHERE id = ?", [*updates.values(), entity_id])
        exists = conn.execute("SELECT * FROM entity_profiles WHERE id = ?", (entity_id,)).fetchone()
    return exists


def migrate_entity_shared_metadata(conn: sqlite3.Connection, entity_id: str, node_type: str) -> None:
    profile = conn.execute("SELECT metadata_json FROM entity_profiles WHERE id = ?", (entity_id,)).fetchone()
    if not profile:
        return
    current_metadata = load_metadata(profile["metadata_json"])
    node_metadata_items: list[dict] = []
    rows = conn.execute(
        "SELECT id, type, label, metadata_json FROM graph_nodes WHERE type = ?",
        (node_type,),
    ).fetchall()
    for row in rows:
        metadata = load_metadata(row["metadata_json"])
        row_entity_id = metadata.get("entity_id") or entity_id_for(str(row["type"] or ""), str(row["label"] or ""), metadata)
        if row_entity_id != entity_id:
            continue
        if row["type"] == "company":
            metadata = {**stock_metadata_for_company(conn, str(row["label"] or "")), **metadata}
        node_metadata_items.append(metadata)
        if metadata.get("entity_id") != entity_id:
            metadata = {**metadata, "entity_id": entity_id}
            conn.execute(
                "UPDATE graph_nodes SET metadata_json = ? WHERE id = ?",
                (json.dumps(metadata, ensure_ascii=False), row["id"]),
            )
    merged_metadata = merge_shared_metadata(current_metadata, *node_metadata_items)
    if merged_metadata != current_metadata:
        conn.execute(
            "UPDATE entity_profiles SET metadata_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(merged_metadata, ensure_ascii=False), time.strftime("%Y-%m-%d %H:%M:%S"), entity_id),
        )


def ensure_entity_profile(conn: sqlite3.Connection, node: dict) -> dict | None:
    metadata = node.get("metadata") or {}
    entity_id = entity_id_for(str(node.get("type") or ""), str(node.get("label") or ""), metadata)
    if not entity_id:
        return None
    old_entity_id = metadata.get("entity_id")
    merge_entity_profile(conn, str(old_entity_id) if old_entity_id else None, entity_id)
    if metadata.get("entity_id") != entity_id:
        metadata = {**metadata, "entity_id": entity_id}
        conn.execute(
            "UPDATE graph_nodes SET metadata_json = ? WHERE id = ?",
            (json.dumps(metadata, ensure_ascii=False), node["id"]),
        )
        node["metadata"] = metadata
    exists = sync_entity_profile(conn, entity_id, node)
    migrate_entity_shared_metadata(conn, entity_id, str(node.get("type") or ""))
    exists = conn.execute("SELECT * FROM entity_profiles WHERE id = ?", (entity_id,)).fetchone()
    profile = row_to_dict(exists)
    node["entity_id"] = entity_id
    node["entity"] = profile
    return profile


def update_entity_profile(conn: sqlite3.Connection, entity_id: str, payload: dict) -> None:
    exists = conn.execute("SELECT metadata_json FROM entity_profiles WHERE id = ?", (entity_id,)).fetchone()
    if not exists:
        return
    updates = {}
    if "label" in payload:
        updates["label"] = payload["label"]
    if "summary" in payload:
        updates["summary"] = payload["summary"]
    metadata_update = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else None
    if metadata_update is not None:
        current_metadata = load_metadata(exists["metadata_json"])
        updates["metadata_json"] = json.dumps({**current_metadata, **metadata_update}, ensure_ascii=False)
    if not updates:
        return
    updates["updated_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
    assignments = ", ".join(f"{key} = ?" for key in updates)
    conn.execute(
        f"UPDATE entity_profiles SET {assignments} WHERE id = ?",
        [*updates.values(), entity_id],
    )


def attach_entities(conn: sqlite3.Connection, nodes: list[dict]) -> list[dict]:
    for node in nodes:
        ensure_entity_profile(conn, node)
    return nodes


CONFIDENCE_RANK = {
    "unverified": 0,
    "candidate": 1,
    "low": 1,
    "medium": 2,
    "probable": 3,
    "high": 3,
    "confirmed": 4,
}


def confidence_rank(value: str | None) -> int:
    return CONFIDENCE_RANK.get(str(value or "").lower(), 0)


def summarize_evidence(rows: list[dict]) -> dict:
    if not rows:
        return {
            "count": 0,
            "confidence": "unverified",
            "review_status": "missing",
            "sources": [],
            "claims": [],
        }

    best = max(rows, key=lambda row: confidence_rank(row.get("confidence")))
    statuses = {str(row.get("review_status") or "").lower() for row in rows}
    review_status = "confirmed" if "confirmed" in statuses else "reviewed" if "reviewed" in statuses else "pending"
    sources = []
    seen = set()
    for row in rows:
        source_id = row.get("source_id")
        if source_id in seen:
            continue
        seen.add(source_id)
        sources.append(
            {
                "id": source_id,
                "title": row.get("source_title") or "",
                "publisher": row.get("source_publisher") or "",
                "source_type": row.get("source_type") or "",
                "url": row.get("source_url") or "",
                "published_at": row.get("source_published_at"),
            }
        )
        if len(sources) >= 3:
            break

    claims = [row.get("claim") for row in rows if row.get("claim")]
    return {
        "count": len(rows),
        "confidence": best.get("confidence") or "candidate",
        "review_status": review_status,
        "sources": sources,
        "claims": claims[:2],
    }


def get_evidence_index(conn: sqlite3.Connection, table: str, key: str) -> dict[str, dict]:
    try:
        rows = [
            row_to_dict(row)
            for row in conn.execute(
                f"""
                SELECT
                    ev.*,
                    src.title AS source_title,
                    src.publisher AS source_publisher,
                    src.source_type AS source_type,
                    src.url AS source_url,
                    src.published_at AS source_published_at
                FROM {table} ev
                LEFT JOIN evidence_sources src ON src.id = ev.source_id
                ORDER BY
                    CASE ev.confidence
                        WHEN 'confirmed' THEN 5
                        WHEN 'high' THEN 4
                        WHEN 'probable' THEN 3
                        WHEN 'medium' THEN 2
                        WHEN 'candidate' THEN 1
                        ELSE 0
                    END DESC,
                    COALESCE(src.published_at, ev.reviewed_at, ev.expires_at, '') DESC
                """
            )
        ]
    except sqlite3.OperationalError:
        return {}

    grouped: dict[str, list[dict]] = {}
    for row in rows:
        grouped.setdefault(str(row.get(key)), []).append(row)
    return {item_id: summarize_evidence(items) for item_id, items in grouped.items()}


def attach_evidence(rows: list[dict], evidence_index: dict[str, dict]) -> list[dict]:
    for row in rows:
        row["evidence"] = evidence_index.get(
            row["id"],
            {
                "count": 0,
                "confidence": "unverified",
                "review_status": "missing",
                "sources": [],
                "claims": [],
            },
        )
    return rows


def get_graph() -> dict:
    with get_connection() as conn:
        nodes = [row_to_dict(row) for row in conn.execute("SELECT * FROM graph_nodes ORDER BY focus_score DESC")]
        attach_entities(conn, nodes)
        edges = [row_to_dict(row) for row in conn.execute("SELECT * FROM graph_edges")]
        attach_evidence(nodes, get_evidence_index(conn, "node_evidence", "node_id"))
        attach_evidence(edges, get_evidence_index(conn, "relation_evidence", "edge_id"))
        items = [
            row_to_dict(row)
            for row in conn.execute(
                """
                SELECT items.*, sources.name AS source_name
                FROM items
                LEFT JOIN sources ON sources.id = items.source_id
                ORDER BY COALESCE(published_at, fetched_at) DESC
                LIMIT 80
                """
            )
        ]
    return {"nodes": nodes, "edges": edges, "items": items}


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict]:
    return [row_to_dict(row) for row in rows]


def get_dashboard() -> dict:
    with get_connection() as conn:
        nodes = rows_to_dicts(
            conn.execute(
                """
                SELECT *
                FROM graph_nodes
                ORDER BY focus_score DESC, label
                """
            ).fetchall()
        )
        edges = rows_to_dicts(conn.execute("SELECT * FROM graph_edges").fetchall())
        tasks = rows_to_dicts(
            conn.execute(
                """
                SELECT agent_tasks.*, graph_nodes.label AS node_label, graph_nodes.type AS node_type
                FROM agent_tasks
                LEFT JOIN graph_nodes ON graph_nodes.id = agent_tasks.node_id
                ORDER BY start_at, priority, due_at
                """
            ).fetchall()
        )
        items = rows_to_dicts(
            conn.execute(
                """
                SELECT items.*, sources.name AS source_name
                FROM items
                LEFT JOIN sources ON sources.id = items.source_id
                ORDER BY COALESCE(published_at, fetched_at) DESC
                LIMIT 20
                """
            ).fetchall()
        )

    def count_by(values: list[dict], key: str) -> list[dict]:
        counts: dict[str, int] = {}
        for value in values:
            name = str(value.get(key) or "unknown")
            counts[name] = counts.get(name, 0) + 1
        return [{"name": name, "value": count} for name, count in sorted(counts.items())]

    def average_focus_by_type() -> list[dict]:
        groups: dict[str, list[float]] = {}
        for node in nodes:
            groups.setdefault(str(node.get("type") or "unknown"), []).append(float(node.get("focus_score") or 0))
        return [
            {"name": name, "value": round(sum(values) / len(values), 1), "count": len(values)}
            for name, values in sorted(groups.items(), key=lambda item: item[0])
        ]

    def task_count_by_lane() -> list[dict]:
        counts: dict[str, int] = {}
        for task in tasks:
            lane = str(task.get("agent_lane") or "未分配")
            counts[lane] = counts.get(lane, 0) + 1
        return [{"name": name, "value": count} for name, count in sorted(counts.items())]

    return {
        "summary": {
            "nodes": len(nodes),
            "edges": len(edges),
            "tasks": len(tasks),
            "items": len(items),
            "active_nodes": sum(1 for node in nodes if node.get("cycle_status") == "active"),
            "high_focus_nodes": sum(1 for node in nodes if float(node.get("focus_score") or 0) >= 80),
        },
        "charts": {
            "node_type_counts": count_by(nodes, "type"),
            "cycle_counts": count_by(nodes, "cycle_status"),
            "focus_by_type": average_focus_by_type(),
            "task_count_by_lane": task_count_by_lane(),
            "task_status_counts": count_by(tasks, "status"),
        },
        "tasks": tasks,
        "top_nodes": nodes[:12],
        "recent_items": items,
    }


def get_related_items(conn: sqlite3.Connection, node_id: str) -> list[dict]:
    rows = [
        row_to_dict(row)
        for row in conn.execute(
            """
            SELECT items.*, sources.name AS source_name
            FROM items
            LEFT JOIN sources ON sources.id = items.source_id
            ORDER BY COALESCE(published_at, fetched_at) DESC
            LIMIT 200
            """
        )
    ]
    return [item for item in rows if node_id in item.get("metadata", {}).get("matched_node_ids", [])]


def search_stocks(query: str, limit: int = 20) -> list[dict]:
    text = query.strip().lower()
    if not text:
        return []
    limit = max(1, min(limit, 50))
    exact = text.replace(".", "").replace(" ", "")
    like = f"%{text}%"
    prefix = f"{text}%"
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT ticker, code, name, exchange, market, board, industry, pinyin_initials, pinyin_aliases, source, updated_at
            FROM stock_master
            WHERE
              lower(code) LIKE ?
              OR lower(ticker) LIKE ?
              OR lower(name) LIKE ?
              OR lower(pinyin_initials) LIKE ?
              OR lower(pinyin_aliases) LIKE ?
              OR lower(search_text) LIKE ?
            ORDER BY
              CASE
                WHEN lower(code) = ? THEN 0
                WHEN lower(ticker) = ? THEN 1
                WHEN lower(code) LIKE ? THEN 2
                WHEN lower(pinyin_initials) LIKE ? THEN 3
                WHEN lower(pinyin_aliases) LIKE ? THEN 3
                WHEN lower(name) LIKE ? THEN 4
                ELSE 5
              END,
              code
            LIMIT ?
            """,
            (prefix, prefix, like, prefix, prefix, like, exact, exact, prefix, prefix, prefix, like, limit),
        ).fetchall()
    return rows_to_dicts(rows)


def get_node(node_id: str) -> dict | None:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM graph_nodes WHERE id = ?", (node_id,)).fetchone()
        if not row:
            return None
        node = row_to_dict(row)
        ensure_entity_profile(conn, node)
        outgoing = [row_to_dict(item) for item in conn.execute("SELECT * FROM graph_edges WHERE source = ?", (node_id,))]
        incoming = [row_to_dict(item) for item in conn.execute("SELECT * FROM graph_edges WHERE target = ?", (node_id,))]
        related_items = get_related_items(conn, node_id)
    node["outgoing"] = outgoing
    node["incoming"] = incoming
    node["related_items"] = related_items
    return node


def read_json_body(handler: SimpleHTTPRequestHandler) -> dict:
    length = int(handler.headers.get("Content-Length") or "0")
    if length <= 0:
        return {}
    body = handler.rfile.read(length).decode("utf-8")
    return json.loads(body or "{}")


def now_utc() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def today_local() -> str:
    return datetime.now(LOCAL_TZ).date().isoformat()


def clean_note_text(value: str) -> str:
    return re.sub(r"\s+", " ", value or "").strip()


def json_list(value: str | None) -> list:
    try:
        result = json.loads(value or "[]")
    except json.JSONDecodeError:
        return []
    return result if isinstance(result, list) else []


def json_object(value: str | None) -> dict:
    try:
        result = json.loads(value or "{}")
    except json.JSONDecodeError:
        return {}
    return result if isinstance(result, dict) else {}


def note_content_hash(text: str, source: str = "", source_message_id: str = "") -> str:
    basis = "\n".join([source, source_message_id, clean_note_text(text)])
    return hashlib.sha256(basis.encode("utf-8")).hexdigest()


def note_id_for(content_hash: str) -> str:
    return f"note:{content_hash[:18]}"


def note_output_to_dict(row: sqlite3.Row | None) -> dict | None:
    if not row:
        return None
    result = dict(row)
    for key in ("key_points_json", "tags_json", "entities_json", "action_items_json", "related_node_ids_json"):
        result[key.replace("_json", "")] = json_list(result.pop(key, "[]"))
    result["raw_response"] = json_object(result.pop("raw_response_json", "{}"))
    return result


def normalize_note_priority(value: object) -> str:
    priority = str(value or "").strip().upper()
    return priority if re.fullmatch(r"P[0-5]", priority) else "P5"


def note_to_dict(row: sqlite3.Row, ai_output: dict | None = None, links: list[dict] | None = None) -> dict:
    result = dict(row)
    result["priority"] = normalize_note_priority(result.get("priority") or (ai_output or {}).get("importance_level"))
    result["metadata"] = json_object(result.pop("metadata_json", "{}"))
    result["ai_output"] = ai_output
    result["links"] = links or []
    return result


def latest_note_outputs(conn: sqlite3.Connection, note_ids: list[str]) -> dict[str, dict]:
    if not note_ids:
        return {}
    placeholders = ",".join("?" for _ in note_ids)
    rows = conn.execute(
        f"""
        SELECT out.*
        FROM note_ai_outputs out
        JOIN (
          SELECT note_id, MAX(created_at) AS created_at
          FROM note_ai_outputs
          WHERE note_id IN ({placeholders})
          GROUP BY note_id
        ) latest ON latest.note_id = out.note_id AND latest.created_at = out.created_at
        """,
        note_ids,
    ).fetchall()
    return {row["note_id"]: note_output_to_dict(row) for row in rows}


def note_links_for(conn: sqlite3.Connection, note_id: str) -> list[dict]:
    return [
        row_to_dict(row)
        for row in conn.execute(
            """
            SELECT note_links.*, graph_nodes.label AS node_label, graph_nodes.type AS node_type
            FROM note_links
            LEFT JOIN graph_nodes ON graph_nodes.id = note_links.node_id
            WHERE note_links.note_id = ?
            ORDER BY note_links.confidence DESC, graph_nodes.label
            """,
            (note_id,),
        )
    ]


def list_notes(params: dict[str, list[str]]) -> dict:
    month = (params.get("month", [""])[0] or "").strip()
    start = (params.get("start", [""])[0] or "").strip()[:10]
    end = (params.get("end", [""])[0] or "").strip()[:10]
    search = (params.get("q", [""])[0] or "").strip()
    source = (params.get("source", [""])[0] or "").strip()
    sources = [item.strip() for item in source.split(",") if item.strip()]
    status = (params.get("status", [""])[0] or "").strip()
    ai_status = (params.get("ai_status", [""])[0] or "").strip()
    try:
        limit = max(1, min(500, int(params.get("limit", ["250"])[0])))
    except ValueError:
        limit = 250

    clauses = []
    values: list[object] = []
    if start:
        clauses.append("note_date >= ?")
        values.append(start)
    if end:
        clauses.append("note_date <= ?")
        values.append(end)
    if month and not (start or end):
        clauses.append("note_date LIKE ?")
        values.append(f"{month}%")
    if search:
        like_search = f"%{search}%"
        clauses.append(
            """
            (
              title LIKE ?
              OR summary LIKE ?
              OR raw_text LIKE ?
              OR normalized_text LIKE ?
              OR EXISTS (
                SELECT 1
                FROM note_ai_outputs out
                WHERE out.note_id = notes.id
                  AND (
                    out.short_title LIKE ?
                    OR out.summary LIKE ?
                    OR out.detailed_summary LIKE ?
                    OR out.key_points_json LIKE ?
                    OR out.tags_json LIKE ?
                    OR out.entities_json LIKE ?
                    OR out.action_items_json LIKE ?
                    OR out.raw_response_json LIKE ?
                  )
              )
              OR EXISTS (
                SELECT 1
                FROM note_links link
                LEFT JOIN graph_nodes node ON node.id = link.node_id
                WHERE link.note_id = notes.id
                  AND (
                    link.relation_type LIKE ?
                    OR link.metadata_json LIKE ?
                    OR node.label LIKE ?
                    OR node.summary LIKE ?
                  )
              )
            )
            """
        )
        values.extend([like_search] * 16)
    if sources:
        if len(sources) == 1:
            clauses.append("source = ?")
            values.append(sources[0])
        else:
            placeholders = ",".join("?" for _ in sources)
            clauses.append(f"source IN ({placeholders})")
            values.extend(sources)
    if status:
        clauses.append("status = ?")
        values.append(status)
    if ai_status:
        clauses.append("ai_status = ?")
        values.append(ai_status)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT *
            FROM notes
            {where}
            ORDER BY note_date DESC, received_at DESC
            LIMIT ?
            """,
            [*values, limit],
        ).fetchall()
        note_ids = [row["id"] for row in rows]
        outputs = latest_note_outputs(conn, note_ids)
        notes = [note_to_dict(row, outputs.get(row["id"])) for row in rows]
    return {"notes": notes}


def get_note(note_id: str) -> dict | None:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
        if not row:
            return None
        output = latest_note_outputs(conn, [note_id]).get(note_id)
        links = note_links_for(conn, note_id)
        return note_to_dict(row, output, links)


def create_note(payload: dict) -> dict:
    raw_text = str(payload.get("raw_text") or payload.get("text") or "").strip()
    if not raw_text:
        raise ValueError("raw_text is required")
    source = str(payload.get("source") or "manual").strip() or "manual"
    source_message_id = str(payload.get("source_message_id") or "").strip()
    received_at = str(payload.get("received_at") or now_utc())
    note_date = str(payload.get("note_date") or today_local())[:10]
    normalized_text = clean_note_text(payload.get("normalized_text") or raw_text)
    content_hash = note_content_hash(raw_text, source, source_message_id)
    note_id = str(payload.get("id") or note_id_for(content_hash))
    metadata = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}
    title = str(payload.get("title") or "").strip()
    summary = str(payload.get("summary") or "").strip()
    priority = normalize_note_priority(payload.get("priority"))

    with get_connection() as conn:
        if source_message_id:
            existing = conn.execute(
                "SELECT * FROM notes WHERE source = ? AND source_message_id = ?",
                (source, source_message_id),
            ).fetchone()
            if existing:
                return note_to_dict(existing, latest_note_outputs(conn, [existing["id"]]).get(existing["id"]))
        existing = conn.execute("SELECT * FROM notes WHERE content_hash = ?", (content_hash,)).fetchone()
        if existing:
            return note_to_dict(existing, latest_note_outputs(conn, [existing["id"]]).get(existing["id"]))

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
                str(payload.get("sender") or ""),
                str(payload.get("conversation_id") or ""),
                raw_text,
                normalized_text,
                note_date,
                received_at,
                str(payload.get("status") or "raw_imported"),
                str(payload.get("ai_status") or "pending"),
                priority,
                title,
                summary,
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
                f"note-log:{int(time.time() * 1000)}:{content_hash[:8]}",
                note_id,
                source,
                json.dumps(payload, ensure_ascii=False),
                "received",
            ),
        )
    return get_note(note_id) or {"id": note_id}


def update_note(note_id: str, payload: dict) -> dict | None:
    allowed = {
        "raw_text",
        "normalized_text",
        "note_date",
        "status",
        "ai_status",
        "priority",
        "title",
        "summary",
    }
    updates = {key: payload[key] for key in allowed if key in payload}
    metadata_update = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else None
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
        if not row:
            return None
        if metadata_update is not None:
            updates["metadata_json"] = json.dumps({**json_object(row["metadata_json"]), **metadata_update}, ensure_ascii=False)
        if "priority" in updates:
            updates["priority"] = normalize_note_priority(updates["priority"])
        if "raw_text" in updates:
            updates["raw_text"] = str(updates["raw_text"])
            updates["normalized_text"] = clean_note_text(str(updates.get("normalized_text") or updates["raw_text"]))
            updates["content_hash"] = note_content_hash(
                str(updates["raw_text"]),
                str(row["source"] or ""),
                str(row["source_message_id"] or ""),
            )
        if updates:
            assignments = ", ".join(f"{key} = ?" for key in updates)
            conn.execute(f"UPDATE notes SET {assignments} WHERE id = ?", [*updates.values(), note_id])
    return get_note(note_id)


def delete_note(note_id: str) -> dict:
    with get_connection() as conn:
        exists = conn.execute("SELECT id FROM notes WHERE id = ?", (note_id,)).fetchone()
        if not exists:
            return {"deleted": False}
        conn.execute("DELETE FROM note_links WHERE note_id = ?", (note_id,))
        conn.execute("DELETE FROM note_ai_outputs WHERE note_id = ?", (note_id,))
        conn.execute("DELETE FROM note_ingest_logs WHERE note_id = ?", (note_id,))
        conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))
    return {"deleted": True, "id": note_id}


def process_note_now(note_id: str) -> dict:
    if not os.environ.get("DEEPSEEK_API_KEY", "").strip():
        raise ValueError("DEEPSEEK_API_KEY is not set in the app server environment")
    if not get_note(note_id):
        return {"error": "not found"}
    script = ROOT / "scripts" / "process_notes.py"
    result = subprocess.run(
        [sys.executable, str(script), "--note-id", note_id, "--limit", "1"],
        cwd=str(ROOT),
        text=True,
        capture_output=True,
        timeout=90,
    )
    if result.returncode != 0:
        raise ValueError((result.stderr or result.stdout or "note processing failed").strip())
    return {"result": json_object(result.stdout.splitlines()[-1] if result.stdout.strip() else "{}"), "note": get_note(note_id)}


def update_node(node_id: str, payload: dict) -> dict | None:
    allowed = {
        "type",
        "label",
        "summary",
        "focus_score",
        "status",
        "confidence",
        "freshness",
        "cycle_status",
        "obsidian_path",
        "x",
        "y",
        "parent_id",
    }
    updates = {key: payload[key] for key in allowed if key in payload}
    if "parent_id" in updates:
        updates["parent_id"] = normalize_synthetic_node_id(updates["parent_id"]) or None
    metadata_update = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else None
    if metadata_update is not None and "note" in metadata_update:
        note_value = metadata_update.get("note")
        metadata_update = {**metadata_update, "note": "" if note_value is None else str(note_value)}
    if not updates and metadata_update is None:
        return get_node(node_id)

    with get_connection() as conn:
        exists = conn.execute("SELECT * FROM graph_nodes WHERE id = ?", (node_id,)).fetchone()
        if not exists:
            return None
        node = row_to_dict(exists)
        profile = ensure_entity_profile(conn, node)
        shareable = profile is not None

        if shareable:
            entity_payload = {}
            if "label" in updates:
                entity_payload["label"] = updates.pop("label")
            if "summary" in updates:
                entity_payload["summary"] = updates.pop("summary")
            if metadata_update is not None:
                entity_metadata = {key: value for key, value in metadata_update.items() if key in SHARED_METADATA_KEYS}
                node_metadata_update = {key: value for key, value in metadata_update.items() if key not in SHARED_METADATA_KEYS}
                if entity_metadata:
                    entity_payload["metadata"] = entity_metadata
                metadata_update = node_metadata_update or None
            update_entity_profile(conn, profile["id"], entity_payload)

        if metadata_update is not None:
            current_metadata = load_metadata(exists["metadata_json"])
            updates["metadata_json"] = json.dumps({**current_metadata, **metadata_update}, ensure_ascii=False)
        parent_update_present = "parent_id" in updates
        old_parent_id = node.get("parent_id")
        new_parent_id = updates.get("parent_id") if parent_update_present else old_parent_id
        if updates:
            assignments = ", ".join(f"{key} = ?" for key in updates)
            conn.execute(
                f"UPDATE graph_nodes SET {assignments} WHERE id = ?",
                [*updates.values(), node_id],
            )
        if parent_update_present and old_parent_id != new_parent_id:
            if old_parent_id:
                old_edge_rows = [
                    row[0]
                    for row in conn.execute(
                        "SELECT id FROM graph_edges WHERE source = ? AND target = ?",
                        (old_parent_id, node_id),
                    )
                ]
                if old_edge_rows:
                    edge_placeholders = ",".join("?" for _ in old_edge_rows)
                    conn.execute(f"DELETE FROM relation_evidence WHERE edge_id IN ({edge_placeholders})", old_edge_rows)
                    conn.execute(f"DELETE FROM graph_edges WHERE id IN ({edge_placeholders})", old_edge_rows)
            if new_parent_id:
                edge_exists = conn.execute(
                    "SELECT id FROM graph_edges WHERE source = ? AND target = ?",
                    (new_parent_id, node_id),
                ).fetchone()
                if not edge_exists:
                    edge_label = {
                        "chain": "主题下属板块",
                        "stage": "产业环节",
                        "company": "观察公司",
                    }.get(str(node.get("type") or ""), "细分环节")
                    relation_type = "maps_to_company" if node.get("type") == "company" else "contains"
                    conn.execute(
                        """
                        INSERT INTO graph_edges (
                            id, source, target, relation_type, label, exposure_level,
                            confidence, review_status, metadata_json
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            f"edge:{new_parent_id}->{node_id}",
                            new_parent_id,
                            node_id,
                            relation_type,
                            edge_label,
                            "",
                            "medium",
                            "confirmed",
                            json.dumps({"moved": True}, ensure_ascii=False),
                        ),
                    )
    return get_node(node_id)


def create_node(payload: dict) -> dict:
    label = str(payload.get("label") or "").strip()
    node_type = str(payload.get("type") or "note").strip()
    if not label:
        raise ValueError("label is required")
    safe = "".join(ch.lower() if ch.isalnum() else "-" for ch in label).strip("-")[:32] or "node"
    node_id = str(payload.get("id") or f"{node_type}:{safe}-{int(time.time())}")
    metadata = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO graph_nodes (
                id, type, label, parent_id, summary, focus_score, status, confidence,
                freshness, cycle_status, obsidian_path, x, y, metadata_json
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                node_id,
                node_type,
                label,
                normalize_synthetic_node_id(payload.get("parent_id")) or None,
                payload.get("summary") or "",
                float(payload.get("focus_score") or 50),
                payload.get("status") or "confirmed",
                payload.get("confidence") or "medium",
                payload.get("freshness") or "unknown",
                payload.get("cycle_status") or "dormant",
                payload.get("obsidian_path") or None,
                float(payload.get("x") or 720),
                float(payload.get("y") or 120),
                json.dumps(metadata, ensure_ascii=False),
            ),
        )
    return get_node(node_id) or {"id": node_id}


def normalize_synthetic_node_id(node_id) -> str:
    value = str(node_id or "").strip()
    suffix = ":direct-companies"
    if value.endswith(suffix):
        base = value[: -len(suffix)]
        if ":" in base:
            prefix, tail = base.rsplit(":", 1)
            if tail in {"upstream", "midstream", "downstream"} or tail.startswith("custom-lane-"):
                return prefix
        return base
    return value


def create_edge(payload: dict) -> dict:
    raw_source = str(payload.get("source") or "").strip()
    raw_target = str(payload.get("target") or "").strip()
    source = normalize_synthetic_node_id(raw_source)
    target = normalize_synthetic_node_id(raw_target)
    if not source or not target:
        raise ValueError("source and target are required")
    relation_type = str(payload.get("relation_type") or "mentions").strip()
    edge_id = str(payload.get("id") or f"edge:{source}->{target}:{relation_type}:{int(time.time())}")
    if raw_source and raw_source != source:
        edge_id = edge_id.replace(raw_source, source)
    if raw_target and raw_target != target:
        edge_id = edge_id.replace(raw_target, target)
    metadata = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}
    with get_connection() as conn:
        missing = [
            node_id
            for node_id in (source, target)
            if not conn.execute("SELECT id FROM graph_nodes WHERE id = ?", (node_id,)).fetchone()
        ]
        if missing:
            raise ValueError(f"unknown node: {', '.join(missing)}")
        conn.execute(
            """
            INSERT INTO graph_edges (
                id, source, target, relation_type, label, exposure_level,
                confidence, review_status, metadata_json
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                edge_id,
                source,
                target,
                relation_type,
                payload.get("label") or "",
                payload.get("exposure_level") or "",
                payload.get("confidence") or "medium",
                payload.get("review_status") or "confirmed",
                json.dumps(metadata, ensure_ascii=False),
            ),
        )
        row = conn.execute("SELECT * FROM graph_edges WHERE id = ?", (edge_id,)).fetchone()
    return row_to_dict(row)


def update_edge(edge_id: str, payload: dict) -> dict | None:
    allowed = {
        "source",
        "target",
        "relation_type",
        "label",
        "exposure_level",
        "confidence",
        "review_status",
    }
    updates = {key: payload[key] for key in allowed if key in payload}
    if not updates:
        with get_connection() as conn:
            row = conn.execute("SELECT * FROM graph_edges WHERE id = ?", (edge_id,)).fetchone()
            return row_to_dict(row) if row else None

    with get_connection() as conn:
        exists = conn.execute("SELECT id FROM graph_edges WHERE id = ?", (edge_id,)).fetchone()
        if not exists:
            return None
        for node_key in ("source", "target"):
            if node_key in updates:
                node_exists = conn.execute("SELECT id FROM graph_nodes WHERE id = ?", (updates[node_key],)).fetchone()
                if not node_exists:
                    raise ValueError(f"unknown node: {updates[node_key]}")
        assignments = ", ".join(f"{key} = ?" for key in updates)
        conn.execute(
            f"UPDATE graph_edges SET {assignments} WHERE id = ?",
            [*updates.values(), edge_id],
        )
        row = conn.execute("SELECT * FROM graph_edges WHERE id = ?", (edge_id,)).fetchone()
    return row_to_dict(row) if row else None


def delete_node(node_id: str) -> dict:
    with get_connection() as conn:
        exists = conn.execute("SELECT id FROM graph_nodes WHERE id = ?", (node_id,)).fetchone()
        if not exists:
            return {"deleted": False}
        to_delete = [node_id]
        index = 0
        while index < len(to_delete):
            current_id = to_delete[index]
            children = [
                row["id"]
                for row in conn.execute("SELECT id FROM graph_nodes WHERE parent_id = ?", (current_id,))
                if row["id"] not in to_delete
            ]
            to_delete.extend(children)
            index += 1
        placeholders = ",".join("?" for _ in to_delete)
        edge_rows = [
            row["id"]
            for row in conn.execute(
                f"SELECT id FROM graph_edges WHERE source IN ({placeholders}) OR target IN ({placeholders})",
                [*to_delete, *to_delete],
            )
        ]
        if edge_rows:
            edge_placeholders = ",".join("?" for _ in edge_rows)
            conn.execute(f"DELETE FROM relation_evidence WHERE edge_id IN ({edge_placeholders})", edge_rows)
            conn.execute(f"DELETE FROM graph_edges WHERE id IN ({edge_placeholders})", edge_rows)
        conn.execute(f"DELETE FROM node_evidence WHERE node_id IN ({placeholders})", to_delete)
        conn.execute(f"DELETE FROM agent_tasks WHERE node_id IN ({placeholders})", to_delete)
        conn.execute(f"DELETE FROM graph_nodes WHERE id IN ({placeholders})", to_delete)
    return {"deleted": True, "id": node_id, "count": len(to_delete)}


def delete_edge(edge_id: str) -> dict:
    with get_connection() as conn:
        exists = conn.execute("SELECT id FROM graph_edges WHERE id = ?", (edge_id,)).fetchone()
        if not exists:
            return {"deleted": False}
        conn.execute("DELETE FROM graph_edges WHERE id = ?", (edge_id,))
    return {"deleted": True, "id": edge_id}


def get_investment_news_radar(refresh: bool = False) -> dict:
    from backend.app import investment_news

    data = investment_news.fetch_radar() if refresh else investment_news.get_radar(force=False)
    return {"data": data}


def sync_investment_news(send_wechat: bool = False, dry_run_wechat: bool = False) -> dict:
    command = [
        sys.executable,
        str(ROOT / "scripts" / "sync_investment_news.py"),
        "--once",
    ]
    if not send_wechat:
        command.append("--no-wechat")
    if dry_run_wechat:
        command.append("--dry-run-wechat")
    env = {**os.environ, "AI_RESEARCH_URL": f"http://{HOST}:{PORT}"}
    result = subprocess.run(
        command,
        cwd=str(ROOT),
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        timeout=240,
        env=env,
    )
    if result.returncode != 0:
        raise RuntimeError((result.stderr or result.stdout or "Investment News sync failed").strip()[:1200])
    parsed = {}
    for line in reversed(result.stdout.splitlines()):
        match = re.search(r"(\{.*\})", line)
        if not match:
            continue
        try:
            parsed = json.loads(match.group(1))
            break
        except json.JSONDecodeError:
            continue
    return {"ok": True, "result": parsed, "stdout": result.stdout[-1200:]}


def investment_news_push_status() -> dict:
    state_path = ROOT / "data" / "investment_news_cache" / "auto_sync_state.json"
    command = [
        sys.executable,
        str(ROOT / "scripts" / "sync_investment_news.py"),
        "--status",
    ]
    result = subprocess.run(
        command,
        cwd=str(ROOT),
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        timeout=30,
    )
    if result.returncode != 0:
        return {"ok": False, "error": (result.stderr or result.stdout or "push status failed").strip()[:1200]}
    try:
        return {"ok": True, "status": json.loads(result.stdout.splitlines()[-1])}
    except (IndexError, json.JSONDecodeError):
        return {"ok": False, "error": "push status parse failed", "state_file": str(state_path)}


def resend_investment_news_push(force: bool = True, dry_run_wechat: bool = False, resend_sent: bool = False) -> dict:
    command = [
        sys.executable,
        str(ROOT / "scripts" / "sync_investment_news.py"),
        "--send-pending-only",
    ]
    if force:
        command.append("--force-send")
    if resend_sent:
        command.append("--resend-sent")
    if dry_run_wechat:
        command.append("--dry-run-wechat")
    result = subprocess.run(
        command,
        cwd=str(ROOT),
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        timeout=120,
    )
    if result.returncode != 0:
        raise RuntimeError((result.stderr or result.stdout or "Investment News resend failed").strip()[:1200])
    try:
        parsed = json.loads(result.stdout.splitlines()[-1])
    except (IndexError, json.JSONDecodeError):
        parsed = {"stdout": result.stdout[-1200:]}
    return {"ok": True, "result": parsed}


def deepseek_api_url() -> str:
    api_url = os.environ.get("DEEPSEEK_API_URL", "").strip()
    if api_url:
        return api_url
    base_url = os.environ.get("DEEPSEEK_BASE_URL", "https://api.deepseek.com").strip().rstrip("/")
    if not base_url.endswith(("/v1", "/v3", "/api/v3")):
        base_url = f"{base_url}/v1"
    return f"{base_url}/chat/completions"


def clean_html_text(html: str) -> str:
    text = re.sub(r"(?is)<(script|style|noscript|svg|canvas|form|header|footer|nav|aside)[^>]*>.*?</\1>", " ", html)
    blocks = re.findall(r"(?is)<(?:article|main|section|p|h1|h2|h3|li|div)[^>]*>(.*?)</(?:article|main|section|p|h1|h2|h3|li|div)>", text)
    candidates = blocks if blocks else [text]
    cleaned: list[str] = []
    for block in candidates:
        item = re.sub(r"(?is)<[^>]+>", " ", block)
        item = unescape(item)
        item = re.sub(r"\s+", " ", item).strip()
        if len(item) >= 24 and not re.search(r"^(登录|注册|广告|相关阅读|分享到|免责声明|版权|上一篇|下一篇)", item):
            cleaned.append(item)
    joined = "\n".join(dict.fromkeys(cleaned))
    return joined.strip()


def fetch_article_text(url: str) -> dict:
    if not url or not re.match(r"^https?://", url, flags=re.I):
        return {"ok": False, "status": "missing_url", "text": "", "error": "missing url"}
    req = Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
    )
    try:
        with urlopen(req, timeout=18) as resp:
            content_type = resp.headers.get("Content-Type", "")
            raw = resp.read(2_000_000)
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "status": "fetch_failed", "text": "", "error": str(exc)[:240]}
    encoding = "utf-8"
    match = re.search(r"charset=([\w.-]+)", content_type, flags=re.I)
    if match:
        encoding = match.group(1)
    html = raw.decode(encoding, errors="replace")
    text = clean_html_text(html)
    if len(text) < 120:
        return {"ok": False, "status": "too_short", "text": text, "error": "article text too short"}
    return {"ok": True, "status": "article", "text": text[:24000], "error": ""}


def investment_news_item_cache_id(url: str, day: str, item_time: str, text: str) -> str:
    basis = "\n".join([url.strip(), day.strip(), item_time.strip(), clean_note_text(text)])
    return f"inv-news-item:{hashlib.sha256(basis.encode('utf-8')).hexdigest()[:24]}"


def investment_news_item_cache_payload(row: sqlite3.Row) -> dict:
    request = json_object(row["request_json"])
    analysis = json_object(row["analysis_json"])
    return {
        "ok": True,
        "cached": True,
        "item": {
            "title": request.get("title", ""),
            "day": request.get("day", ""),
            "time": request.get("time", ""),
            "text": row["item_text"],
            "source": request.get("source", ""),
            "url": row["source_url"],
            "source_title": row["source_title"],
            "source_summary": row["source_summary"],
            "article_text": row["article_text"],
            "article_status": row["article_status"],
            "article_error": row["article_error"],
        },
        "analysis": analysis,
    }


def analyze_investment_news_item(payload: dict) -> dict:
    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not api_key:
        raise ValueError("DEEPSEEK_API_KEY is not set")
    title = str(payload.get("title") or "Investment News").strip()[:80]
    day = str(payload.get("day") or "").strip()[:20]
    item_time = str(payload.get("time") or "").strip()[:20]
    text = str(payload.get("text") or "").strip()
    source = str(payload.get("source") or "").strip()[:80]
    url = str(payload.get("url") or "").strip()[:300]
    source_title = str(payload.get("source_title") or "").strip()[:300]
    source_summary = str(payload.get("source_summary") or "").strip()[:1200]
    if not text:
        raise ValueError("text is required")
    cache_id = investment_news_item_cache_id(url, day, item_time, text)
    with get_connection() as conn:
        cached = conn.execute(
            "SELECT * FROM investment_news_item_analysis WHERE id = ?",
            (cache_id,),
        ).fetchone()
        if cached:
            return investment_news_item_cache_payload(cached)
    article = fetch_article_text(url)
    analysis_basis = article["text"] if article["ok"] else source_summary
    basis_status = article["status"] if article["ok"] else f"fallback:{article['status']}"
    if not analysis_basis:
        analysis_basis = text
        basis_status = "fallback:item_text"
    prompt = (
        "只分析下面这一条资讯，不要引入同板块其他资讯。"
        "必须以「原文正文」为主要依据；若原文正文为空，才使用兜底文本。"
        "请输出严格 JSON，字段为 summary, analysis, implications, watch_points。"
        "summary 是一句客观摘要，analysis 是 2-4 句背景和含义，"
        "implications 和 watch_points 都是字符串数组，每项不超过 28 字。"
        "不要输出 Markdown，不要给投资建议。\n\n"
        f"板块：{title}\n日期：{day}\n时间：{item_time}\n页面短句：{text}"
        f"\nRSS来源：{source}\nRSS标题：{source_title}\n链接：{url}"
        f"\n分析依据状态：{basis_status}\n原文正文：\n{analysis_basis[:12000]}"
    )
    request_body = {
        "model": os.environ.get("DEEPSEEK_MODEL", "deepseek-chat").strip() or "deepseek-chat",
        "messages": [
            {"role": "system", "content": "你是投研资讯分析助手，只基于用户给出的单条资讯做客观提炼。"},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
    }
    req = Request(
        deepseek_api_url(),
        data=json.dumps(request_body, ensure_ascii=False).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(req, timeout=60) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            status = int(resp.status)
    except HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        status = int(exc.code)
    if status != 200:
        raise RuntimeError(f"DeepSeek HTTP {status}: {raw[:300]}")
    data = json.loads(raw)
    content = (data.get("choices") or [{}])[0].get("message", {}).get("content") or "{}"
    try:
        analysis = json.loads(content)
    except json.JSONDecodeError:
        analysis = {"summary": content.strip(), "analysis": "", "implications": [], "watch_points": []}
    analysis_payload = {
        "summary": str(analysis.get("summary") or "").strip(),
        "analysis": str(analysis.get("analysis") or "").strip(),
        "implications": [str(item).strip() for item in analysis.get("implications", []) if str(item).strip()],
        "watch_points": [str(item).strip() for item in analysis.get("watch_points", []) if str(item).strip()],
    }
    request_payload = {
        "title": title,
        "day": day,
        "time": item_time,
        "source": source,
    }
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO investment_news_item_analysis (
              id, source_url, item_text, source_title, source_summary,
              article_text, article_status, article_error, analysis_json, request_json, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(id) DO UPDATE SET
              source_url = excluded.source_url,
              item_text = excluded.item_text,
              source_title = excluded.source_title,
              source_summary = excluded.source_summary,
              article_text = excluded.article_text,
              article_status = excluded.article_status,
              article_error = excluded.article_error,
              analysis_json = excluded.analysis_json,
              request_json = excluded.request_json,
              updated_at = CURRENT_TIMESTAMP
            """,
            (
                cache_id,
                url,
                text,
                source_title,
                source_summary,
                article["text"],
                basis_status,
                article["error"],
                json.dumps(analysis_payload, ensure_ascii=False),
                json.dumps(request_payload, ensure_ascii=False),
            ),
        )
    return {
        "ok": True,
        "cached": False,
        "item": {
            "title": title,
            "day": day,
            "time": item_time,
            "text": text,
            "source": source,
            "url": url,
            "source_title": source_title,
            "source_summary": source_summary,
            "article_text": article["text"],
            "article_status": basis_status,
            "article_error": article["error"],
        },
        "analysis": analysis_payload,
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(FRONTEND_ROOT), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, payload: object, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        request_path = unquote(self.path.split("?", 1)[0]).rstrip("/") or "/"
        parsed = urlparse(self.path)
        params = parse_qs(parsed.query)
        if request_path == "/api/dashboard":
            self.send_json(get_dashboard())
            return
        if request_path == "/api/graph":
            self.send_json(get_graph())
            return
        if request_path == "/api/notes":
            self.send_json(list_notes(params))
            return
        if request_path == "/api/investment-news/radar":
            refresh = (params.get("refresh", [""])[0] or "").lower() in {"1", "true", "yes"}
            self.send_json(get_investment_news_radar(refresh=refresh))
            return
        if request_path == "/api/investment-news/push-status":
            self.send_json(investment_news_push_status())
            return
        if request_path.startswith("/api/notes/"):
            note_id = request_path.removeprefix("/api/notes/")
            note = get_note(note_id)
            self.send_json(note if note else {"error": "not found"}, 200 if note else 404)
            return
        if request_path == "/api/stocks/search":
            query = params.get("q", [""])[0]
            try:
                limit = int(params.get("limit", ["20"])[0])
            except ValueError:
                limit = 20
            self.send_json({"stocks": search_stocks(query, limit)})
            return
        if request_path.startswith("/api/nodes/"):
            node_id = request_path.removeprefix("/api/nodes/")
            node = get_node(node_id)
            self.send_json(node if node else {"error": "not found"}, 200 if node else 404)
            return
        if request_path in ("/", "/index.html"):
            self.path = "/index.html"
        super().do_GET()

    def do_PATCH(self) -> None:
        try:
            if self.path.startswith("/api/notes/"):
                note_id = unquote(self.path.removeprefix("/api/notes/"))
                note = update_note(note_id, read_json_body(self))
                self.send_json(note if note else {"error": "not found"}, 200 if note else 404)
                return
            if self.path.startswith("/api/nodes/"):
                node_id = unquote(self.path.removeprefix("/api/nodes/"))
                node = update_node(node_id, read_json_body(self))
                self.send_json(node if node else {"error": "not found"}, 200 if node else 404)
                return
            if self.path.startswith("/api/edges/"):
                edge_id = unquote(self.path.removeprefix("/api/edges/"))
                edge = update_edge(edge_id, read_json_body(self))
                self.send_json(edge if edge else {"error": "not found"}, 200 if edge else 404)
                return
            self.send_json({"error": "not found"}, 404)
        except (json.JSONDecodeError, ValueError) as exc:
            self.send_json({"error": str(exc)}, 400)

    def do_POST(self) -> None:
        try:
            request_path = unquote(self.path.split("?", 1)[0]).rstrip("/") or "/"
            if request_path.startswith("/api/notes/") and request_path.endswith("/process"):
                note_id = request_path.removeprefix("/api/notes/").removesuffix("/process").rstrip("/")
                result = process_note_now(note_id)
                self.send_json(result if result.get("note") else {"error": "not found"}, 200 if result.get("note") else 404)
                return
            if self.path in ("/api/notes", "/api/notes/inbox"):
                self.send_json(create_note(read_json_body(self)), 201)
                return
            if request_path == "/api/investment-news/sync":
                payload = read_json_body(self)
                self.send_json(sync_investment_news(
                    send_wechat=bool(payload.get("send_wechat")),
                    dry_run_wechat=bool(payload.get("dry_run_wechat")),
                ))
                return
            if request_path == "/api/investment-news/resend":
                payload = read_json_body(self)
                self.send_json(resend_investment_news_push(
                    force=payload.get("force", True) is not False,
                    dry_run_wechat=bool(payload.get("dry_run_wechat")),
                    resend_sent=bool(payload.get("resend_sent")),
                ))
                return
            if request_path == "/api/investment-news/analyze-item":
                self.send_json(analyze_investment_news_item(read_json_body(self)))
                return
            if self.path == "/api/nodes":
                self.send_json(create_node(read_json_body(self)), 201)
                return
            if self.path == "/api/edges":
                self.send_json(create_edge(read_json_body(self)), 201)
                return
            self.send_json({"error": "not found"}, 404)
        except sqlite3.IntegrityError as exc:
            self.send_json({"error": str(exc)}, 409)
        except (json.JSONDecodeError, ValueError) as exc:
            self.send_json({"error": str(exc)}, 400)

    def do_DELETE(self) -> None:
        if self.path.startswith("/api/notes/"):
            note_id = unquote(self.path.removeprefix("/api/notes/"))
            result = delete_note(note_id)
            self.send_json(result, 200 if result["deleted"] else 404)
            return
        if self.path.startswith("/api/nodes/"):
            node_id = unquote(self.path.removeprefix("/api/nodes/"))
            result = delete_node(node_id)
            self.send_json(result, 200 if result["deleted"] else 404)
            return
        if self.path.startswith("/api/edges/"):
            edge_id = unquote(self.path.removeprefix("/api/edges/"))
            result = delete_edge(edge_id)
            self.send_json(result, 200 if result["deleted"] else 404)
            return
        self.send_json({"error": "not found"}, 404)


def main() -> int:
    if not DB_PATH.exists():
        raise SystemExit("database does not exist; run scripts/init_db.py and scripts/seed_db.py first")
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"serving http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("stopping")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
