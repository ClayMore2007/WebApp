from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"
SCHEMA_PATH = ROOT / "backend" / "app" / "db" / "schema.sql"
THEME_ID = "theme:ai-compute"
OBSOLETE_EDGE_IDS = ["edge:chain:ai-chip->stage:ai-memory"]


SOURCES = [
    {
        "id": "source:cset-semiconductor-supply-chain",
        "source_type": "research_institute",
        "title": "The Semiconductor Supply Chain",
        "publisher": "Center for Security and Emerging Technology",
        "url": "https://cset.georgetown.edu/publication/the-semiconductor-supply-chain/",
        "metadata": {"reliability_level": 2, "use": "semiconductor_supply_chain_structure"},
    },
    {
        "id": "source:sia-bcg-global-value-chain",
        "source_type": "industry_association",
        "title": "Strengthening the Global Semiconductor Value Chain",
        "publisher": "Semiconductor Industry Association / Boston Consulting Group",
        "url": "https://www.semiconductors.org/strengthening-the-global-semiconductor-supply-chain-in-an-uncertain-era/",
        "metadata": {"reliability_level": 2, "use": "semiconductor_value_chain_structure"},
    },
    {
        "id": "source:semi-equipment-statistics",
        "source_type": "industry_association",
        "title": "Worldwide Semiconductor Equipment Market Statistics",
        "publisher": "SEMI",
        "url": "https://www.semi.org/en/products-services/market-data/worldwide-semiconductor-equipment-market-statistics-wsems",
        "metadata": {"reliability_level": 2, "use": "semiconductor_equipment_categories"},
    },
]


