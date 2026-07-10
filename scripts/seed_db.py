from __future__ import annotations

import json
from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"


NODES = []
EDGES = []


def node(
    node_id: str,
    node_type: str,
    label: str,
    summary: str,
    focus_score: int,
    x: int,
    y: int,
    *,
    parent_id: str | None = None,
    cycle_status: str = "dormant",
    freshness: str = "unknown",
    metadata: dict | None = None,
) -> None:
    NODES.append(
        {
            "id": node_id,
            "type": node_type,
            "label": label,
            "parent_id": parent_id,
            "summary": summary,
            "focus_score": focus_score,
            "freshness": freshness,
            "cycle_status": cycle_status,
            "x": x,
            "y": y,
            "metadata": metadata or {},
        }
    )


def edge(
    edge_id: str,
    source: str,
    target: str,
    relation_type: str,
    label: str,
    exposure_level: str = "",
    confidence: str = "medium",
) -> None:
    EDGES.append((edge_id, source, target, relation_type, label, exposure_level, confidence))


node(
    "theme:ai-compute",
    "market_theme",
    "AI 算力",
    "全球 AI CapEx、数据中心建设和国产算力共同驱动的市场主题。",
    96,
    0,
    0,
    cycle_status="active",
)

chains = [
    ("chain:pcb", "PCB / CCL", "AI 服务器和高速交换机提升 PCB 层数、材料和单机价值量。", 93, 300, -260),
    ("chain:optical", "光模块", "数据中心网络升级带动 800G/1.6T、硅光和 CPO 方向景气度。", 91, 300, 0),
    ("chain:ai-server", "AI 服务器", "GPU 服务器、整机制造、液冷、电源和连接器共同构成算力基础设施主线。", 90, 300, 260),
]
for chain_id, label, summary, score, x, y in chains:
    node(chain_id, "chain", label, summary, score, x, y, parent_id="theme:ai-compute", cycle_status="active")
    edge(f"edge:theme-{chain_id.split(':')[1]}", "theme:ai-compute", chain_id, "contains", "包含", "", "high")

stage_rows = [
    ("stage:electronic-fabric", "chain:pcb", "电子布", "覆铜板上游材料，关注 AI 服务器需求对高端电子布的拉动。", 86, 620, -430),
    ("stage:copper-foil", "chain:pcb", "铜箔", "PCB/CCL 上游材料，关注铜价、加工费和高端铜箔需求。", 72, 620, -330),
    ("stage:high-speed-ccl", "chain:pcb", "高速覆铜板", "高速低损耗材料是 AI 服务器 PCB 价值量提升的重要载体。", 84, 620, -230),
    ("stage:high-layer-pcb", "chain:pcb", "高多层 PCB", "高层数、高速背板和 HDI 受益于服务器与交换机升级。", 82, 620, -130),
    ("stage:800g-module", "chain:optical", "800G/1.6T 光模块", "云厂商网络升级核心环节，关注出货、价格和毛利率。", 88, 620, -40),
    ("stage:silicon-photonics", "chain:optical", "硅光 / CPO", "高速互连技术路线，关注从概念验证到规模出货的节奏。", 76, 620, 60),
    ("stage:optical-chip", "chain:optical", "光芯片", "上游核心器件，关注国产替代和高端速率突破。", 74, 620, 160),
    ("stage:server-oem", "chain:ai-server", "服务器整机", "GPU 服务器和数据中心整机交付环节，关注订单和供应链节奏。", 86, 620, 250),
    ("stage:liquid-cooling", "chain:ai-server", "液冷散热", "高功耗机柜驱动液冷方案渗透，关注从主题到订单的验证。", 80, 620, 350),
    ("stage:power-connector", "chain:ai-server", "电源 / 连接器", "高功率服务器提升电源模块、连接器和线缆要求。", 78, 620, 450),
]
for stage_id, parent_id, label, summary, score, x, y in stage_rows:
    node(stage_id, "stage", label, summary, score, x, y, parent_id=parent_id, cycle_status="active" if score >= 82 else "emerging")
    edge(f"edge:{parent_id.split(':')[1]}-{stage_id.split(':')[1]}", parent_id, stage_id, "contains", "环节", "", "high")

node(
    "segment:ccl-resin",
    "segment",
    "树脂",
    "覆铜板上游核心材料之一，关注高频高速树脂体系、认证进度和供应稳定性。",
    82,
    840,
    -260,
    parent_id="stage:high-speed-ccl",
    cycle_status="active",
    metadata={"lane": "upstream"},
)
edge("edge:high-speed-ccl-resin", "stage:high-speed-ccl", "segment:ccl-resin", "contains", "上游材料", "", "high")

