from __future__ import annotations

import json
from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
WIKI_ROOT = ROOT.parents[1]
DB_PATH = ROOT / "data" / "app.db"
CANVAS_PATH = WIKI_ROOT / "Obsidian" / "AI产业链研究库" / "01_产业链地图" / "AI产业链总图.canvas"


def pass_line(name: str, detail: str) -> None:
    print(f"PASS {name}: {detail}")


def fail_line(name: str, detail: str) -> None:
    print(f"FAIL {name}: {detail}")


def metadata(row: sqlite3.Row) -> dict:
    try:
        return json.loads(row["metadata_json"] or "{}")
    except json.JSONDecodeError:
        return {}


def main() -> int:
    failed = False
    if not CANVAS_PATH.exists():
        fail_line("canvas_file", f"missing {CANVAS_PATH}")
        return 1
    pass_line("canvas_file", str(CANVAS_PATH))

    with CANVAS_PATH.open("r", encoding="utf-8") as file:
        canvas = json.load(file)
    canvas_nodes = len(canvas.get("nodes") or [])
    canvas_edges = len(canvas.get("edges") or [])
    if canvas_nodes <= 0:
        fail_line("canvas_nodes", "no nodes")
        failed = True
    else:
        pass_line("canvas_nodes", f"{canvas_nodes} nodes in canvas")
    if canvas_edges <= 0:
        fail_line("canvas_edges", "no edges")
        failed = True
    else:
        pass_line("canvas_edges", f"{canvas_edges} edges in canvas")

    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        imported_nodes = [
            row
            for row in conn.execute("SELECT id, metadata_json FROM graph_nodes")
            if metadata(row).get("canvas_path") == str(CANVAS_PATH)
        ]
        imported_edges = [
            row
            for row in conn.execute("SELECT id, metadata_json FROM graph_edges")
            if metadata(row).get("canvas_path") == str(CANVAS_PATH)
        ]
        agent_rows = [
            row
            for row in conn.execute("SELECT metadata_json FROM graph_nodes")
            if metadata(row).get("canvas_path") == str(CANVAS_PATH) and metadata(row).get("agent_lane")
        ]
        orphan_edges = [
            row["id"]
            for row in conn.execute(
                """
                SELECT graph_edges.id
                FROM graph_edges
                LEFT JOIN graph_nodes s ON s.id = graph_edges.source
                LEFT JOIN graph_nodes t ON t.id = graph_edges.target
                WHERE s.id IS NULL OR t.id IS NULL
                """
            )
        ]

    if len(imported_nodes) != canvas_nodes:
        fail_line("imported_nodes", f"{len(imported_nodes)} imported, expected {canvas_nodes}")
        failed = True
    else:
        pass_line("imported_nodes", f"{len(imported_nodes)} imported")
    if len(imported_edges) != canvas_edges:
        fail_line("imported_edges", f"{len(imported_edges)} imported, expected {canvas_edges}")
        failed = True
    else:
        pass_line("imported_edges", f"{len(imported_edges)} imported")
    if not agent_rows:
        fail_line("agent_lanes", "no imported nodes have metadata.agent_lane")
        failed = True
    else:
        pass_line("agent_lanes", f"{len(agent_rows)} imported nodes have agent lanes")
    if orphan_edges:
        fail_line("edge_integrity", f"{len(orphan_edges)} orphan edges")
        failed = True
    else:
        pass_line("edge_integrity", "0 orphan edges")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
