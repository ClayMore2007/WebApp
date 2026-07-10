from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
WIKI_ROOT = ROOT.parents[1]
DB_PATH = ROOT / "data" / "app.db"
DEFAULT_CANVAS = WIKI_ROOT / "Obsidian" / "AI产业链研究库" / "01_产业链地图" / "AI产业链总图.canvas"

NODE_TYPES = {"market_theme", "chain", "stage", "company", "concept", "sector", "note"}
EDGE_TYPES = {
    "contains",
    "upstream_of",
    "maps_to_company",
    "belongs_to_concept",
    "belongs_to_sector",
    "mentions",
    "drives",
    "supports",
    "contradicts",
}

EDGE_LABEL_MAP = {
    "包含": "contains",
    "环节": "contains",
    "上游": "upstream_of",
    "下游": "upstream_of",
    "驱动": "drives",
    "带动": "drives",
    "公司": "maps_to_company",
    "映射": "maps_to_company",
    "概念": "belongs_to_concept",
    "板块": "belongs_to_sector",
    "支持": "supports",
    "反证": "contradicts",
    "矛盾": "contradicts",
}


def stable_slug(value: str) -> str:
    slug = re.sub(r"[^0-9A-Za-z\u4e00-\u9fff]+", "-", value.strip()).strip("-")
    return slug[:60] or "node"


def parse_text_node(text: str) -> dict:
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    if not lines:
        return {"label": "未命名节点"}

    result = {"label": lines[0].lstrip("#").strip() or "未命名节点"}
    summary_lines: list[str] = []

    for line in lines[1:]:
        if ":" in line or "：" in line:
            key, value = re.split(r"[:：]", line, maxsplit=1)
            key = key.strip().lower()
            value = value.strip()
            if key in {"type", "类型"}:
                result["type"] = value
            elif key in {"summary", "摘要"}:
                result["summary"] = value
            elif key in {"focus", "focus_score", "重点"}:
                result["focus_score"] = value
            elif key in {"status", "状态"}:
                result["status"] = value
            elif key in {"cycle", "cycle_status", "周期"}:
                result["cycle_status"] = value
            elif key in {"confidence", "置信度"}:
                result["confidence"] = value
            elif key in {"freshness", "新鲜度"}:
                result["freshness"] = value
            elif key in {"agent", "agent_lane", "负责"}:
                result["agent_lane"] = value
            else:
                summary_lines.append(line)
        else:
            summary_lines.append(line)

    if "summary" not in result and summary_lines:
        result["summary"] = "\n".join(summary_lines)
    return result


def infer_node_type(parsed: dict, canvas_node: dict) -> str:
    explicit = str(parsed.get("type") or "").strip()
    if explicit in NODE_TYPES:
        return explicit
    color = str(canvas_node.get("color") or "")
    return {
        "1": "market_theme",
        "2": "chain",
        "3": "stage",
        "4": "company",
        "5": "concept",
        "6": "sector",
    }.get(color, "note")


def infer_edge_type(label: str) -> str:
    normalized = (label or "").strip()
    if normalized in EDGE_TYPES:
        return normalized
    for keyword, relation_type in EDGE_LABEL_MAP.items():
        if keyword in normalized:
            return relation_type
    return "mentions"