company_rows = [
    ("company:honghe-tech", "stage:electronic-fabric", "宏和科技", "电子布相关公司，需验证订单、产品结构和毛利率改善。", 82, "SH603256", "watch_core", "core"),
    ("company:sinoma-tech", "stage:electronic-fabric", "中材科技", "玻纤/材料方向相关，需区分实际电子布暴露和概念暴露。", 60, "SZ002080", "candidate", "secondary"),
    ("company:nuode", "stage:copper-foil", "诺德股份", "铜箔相关公司，需区分锂电铜箔和 PCB 铜箔逻辑。", 64, "SH600110", "watch_normal", "secondary"),
    ("company:shengyi", "stage:high-speed-ccl", "生益科技", "CCL 龙头之一，关注 AI 服务器、高速材料和盈利修复。", 88, "SH600183", "holding", "core"),
    ("company:huazheng", "stage:high-speed-ccl", "华正新材", "覆铜板材料相关公司，关注高速材料验证和客户结构。", 66, "SH603186", "candidate", "secondary"),
    ("company:hudien", "stage:high-layer-pcb", "沪电股份", "服务器和交换机 PCB 核心公司，关注高端产能和海外客户需求。", 90, "SZ002463", "watch_core", "core"),
    ("company:shennan", "stage:high-layer-pcb", "深南电路", "高端 PCB 与封装基板方向，关注服务器和通信设备需求。", 84, "SZ002916", "watch_core", "core"),
    ("company:jingwang", "stage:high-layer-pcb", "景旺电子", "PCB 多应用布局，关注 AI 服务器相关增量弹性。", 70, "SH603228", "candidate", "secondary"),
    ("company:innolight", "stage:800g-module", "中际旭创", "高速光模块龙头，关注海外云厂商需求、份额和毛利率。", 92, "SZ300308", "watch_core", "core"),
    ("company:eoptolink", "stage:800g-module", "新易盛", "高速光模块核心公司，关注 800G/1.6T 出货节奏。", 90, "SZ300502", "watch_core", "core"),
    ("company:tfc", "stage:800g-module", "天孚通信", "光器件平台型公司，关注高速光模块上游配套弹性。", 86, "SZ300394", "watch_core", "core"),
    ("company:cambridge", "stage:800g-module", "剑桥科技", "光模块相关弹性标的，关注订单质量和利润兑现。", 72, "SH603083", "candidate", "secondary"),
    ("company:accelink", "stage:optical-chip", "光迅科技", "光器件和光芯片方向，关注国产替代和高端产品突破。", 76, "SZ002281", "watch_normal", "secondary"),
    ("company:elite-opto", "stage:optical-chip", "源杰科技", "光芯片相关公司，关注高端速率产品验证。", 74, "SH688498", "candidate", "secondary"),
    ("company:taichenguang", "stage:silicon-photonics", "太辰光", "光连接器件方向，关注 AI 数据中心连接需求。", 70, "SZ300570", "candidate", "secondary"),
    ("company:inspur", "stage:server-oem", "浪潮信息", "服务器整机龙头，关注 GPU 服务器订单、供应和利润率。", 86, "SZ000977", "watch_core", "core"),
    ("company:foxconn-industrial", "stage:server-oem", "工业富联", "AI 服务器制造和云客户链条核心公司。", 88, "SH601138", "watch_core", "core"),
    ("company:sugon-sc", "stage:server-oem", "曙光数创", "数据中心液冷和基础设施方向，关注订单兑现。", 78, "BJ872808", "candidate", "secondary"),
    ("company:goaland", "stage:liquid-cooling", "高澜股份", "液冷散热相关公司，关注数据中心业务占比和订单质量。", 72, "SZ300499", "candidate", "secondary"),
    ("company:kehuawei", "stage:liquid-cooling", "科华数据", "数据中心电源和液冷相关，关注算力基础设施订单。", 74, "SZ002335", "watch_normal", "secondary"),
    ("company:woer", "stage:power-connector", "沃尔核材", "高速线缆和连接方向，关注 AI 服务器连接需求。", 80, "SZ002130", "watch_core", "core"),
    ("company:luxshare", "stage:power-connector", "立讯精密", "连接器和高速互连能力，关注服务器供应链突破。", 78, "SZ002475", "watch_normal", "secondary"),
    ("company:shengquan-group", "segment:ccl-resin", "圣泉集团", "树脂材料相关公司，作为覆铜板上游材料链条观察标的。", 78, "SH605589", "candidate", "secondary"),
]
company_y = -470
for index, (company_id, parent_id, label, summary, score, ticker, watch_status, exposure) in enumerate(company_rows):
    x = 960 + (index % 3) * 210
    y = company_y + index * 70
    node(
        company_id,
        "company",
        label,
        summary,
        score,
        x,
        y,
        parent_id=parent_id,
        cycle_status="active" if score >= 82 else "emerging" if score >= 70 else "dormant",
        metadata={"ticker": ticker, "watch_status": watch_status},
    )
    edge(f"edge:{parent_id.split(':')[1]}-{company_id.split(':')[1]}", parent_id, company_id, "maps_to_company", "公司映射", exposure, "high" if exposure == "core" else "medium")

