from __future__ import annotations

import json
from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"
SOURCES_PATH = ROOT / "config" / "sources.json"


def expect(name: str, passed: bool, detail: str) -> bool:
    mark = "PASS" if passed else "FAIL"
    print(f"{mark} {name}: {detail}")
    return passed


def main() -> int:
    if not DB_PATH.exists():
        print("FAIL database: data/app.db does not exist")
        return 1

    ok = True
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        chain_count = conn.execute("SELECT COUNT(*) FROM graph_nodes WHERE type = 'chain'").fetchone()[0]
        company_count = conn.execute("SELECT COUNT(*) FROM graph_nodes WHERE type = 'company'").fetchone()[0]
        node_count = conn.execute("SELECT COUNT(*) FROM graph_nodes").fetchone()[0]
        edge_count = conn.execute("SELECT COUNT(*) FROM graph_edges").fetchone()[0]
        item_count = conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]
        evidence_source_count = conn.execute("SELECT COUNT(*) FROM evidence_sources").fetchone()[0]
        relation_evidence_count = conn.execute("SELECT COUNT(*) FROM relation_evidence").fetchone()[0]
        node_evidence_count = conn.execute("SELECT COUNT(*) FROM node_evidence").fetchone()[0]
        orphan_edges = conn.execute(
            """
            SELECT COUNT(*)
            FROM graph_edges e
            LEFT JOIN graph_nodes s ON s.id = e.source
            LEFT JOIN graph_nodes t ON t.id = e.target
            WHERE s.id IS NULL OR t.id IS NULL
            """
        ).fetchone()[0]
        foreign_key_violations = conn.execute("PRAGMA foreign_key_check").fetchall()

    sources = json.loads(SOURCES_PATH.read_text(encoding="utf-8")).get("sources", [])
    enabled_sources = [source for source in sources if source.get("enabled", True)]

    ok &= expect("chains", chain_count >= 3, f"{chain_count} chains")
    ok &= expect("companies", company_count >= 20, f"{company_count} companies")
    ok &= expect("graph_size", node_count >= 30 and edge_count >= 30, f"{node_count} nodes / {edge_count} edges")
    ok &= expect("edge_integrity", orphan_edges == 0, f"{orphan_edges} orphan edges")
    ok &= expect(
        "foreign_key_integrity",
        len(foreign_key_violations) == 0,
        f"{len(foreign_key_violations)} foreign key violations",
    )
    ok &= expect("rss_sources", len(enabled_sources) >= 3, f"{len(enabled_sources)} enabled RSS sources")
    ok &= expect("items_table", item_count >= 0, f"{item_count} items")
    ok &= expect("evidence_sources", evidence_source_count >= 1, f"{evidence_source_count} sources")
    ok &= expect(
        "evidence_rows",
        relation_evidence_count + node_evidence_count >= 1,
        f"{relation_evidence_count} relation / {node_evidence_count} node rows",
    )

    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
