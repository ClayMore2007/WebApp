from __future__ import annotations

import json
from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"


NODES = [
    {
        "id": "segment:ccl-resin",
        "type": "segment",
        "label": "树脂",
        "parent_id": "stage:high-speed-ccl",
        "summary": "覆铜板上游核心材料之一，关注高频高速树脂体系、认证进度和供应稳定性。",
        "focus_score": 82,
        "cycle_status": "active",
        "metadata": {"lane": "upstream"},
    },
    {
        "id": "company:shengquan-group",
        "type": "company",
        "label": "圣泉集团",
        "parent_id": "segment:ccl-resin",
        "summary": "树脂材料相关公司，作为覆铜板上游材料链条观察标的。",
        "focus_score": 78,
        "cycle_status": "emerging",
        "metadata": {"ticker": "SH605589", "watch_status": "candidate"},
    },
]

EDGES = [
    ("edge:high-speed-ccl-resin", "stage:high-speed-ccl", "segment:ccl-resin", "contains", "上游材料", "", "high"),
    ("edge:ccl-resin-shengquan", "segment:ccl-resin", "company:shengquan-group", "maps_to_company", "公司映射", "secondary", "medium"),
]


def upsert_node(conn: sqlite3.Connection, item: dict) -> None:
    conn.execute(
        """
        INSERT INTO graph_nodes (
            id, type, label, parent_id, summary, focus_score, status, confidence,
            freshness, cycle_status, obsidian_path, x, y, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            type=excluded.type,
            label=excluded.label,
            parent_id=excluded.parent_id,
            summary=excluded.summary,
            focus_score=excluded.focus_score,
            cycle_status=excluded.cycle_status,
            metadata_json=excluded.metadata_json
        """,
        (
            item["id"],
            item["type"],
            item["label"],
            item.get("parent_id"),
            item.get("summary", ""),
            item.get("focus_score", 50),
            item.get("status", "confirmed"),
            item.get("confidence", "medium"),
            item.get("freshness", "unknown"),
            item.get("cycle_status", "dormant"),
            item.get("obsidian_path"),
            item.get("x", 0),
            item.get("y", 0),
            json.dumps(item.get("metadata") or {}, ensure_ascii=False),
        ),
    )


def upsert_edge(conn: sqlite3.Connection, item: tuple[str, str, str, str, str, str, str]) -> None:
    conn.execute(
        """
        INSERT INTO graph_edges (
            id, source, target, relation_type, label, exposure_level, confidence
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            source=excluded.source,
            target=excluded.target,
            relation_type=excluded.relation_type,
            label=excluded.label,
            exposure_level=excluded.exposure_level,
            confidence=excluded.confidence
        """,
        item,
    )


def main() -> int:
    if not DB_PATH.exists():
        raise SystemExit("database does not exist; run scripts/init_db.py first")
    with sqlite3.connect(DB_PATH) as conn:
        for item in NODES:
            upsert_node(conn, item)
        for item in EDGES:
            upsert_edge(conn, item)
    print(f"seeded {len(NODES)} segment/company nodes and {len(EDGES)} edges")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