concepts = [
    ("concept:ai-server", "AI 服务器", "AI 算力基础设施核心概念，向 PCB、液冷、电源、连接器传导。", 92, 180, 520),
    ("concept:cpo", "CPO / 硅光", "高速互连技术路线，常与光模块、光芯片和数据中心网络升级共振。", 80, 420, 560),
    ("concept:liquid-cooling", "液冷", "高功耗算力设施带来的散热升级概念。", 78, 660, 560),
    ("sector:electronic-components", "电子元件板块", "PCB、CCL、连接器、光器件等电子制造相关板块。", 82, 1320, 80),
    ("sector:communication-equipment", "通信设备板块", "光模块、光器件、网络设备等通信基础设施方向。", 84, 1320, 220),
    ("sector:computer-equipment", "计算机设备板块", "服务器整机、数据中心设备和算力基础设施方向。", 80, 1320, 360),
]
for concept_id, label, summary, score, x, y in concepts:
    node(concept_id, "sector" if concept_id.startswith("sector:") else "concept", label, summary, score, x, y, cycle_status="active")

for company_id in ["company:honghe-tech", "company:shengyi", "company:hudien", "company:shennan", "company:woer", "company:luxshare"]:
    edge(f"edge:{company_id.split(':')[1]}-electronic-sector", company_id, "sector:electronic-components", "belongs_to_sector", "板块", "", "high")
for company_id in ["company:innolight", "company:eoptolink", "company:tfc", "company:cambridge", "company:accelink", "company:elite-opto", "company:taichenguang"]:
    edge(f"edge:{company_id.split(':')[1]}-communication-sector", company_id, "sector:communication-equipment", "belongs_to_sector", "板块", "", "high")
for company_id in ["company:inspur", "company:foxconn-industrial", "company:sugon-sc", "company:goaland", "company:kehuawei"]:
    edge(f"edge:{company_id.split(':')[1]}-computer-sector", company_id, "sector:computer-equipment", "belongs_to_sector", "板块", "", "high")

edge("edge:ai-server-pcb", "concept:ai-server", "chain:pcb", "drives", "价值量提升", "", "high")
edge("edge:ai-server-optical", "concept:ai-server", "chain:optical", "drives", "网络升级", "", "high")
edge("edge:ai-server-server", "concept:ai-server", "chain:ai-server", "drives", "整机需求", "", "high")
edge("edge:cpo-optical", "concept:cpo", "chain:optical", "belongs_to_concept", "技术路线", "", "medium")
edge("edge:liquid-ai-server", "concept:liquid-cooling", "stage:liquid-cooling", "belongs_to_concept", "散热升级", "", "medium")

node(
    "note:phase-zero-focus",
    "note",
    "观察：AI 算力三条主线",
    "第一轮用 PCB/CCL、光模块、AI 服务器三条主线验证图谱可读性和信息挂接。",
    76,
    1540,
    -120,
    freshness="fresh",
)
for target in ["chain:pcb", "chain:optical", "chain:ai-server"]:
    edge(f"edge:{target.split(':')[1]}-phase-zero-note", target, "note:phase-zero-focus", "mentions", "阶段零观察", "", "medium")


def upsert_node(conn: sqlite3.Connection, node: dict) -> None:
    metadata = node.get("metadata", {})
    conn.execute(
        """
        INSERT INTO graph_nodes (
            id, type, label, parent_id, summary, focus_score, status, confidence,
            freshness, cycle_status, x, y, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            node.get("focus_score", 0),
            node.get("status", "confirmed"),
            node.get("confidence", "medium"),
            node.get("freshness", "unknown"),
            node.get("cycle_status", "dormant"),
            node.get("x", 0),
            node.get("y", 0),
            json.dumps(metadata, ensure_ascii=False),
        ),
    )


def upsert_edge(conn: sqlite3.Connection, edge: tuple[str, str, str, str, str, str, str]) -> None:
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
        edge,
    )


def main() -> int:
    if not DB_PATH.exists():
        raise SystemExit("database does not exist; run scripts/init_db.py first")
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("DELETE FROM graph_edges")
        conn.execute("DELETE FROM graph_nodes")
        for node in NODES:
            upsert_node(conn, node)
        for edge in EDGES:
            upsert_edge(conn, edge)
    print(f"seeded {len(NODES)} nodes and {len(EDGES)} edges")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
