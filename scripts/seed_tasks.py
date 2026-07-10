from __future__ import annotations

from datetime import date, timedelta
import json
from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"


def task(
    task_id: str,
    title: str,
    agent_lane: str,
    node_id: str | None,
    start: date,
    days: int,
    *,
    status: str = "todo",
    priority: int = 2,
    progress: float = 0,
    depends_on: str | None = None,
    summary: str = "",
    metadata: dict | None = None,
) -> dict:
    return {
        "id": task_id,
        "title": title,
        "agent_lane": agent_lane,
        "node_id": node_id,
        "status": status,
        "priority": priority,
        "start_at": start.isoformat(),
        "due_at": (start + timedelta(days=days)).isoformat(),
        "progress": progress,
        "depends_on": depends_on,
        "summary": summary,
        "metadata": metadata or {},
    }


def build_tasks(conn: sqlite3.Connection) -> list[dict]:
    today = date.today()
    nodes = [
        dict(row)
        for row in conn.execute(
            """
            SELECT id, type, label, focus_score, cycle_status, metadata_json
            FROM graph_nodes
            ORDER BY focus_score DESC, label
            """
        )
    ]
    chains = [node for node in nodes if node["type"] == "chain"][:6]
    companies = [node for node in nodes if node["type"] == "company"][:10]
    concepts = [node for node in nodes if node["type"] in ("concept", "sector")][:6]

    tasks: list[dict] = [
        task(
            "task:intake-rss",
            "同步并筛选最近信息源",
            "信息Agent",
            None,
            today,
            2,
            status="doing",
            priority=1,
            progress=0.45,
            summary="从 RSS / 手动资料池里筛出和 AI 算力相关的新信息。",
        ),
        task(
            "task:review-dashboard",
            "审核看板输出口径",
            "审核Agent",
            None,
            today + timedelta(days=5),
            2,
            status="todo",
            priority=1,
            progress=0,
            depends_on="task:intake-rss",
            summary="确认柱状图、甘特图展示的指标是否符合投研使用习惯。",
        ),
    ]

    for index, node in enumerate(chains):
        tasks.append(
            task(
                f"task:chain:{node['id']}",
                f"梳理产业链：{node['label']}",
                "产业链Agent",
                node["id"],
                today + timedelta(days=index),
                4,
                status="doing" if index == 0 else "todo",
                priority=1 if node["focus_score"] >= 85 else 2,
                progress=0.35 if index == 0 else 0,
                depends_on="task:intake-rss",
                summary="验证上下游传导、核心环节和当前景气度。",
            )
        )

    for index, node in enumerate(companies):
        tasks.append(
            task(
                f"task:company:{node['id']}",
                f"核对公司：{node['label']}",
                "公司Agent",
                node["id"],
                today + timedelta(days=1 + index // 3),
                3,
                status="todo",
                priority=1 if node["focus_score"] >= 85 else 2,
                progress=0,
                depends_on=f"task:chain:{chains[index % len(chains)]['id']}" if chains else "task:intake-rss",
                summary="核对公司暴露、订单证据、估值位置和风险反证。",
            )
        )

    for index, node in enumerate(concepts):
        tasks.append(
            task(
                f"task:concept:{node['id']}",
                f"验证概念/板块：{node['label']}",
                "审核Agent",
                node["id"],
                today + timedelta(days=3 + index),
                3,
                status="todo",
                priority=2,
                progress=0,
                summary="检查概念热度是否有真实产业数据支撑。",
            )
        )

    return tasks


def upsert_task(conn: sqlite3.Connection, item: dict) -> None:
    conn.execute(
        """
        INSERT INTO agent_tasks (
            id, title, agent_lane, node_id, status, priority, start_at, due_at,
            progress, depends_on, summary, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            title=excluded.title,
            agent_lane=excluded.agent_lane,
            node_id=excluded.node_id,
            status=excluded.status,
            priority=excluded.priority,
            start_at=excluded.start_at,
            due_at=excluded.due_at,
            progress=excluded.progress,
            depends_on=excluded.depends_on,
            summary=excluded.summary,
            metadata_json=excluded.metadata_json
        """,
        (
            item["id"],
            item["title"],
            item["agent_lane"],
            item.get("node_id"),
            item.get("status", "todo"),
            item.get("priority", 2),
            item["start_at"],
            item["due_at"],
            item.get("progress", 0),
            item.get("depends_on"),
            item.get("summary", ""),
            json.dumps(item.get("metadata") or {}, ensure_ascii=False),
        ),
    )


def main() -> int:
    if not DB_PATH.exists():
        raise SystemExit("database does not exist; run scripts/init_db.py first")
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        tasks = build_tasks(conn)
        for item in tasks:
            upsert_task(conn, item)
    print(f"seeded {len(tasks)} agent tasks")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