CHAINS = [
    {
        "id": "chain:ai-chip",
        "label": "AI 芯片",
        "summary": "围绕 AI 加速器设计、EDA/IP、互连与存储接口的芯片板块。",
        "focus_score": 95,
        "source_id": "source:cset-semiconductor-supply-chain",
        "stages": [
            {
                "id": "stage:ai-chip-design",
                "label": "芯片设计",
                "summary": "覆盖 EDA/IP、GPU/AI 加速器、ASIC/SoC 等设计环节。",
                "focus_score": 92,
                "segments": [
                    {
                        "id": "segment:eda-ip",
                        "label": "EDA / IP",
                        "lane": "upstream",
                        "summary": "芯片设计的工具和基础 IP 输入。",
                        "focus_score": 78,
                        "companies": [
                            ("company:huada-emp", "华大九天", "SZ301269", 72),
                            ("company:primarius", "概伦电子", "SH688206", 68),
                        ],
                    },
                    {
                        "id": "segment:ai-accelerator",
                        "label": "GPU / AI 加速器",
                        "lane": "midstream",
                        "summary": "AI 训练和推理算力芯片核心环节。",
                        "focus_score": 92,
                        "companies": [
                            ("company:cambricon", "寒武纪", "SH688256", 88),
                            ("company:hygon", "海光信息", "SH688041", 86),
                            ("company:jingjia-micro", "景嘉微", "SZ300474", 70),
                        ],
                    },
                    {
                        "id": "segment:memory-interface",
                        "label": "互连 / 存储接口",
                        "lane": "downstream",
                        "summary": "面向服务器、内存模组和高速互连的芯片配套。",
                        "focus_score": 80,
                        "companies": [
                            ("company:montage", "澜起科技", "SH688008", 84),
                            ("company:gigadevice", "兆易创新", "SH603986", 72),
                        ],
                    },
                ],
            },
        ],
    },
    {
        "id": "chain:memory-storage",
        "label": "存储",
        "summary": "围绕 HBM、高带宽存储、存储模组和国产存储配套的独立板块。",
        "focus_score": 91,
        "source_id": "source:cset-semiconductor-supply-chain",
        "stages": [
            {
                "id": "stage:ai-memory",
                "label": "HBM / 存储",
                "summary": "高带宽存储和存储模组是 AI 芯片系统的重要配套。",
                "focus_score": 86,
                "segments": [
                    {
                        "id": "segment:hbm-memory",
                        "label": "HBM / 存储模组",
                        "lane": "midstream",
                        "summary": "关注 HBM 产业映射、存储模组和国产存储配套。",
                        "focus_score": 78,
                        "companies": [
                            ("company:biwin-storage", "佰维存储", "SH688525", 72),
                            ("company:longsys", "江波龙", "SZ301308", 70),
                        ],
                    },
                ],
            },
        ],
    },
    {
        "id": "chain:wafer-manufacturing",
        "label": "晶圆制造",
        "summary": "覆盖硅片、晶圆代工和制造配套环节。",
        "focus_score": 90,
        "source_id": "source:sia-bcg-global-value-chain",
        "stages": [
            {
                "id": "stage:silicon-wafer",
                "label": "硅片",
                "summary": "晶圆制造上游基础材料。",
                "focus_score": 76,
                "segments": [
                    {
                        "id": "segment:semiconductor-wafer",
                        "label": "半导体硅片",
                        "lane": "upstream",
                        "summary": "硅片供应、尺寸和客户认证是晶圆制造基础。",
                        "focus_score": 74,
                        "companies": [
                            ("company:nsig", "沪硅产业", "SH688126", 76),
                            ("company:lion-micro", "立昂微", "SH605358", 68),
                        ],
                    }
                ],
            },
            {
                "id": "stage:foundry",
                "label": "晶圆代工",
                "summary": "半导体制造核心环节，关注制程、产能和客户结构。",
                "focus_score": 88,
                "segments": [
                    {
                        "id": "segment:foundry-service",
                        "label": "Foundry",
                        "lane": "midstream",
                        "summary": "晶圆制造和特色工艺代工。",
                        "focus_score": 86,
                        "companies": [
                            ("company:smic", "中芯国际", "SH688981", 88),
                            ("company:huahong", "华虹公司", "SH688347", 80),
                            ("company:nexchip", "晶合集成", "SH688249", 68),
                        ],
                    }
                ],
            },
        ],
    },
    {
        "id": "chain:semiconductor-equipment",
        "label": "半导体设备",
        "summary": "覆盖晶圆厂设备、封测设备和关键工艺设备。",
        "focus_score": 91,
        "source_id": "source:semi-equipment-statistics",
        "stages": [
            {
                "id": "stage:wafer-fab-equipment",
                "label": "晶圆厂设备",
                "summary": "包含刻蚀、薄膜、清洗、CMP、涂胶显影和量检测等。",
                "focus_score": 90,
                "segments": [
                    {
                        "id": "segment:etch-deposition",
                        "label": "刻蚀 / 薄膜",
                        "lane": "upstream",
                        "summary": "晶圆制造前道关键设备。",
                        "focus_score": 88,
                        "companies": [
                            ("company:naura", "北方华创", "SZ002371", 88),
                            ("company:amec", "中微公司", "SH688012", 88),
                            ("company:piotech", "拓荆科技", "SH688072", 78),
                        ],
                    },
                    {
                        "id": "segment:cmp-clean",
                        "label": "CMP / 清洗",
                        "lane": "midstream",
                        "summary": "平坦化和清洗设备影响良率与先进制程能力。",
                        "focus_score": 78,
                        "companies": [
                            ("company:hwatsing", "华海清科", "SH688120", 80),
                            ("company:acm-research-sh", "盛美上海", "SH688082", 78),
                        ],
                    },
                    {
                        "id": "segment:track-metrology",
                        "label": "涂胶显影 / 量检测",
                        "lane": "downstream",
                        "summary": "配套光刻、过程控制和检测设备。",
                        "focus_score": 74,
                        "companies": [
                            ("company:kingsemi", "芯源微", "SH688037", 74),
                            ("company:jingce", "精测电子", "SZ300567", 70),
                        ],
                    },
                ],
            },
            {
                "id": "stage:backend-equipment",
                "label": "封测设备",
                "summary": "后道测试和分选设备。",
                "focus_score": 76,
                "segments": [
                    {
                        "id": "segment:test-equipment",
                        "label": "测试设备",
                        "lane": "downstream",
                        "summary": "覆盖测试机、分选机和探针台等。",
                        "focus_score": 76,
                        "companies": [
                            ("company:changchuan", "长川科技", "SZ300604", 78),
                            ("company:accotest", "华峰测控", "SH688200", 76),
                        ],
                    }
                ],
            },
        ],
    },
    {
        "id": "chain:semiconductor-materials",
        "label": "半导体材料",
        "summary": "覆盖晶圆制造材料、CMP、靶材和封装材料。",
        "focus_score": 87,
        "source_id": "source:cset-semiconductor-supply-chain",
        "stages": [
            {
                "id": "stage:fab-materials",
                "label": "晶圆制造材料",
                "summary": "制造环节所需关键耗材和化学品。",
                "focus_score": 84,
                "segments": [
                    {
                        "id": "segment:photoresist-chemicals",
                        "label": "光刻胶 / 湿电子化学品",
                        "lane": "upstream",
                        "summary": "光刻与湿法工艺相关材料。",
                        "focus_score": 78,
                        "companies": [
                            ("company:nata", "南大光电", "SZ300346", 76),
                            ("company:jingrui", "晶瑞电材", "SZ300655", 68),
                        ],
                    },
                    {
                        "id": "segment:cmp-materials",
                        "label": "CMP 材料",
                        "lane": "midstream",
                        "summary": "CMP 抛光液、抛光垫和相关材料。",
                        "focus_score": 76,
                        "companies": [
                            ("company:anjimicro", "安集科技", "SH688019", 78),
                            ("company:dinglong", "鼎龙股份", "SZ300054", 72),
                        ],
                    },
                    {
                        "id": "segment:sputtering-targets",
                        "label": "靶材",
                        "lane": "downstream",
                        "summary": "溅射靶材等金属材料。",
                        "focus_score": 72,
                        "companies": [
                            ("company:jiangfeng", "江丰电子", "SZ300666", 76),
                            ("company:grinm", "有研新材", "SH600206", 66),
                        ],
                    },
                ],
            }
        ],
    },
    {
        "id": "chain:advanced-packaging",
        "label": "先进封装 / 测试",
        "summary": "覆盖封装基板、OSAT、先进封装和测试服务。",
        "focus_score": 89,
        "source_id": "source:sia-bcg-global-value-chain",
        "stages": [
            {
                "id": "stage:packaging-substrate",
                "label": "封装基板",
                "summary": "芯片封装和高密度互连的重要载体。",
                "focus_score": 80,
                "segments": [
                    {
                        "id": "segment:package-substrate",
                        "label": "封装基板",
                        "lane": "upstream",
                        "summary": "BT/ABF 等封装基板及相关 PCB 能力。",
                        "focus_score": 78,
                        "companies": [
                            ("company:shennan-package", "深南电路", "SZ002916", 78),
                            ("company:fastprint-package", "兴森科技", "SZ002436", 72),
                        ],
                    }
                ],
            },
            {
                "id": "stage:osat",
                "label": "封测服务",
                "summary": "后道封装、测试和系统级封装服务。",
                "focus_score": 86,
                "segments": [
                    {
                        "id": "segment:advanced-osat",
                        "label": "先进封装 / OSAT",
                        "lane": "midstream",
                        "summary": "面向高性能芯片的先进封装和封测服务。",
                        "focus_score": 84,
                        "companies": [
                            ("company:jcet", "长电科技", "SH600584", 84),
                            ("company:tongfu", "通富微电", "SZ002156", 82),
                            ("company:huatian", "华天科技", "SZ002185", 72),
                        ],
                    },
                    {
                        "id": "segment:testing-service",
                        "label": "测试服务",
                        "lane": "downstream",
                        "summary": "晶圆测试、成品测试和可靠性验证。",
                        "focus_score": 72,
                        "companies": [
                            ("company:leadyo", "利扬芯片", "SH688135", 70),
                            ("company:systematictest", "伟测科技", "SH688372", 72),
                        ],
                    },
                ],
            },
        ],
    },
]


