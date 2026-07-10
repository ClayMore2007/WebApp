from __future__ import annotations

import json
from pathlib import Path
import sqlite3
from datetime import datetime, timezone


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"
SCHEMA_PATH = ROOT / "backend" / "app" / "db" / "schema.sql"


SOURCES = [
    {
        "id": "source:cninfo-shengquan",
        "source_type": "filing_portal",
        "title": "巨潮资讯：圣泉集团公告检索入口",
        "publisher": "深圳证券信息有限公司/巨潮资讯",
        "url": "https://www.cninfo.com.cn/new/disclosure/stock?stockCode=605589",
        "published_at": None,
        "metadata": {"reliability_level": 1, "use": "company_filings"},
    },
    {
        "id": "source:china-ccl",
        "source_type": "industry_association",
        "title": "中国覆铜板信息网",
        "publisher": "中国覆铜板行业信息入口",
        "url": "https://www.chinaccl.cn/",
        "published_at": None,
        "metadata": {"reliability_level": 2, "use": "industry_structure"},
    },
    {
        "id": "source:cpca",
        "source_type": "industry_association",
        "title": "中国电子电路行业协会",
        "publisher": "CPCA",
        "url": "https://www.cpca.org.cn/",
        "published_at": None,
        "metadata": {"reliability_level": 2, "use": "industry_structure"},
    },
]


NODE_EVIDENCE = [
    {
        "id": "node-evidence:shengquan-cninfo",
        "node_id": "company:shengquan-group",
        "source_id": "source:cninfo-shengquan",
        "claim": "圣泉集团作为上市公司节点，基础信息和后续产品披露应以交易所/巨潮公告为准。",
        "evidence_text": "这是公告检索入口，不替代具体年报或招股书摘录；公司到树脂环节的映射仍需逐份文件复核。",
        "confidence": "medium",
        "review_status": "pending",
        "metadata": {"next_step": "extract_product_disclosure_from_annual_report"},
    },
]


RELATION_EVIDENCE = [
    {
        "id": "relation-evidence:high-speed-ccl-resin",
        "edge_id": "edge:high-speed-ccl-resin",
        "source_id": "source:china-ccl",
        "claim": "树脂可作为覆铜板产业链上游材料环节跟踪。",
        "evidence_text": "行业入口用于校验覆铜板材料和行业结构；正式标注仍建议补充标准、协会文章或企业披露原文。",
        "confidence": "probable",
        "review_status": "pending",
        "metadata": {"relation_scope": "industry_structure"},
    },
    {
        "id": "relation-evidence:ccl-resin-shengquan",
        "edge_id": "edge:ccl-resin-shengquan",
        "source_id": "source:cninfo-shengquan",
        "claim": "圣泉集团被临时映射为覆铜板上游树脂材料观察公司。",
        "evidence_text": "当前为候选关系，必须用公司年报、招股书或交易所公告中的产品/客户/收入描述复核后才能升为 confirmed。",
        "confidence": "candidate",
        "review_status": "pending",
        "metadata": {"relation_scope": "company_mapping"},
    },
]


def dumps(value: dict) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def upsert_source(conn: sqlite3.Connection, item: dict, fetched_at: str) -> None:
    conn.execute(
        """
        INSERT INTO evidence_sources (
            id, source_type, title, publisher, url, published_at, fetched_at, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            source_type=excluded.source_type,
            title=excluded.title,
            publisher=excluded.publisher,
            url=excluded.url,
            published_at=excluded.published_at,
            fetched_at=excluded.fetched_at,
            metadata_json=excluded.metadata_json
        """,
        (
            item["id"],
            item["source_type"],
            item["title"],
            item.get("publisher", ""),
            item.get("url", ""),
            item.get("published_at"),
            fetched_at,
            dumps(item.get("metadata") or {}),
        ),
    )


def upsert_node_evidence(conn: sqlite3.Connection, item: dict, reviewed_at: str) -> None:
    conn.execute(
        """
        INSERT INTO node_evidence (
            id, node_id, source_id, claim, evidence_text, confidence,
            review_status, reviewed_at, expires_at, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            node_id=excluded.node_id,
            source_id=excluded.source_id,
            claim=excluded.claim,
            evidence_text=excluded.evidence_text,
            confidence=excluded.confidence,
            review_status=excluded.review_status,
            reviewed_at=excluded.reviewed_at,
            expires_at=excluded.expires_at,
            metadata_json=excluded.metadata_json
        """,
        (
            item["id"],
            item["node_id"],
            item["source_id"],
            item["claim"],
            item.get("evidence_text", ""),
            item.get("confidence", "candidate"),
            item.get("review_status", "pending"),
            item.get("reviewed_at", reviewed_at),
            item.get("expires_at"),
            dumps(item.get("metadata") or {}),
        ),
    )


def upsert_relation_evidence(conn: sqlite3.Connection, item: dict, reviewed_at: str) -> None:
    conn.execute(
        """
        INSERT INTO relation_evidence (
            id, edge_id, source_id, claim, evidence_text, confidence,
            review_status, reviewed_at, expires_at, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            edge_id=excluded.edge_id,
            source_id=excluded.source_id,
            claim=excluded.claim,
            evidence_text=excluded.evidence_text,
            confidence=excluded.confidence,
            review_status=excluded.review_status,
            reviewed_at=excluded.reviewed_at,
            expires_at=excluded.expires_at,
            metadata_json=excluded.metadata_json
        """,
        (
            item["id"],
            item["edge_id"],
            item["source_id"],
            item["claim"],
            item.get("evidence_text", ""),
            item.get("confidence", "candidate"),
            item.get("review_status", "pending"),
            item.get("reviewed_at", reviewed_at),
            item.get("expires_at"),
            dumps(item.get("metadata") or {}),
        ),
    )


def main() -> int:
    if not DB_PATH.exists():
        raise SystemExit("database does not exist; run scripts/init_db.py first")

    fetched_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with sqlite3.connect(DB_PATH) as conn:
        conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        for source in SOURCES:
            upsert_source(conn, source, fetched_at)
        for item in NODE_EVIDENCE:
            upsert_node_evidence(conn, item, fetched_at)
        for item in RELATION_EVIDENCE:
            upsert_relation_evidence(conn, item, fetched_at)

    print(
        f"seeded {len(SOURCES)} evidence sources, "
        f"{len(NODE_EVIDENCE)} node evidence rows, "
        f"{len(RELATION_EVIDENCE)} relation evidence rows"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