def load_canvas(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as file:
        data = json.load(file)
    if not isinstance(data.get("nodes"), list) or not isinstance(data.get("edges"), list):
        raise ValueError(f"not an Obsidian canvas file: {path}")
    return data


def canvas_to_graph(canvas: dict, canvas_path: Path) -> tuple[list[dict], list[dict]]:
    canvas_key = stable_slug(canvas_path.stem)
    nodes: list[dict] = []
    id_map: dict[str, str] = {}

    for raw in canvas["nodes"]:
        raw_id = str(raw.get("id") or "").strip()
        if not raw_id:
            continue
        if raw.get("type") == "file":
            file_name = str(raw.get("file") or "").strip()
            label = Path(file_name).stem or raw_id
            parsed = {"label": label, "summary": f"Obsidian 文件节点：{file_name}"}
            obsidian_path = file_name
        else:
            parsed = parse_text_node(str(raw.get("text") or ""))
            obsidian_path = None

        node_type = infer_node_type(parsed, raw)
        node_id = f"canvas:{canvas_key}:{raw_id}"
        id_map[raw_id] = node_id
        metadata = {
            "source": "obsidian_canvas",
            "canvas_path": str(canvas_path),
            "canvas_node_id": raw_id,
            "canvas_node_type": raw.get("type", "text"),
            "canvas_color": raw.get("color"),
        }
        if parsed.get("agent_lane"):
            metadata["agent_lane"] = parsed["agent_lane"]

        nodes.append(
            {
                "id": node_id,
                "type": node_type,
                "label": parsed["label"],
                "parent_id": None,
                "summary": parsed.get("summary", ""),
                "focus_score": float(parsed.get("focus_score") or 50),
                "status": parsed.get("status", "confirmed"),
                "confidence": parsed.get("confidence", "medium"),
                "freshness": parsed.get("freshness", "unknown"),
                "cycle_status": parsed.get("cycle_status", "dormant"),
                "obsidian_path": obsidian_path or str(canvas_path),
                "x": float(raw.get("x") or 0),
                "y": float(raw.get("y") or 0),
                "metadata": metadata,
            }
        )

    edges: list[dict] = []
    parent_by_child: dict[str, str] = {}
    for raw in canvas["edges"]:
        source = id_map.get(str(raw.get("fromNode") or ""))
        target = id_map.get(str(raw.get("toNode") or ""))
        if not source or not target:
            continue
        label = str(raw.get("label") or "").strip()
        relation_type = infer_edge_type(label)
        edge_id = f"canvas:{canvas_key}:edge:{raw.get('id') or stable_slug(source + '-' + target + '-' + label)}"
        edges.append(
            {
                "id": edge_id,
                "source": source,
                "target": target,
                "relation_type": relation_type,
                "label": label or relation_type,
                "exposure_level": "",
                "confidence": "medium",
                "review_status": "confirmed",
                "metadata": {
                    "source": "obsidian_canvas",
                    "canvas_path": str(canvas_path),
                    "canvas_edge_id": raw.get("id"),
                    "from_side": raw.get("fromSide"),
                    "to_side": raw.get("toSide"),
                },
            }
        )
        if relation_type == "contains":
            parent_by_child[target] = source

    for node in nodes:
        node["parent_id"] = parent_by_child.get(node["id"])

    return nodes, edges


def row_metadata(row: sqlite3.Row) -> dict:
    try:
        return json.loads(row["metadata_json"] or "{}")
    except json.JSONDecodeError:
        return {}


def delete_existing_canvas_rows(conn: sqlite3.Connection, canvas_path: Path) -> tuple[int, int]:
    target = str(canvas_path)
    edge_rows = conn.execute("SELECT id, metadata_json FROM graph_edges").fetchall()
    edge_ids = [row["id"] for row in edge_rows if row_metadata(row).get("canvas_path") == target]
    if edge_ids:
        conn.executemany("DELETE FROM graph_edges WHERE id = ?", [(edge_id,) for edge_id in edge_ids])

    node_rows = conn.execute("SELECT id, metadata_json FROM graph_nodes").fetchall()
    node_ids = [row["id"] for row in node_rows if row_metadata(row).get("canvas_path") == target]
    if node_ids:
        conn.executemany("DELETE FROM graph_edges WHERE source = ? OR target = ?", [(node_id, node_id) for node_id in node_ids])
        conn.executemany("DELETE FROM graph_nodes WHERE id = ?", [(node_id,) for node_id in node_ids])
    return len(node_ids), len(edge_ids)


def upsert_node(conn: sqlite3.Connection, node: dict) -> None:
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
            status=excluded.status,
            confidence=excluded.confidence,
            freshness=excluded.freshness,
            cycle_status=excluded.cycle_status,
            obsidian_path=excluded.obsidian_path,
            x=excluded.x,
            y=excluded.y,
            metadata_json=excluded.metadata_json
        """,
        (
            node["id"],
            node["type"],
            node["label"],
            node.get("parent_id"),
            node.get("summary", ""),
            node.get("focus_score", 50),
            node.get("status", "confirmed"),
            node.get("confidence", "medium"),
            node.get("freshness", "unknown"),
            node.get("cycle_status", "dormant"),
            node.get("obsidian_path"),
            node.get("x", 0),
            node.get("y", 0),
            json.dumps(node.get("metadata") or {}, ensure_ascii=False),
        ),
    )


def upsert_edge(conn: sqlite3.Connection, edge: dict) -> None:
    conn.execute(
        """
        INSERT INTO graph_edges (
            id, source, target, relation_type, label, exposure_level,
            confidence, review_status, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            source=excluded.source,
            target=excluded.target,
            relation_type=excluded.relation_type,
            label=excluded.label,
            exposure_level=excluded.exposure_level,
            confidence=excluded.confidence,
            review_status=excluded.review_status,
            metadata_json=excluded.metadata_json
        """,
        (
            edge["id"],
            edge["source"],
            edge["target"],
            edge["relation_type"],
            edge.get("label", ""),
            edge.get("exposure_level", ""),
            edge.get("confidence", "medium"),
            edge.get("review_status", "confirmed"),
            json.dumps(edge.get("metadata") or {}, ensure_ascii=False),
        ),
    )


def import_canvas(path: Path, *, replace: bool, dry_run: bool) -> tuple[int, int]:
    canvas = load_canvas(path)
    nodes, edges = canvas_to_graph(canvas, path)
    if dry_run:
        return len(nodes), len(edges)
    if not DB_PATH.exists():
        raise SystemExit("database does not exist; run scripts/init_db.py first")
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        if replace:
            delete_existing_canvas_rows(conn, path)
        for node in nodes:
            upsert_node(conn, node)
        for edge in edges:
            upsert_edge(conn, edge)
    return len(nodes), len(edges)


def main() -> int:
    parser = argparse.ArgumentParser(description="Import an Obsidian .canvas file into graph_nodes / graph_edges.")
    parser.add_argument("canvas", nargs="?", default=str(DEFAULT_CANVAS), help="Path to .canvas file")
    parser.add_argument("--replace", action="store_true", help="Delete rows previously imported from this canvas before importing")
    parser.add_argument("--dry-run", action="store_true", help="Parse only; do not write SQLite")
    args = parser.parse_args()

    canvas_path = Path(args.canvas).resolve()
    nodes_count, edges_count = import_canvas(canvas_path, replace=args.replace, dry_run=args.dry_run)
    action = "parsed" if args.dry_run else "imported"
    print(f"{action} {nodes_count} canvas nodes and {edges_count} canvas edges from {canvas_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