def dumps(value: dict) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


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
            status=excluded.status,
            confidence=excluded.confidence,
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
            dumps(item.get("metadata") or {}),
        ),
    )


def upsert_edge(conn: sqlite3.Connection, edge_id: str, source: str, target: str, relation_type: str, label: str, confidence: str = "medium") -> None:
    conn.execute(
        """
        INSERT INTO graph_edges (
            id, source, target, relation_type, label, exposure_level, confidence, review_status, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            source=excluded.source,
            target=excluded.target,
            relation_type=excluded.relation_type,
            label=excluded.label,
            confidence=excluded.confidence,
            review_status=excluded.review_status
        """,
        (edge_id, source, target, relation_type, label, "", confidence, "pending", "{}"),
    )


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


def upsert_relation_evidence(conn: sqlite3.Connection, edge_id: str, source_id: str, claim: str, fetched_at: str, confidence: str = "probable") -> None:
    evidence_id = f"relation-evidence:{edge_id.removeprefix('edge:')}"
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
            metadata_json=excluded.metadata_json
        """,
        (
            evidence_id,
            edge_id,
            source_id,
            claim,
            "用于产业链分类依据；具体公司映射仍需用公告、年报或招股书逐条复核。",
            confidence,
            "pending",
            fetched_at,
            None,
            dumps({"scope": "industry_classification"}),
        ),
    )


def add_graph(conn: sqlite3.Connection, fetched_at: str) -> tuple[int, int, int]:
    node_count = edge_count = evidence_count = 0
    for source in SOURCES:
        upsert_source(conn, source, fetched_at)

    for edge_id in OBSOLETE_EDGE_IDS:
        conn.execute("DELETE FROM relation_evidence WHERE edge_id = ?", (edge_id,))
        conn.execute("DELETE FROM graph_edges WHERE id = ?", (edge_id,))

    for chain in CHAINS:
        upsert_node(
            conn,
            {
                "id": chain["id"],
                "type": "chain",
                "label": chain["label"],
                "parent_id": THEME_ID,
                "summary": chain["summary"],
                "focus_score": chain["focus_score"],
                "cycle_status": "active",
                "metadata": {"classification_source_id": chain["source_id"]},
            },
        )
        node_count += 1
        chain_edge = f"edge:{THEME_ID}->{chain['id']}"
        upsert_edge(conn, chain_edge, THEME_ID, chain["id"], "contains", "AI 算力板块", "high")
        upsert_relation_evidence(conn, chain_edge, chain["source_id"], f"{chain['label']} 纳入 AI 算力半导体相关板块。", fetched_at)
        edge_count += 1
        evidence_count += 1

        for stage in chain["stages"]:
            upsert_node(
                conn,
                {
                    "id": stage["id"],
                    "type": "stage",
                    "label": stage["label"],
                    "parent_id": chain["id"],
                    "summary": stage["summary"],
                    "focus_score": stage["focus_score"],
                    "cycle_status": "active",
                    "metadata": {"classification_source_id": chain["source_id"]},
                },
            )
            node_count += 1
            stage_edge = f"edge:{chain['id']}->{stage['id']}"
            upsert_edge(conn, stage_edge, chain["id"], stage["id"], "contains", "产业环节", "high")
            upsert_relation_evidence(conn, stage_edge, chain["source_id"], f"{stage['label']} 作为 {chain['label']} 的产业环节。", fetched_at)
            edge_count += 1
            evidence_count += 1

            for segment in stage["segments"]:
                upsert_node(
                    conn,
                    {
                        "id": segment["id"],
                        "type": "segment",
                        "label": segment["label"],
                        "parent_id": stage["id"],
                        "summary": segment["summary"],
                        "focus_score": segment["focus_score"],
                        "cycle_status": "active",
                        "metadata": {"lane": segment["lane"], "classification_source_id": chain["source_id"]},
                    },
                )
                node_count += 1
                segment_edge = f"edge:{stage['id']}->{segment['id']}"
                upsert_edge(conn, segment_edge, stage["id"], segment["id"], "contains", "细分环节", "medium")
                upsert_relation_evidence(conn, segment_edge, chain["source_id"], f"{segment['label']} 作为 {stage['label']} 下的细分环节。", fetched_at)
                edge_count += 1
                evidence_count += 1

                for company_id, label, ticker, score in segment["companies"]:
                    upsert_node(
                        conn,
                        {
                            "id": company_id,
                            "type": "company",
                            "label": label,
                            "parent_id": segment["id"],
                            "summary": f"{label} 被加入 {segment['label']} 环节观察池；后续需用公司公告和年报复核业务暴露。",
                            "focus_score": score,
                            "status": "candidate",
                            "confidence": "low",
                            "cycle_status": "emerging",
                            "metadata": {"ticker": ticker, "watch_status": "candidate", "mapping_status": "needs_filing_review"},
                        },
                    )
                    node_count += 1
                    company_edge = f"edge:{segment['id']}->{company_id}"
                    upsert_edge(conn, company_edge, segment["id"], company_id, "maps_to_company", "观察公司", "low")
                    edge_count += 1

    return node_count, edge_count, evidence_count


def main() -> int:
    if not DB_PATH.exists():
        raise SystemExit("database does not exist; run scripts/init_db.py first")
    fetched_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with sqlite3.connect(DB_PATH) as conn:
        conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        node_count, edge_count, evidence_count = add_graph(conn, fetched_at)
    print(f"seeded semiconductor chains: {node_count} nodes, {edge_count} edges, {evidence_count} evidence rows")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
