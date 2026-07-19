"""Auto-sync selected Investment News digests to the frontier feed and WeChat.

Runs independently of the Vite UI:
- refreshes Investment News RSS + DeepSeek title translations
- generates daily digests for AI / Semi / Macro
- upserts them into the dedicated ai-research frontier digest store
- sends changed digests to the configured OpenClaw Weixin target
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from datetime import date, datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen


if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.app import investment_news
from backend.app import main as app_main

STATE_FILE = ROOT / "data" / "investment_news_cache" / "auto_sync_state.json"
TARGET_KEYS = ("ai", "semi", "macro")
WECHAT_MESSAGE_VERSION = "wechat-multiline-v2"
SEND_COOLDOWN_SECONDS = 1800
SEND_SPACING_SECONDS = 75
SEND_RETRY_DELAY_SECONDS = 20
DIGEST_CANDIDATE_LIMIT = 50
DIGEST_POINT_RANGE = "至少 6 条，覆盖所有重要信息，不设固定上限"
MACRO_STOCK_MOVE_SOURCES = {"东方财富股票"}
MACRO_ASSET_TERMS = (
    "a股", "港股", "美股", "欧股", "日股", "股市", "股指", "指数", "大盘", "恒指", "恒生", "沪指", "深成指", "创业板",
    "标普", "纳指", "道指", "nasdaq", "s&p", "dow", "index", "futures",
    "油价", "原油", "布伦特", "wti", "黄金", "金价", "白银", "铜价", "大宗", "commodity", "commodities",
    "美元", "人民币", "日元", "欧元", "汇率", "外汇", "dollar", "yuan", "yen", "euro",
    "美债", "国债", "收益率", "债券", "利率", "treasury", "bond", "yield",
    "cpi", "ppi", "gdp", "pmi", "通胀", "就业", "失业", "非农", "降息", "加息", "央行", "fed", "federal reserve",
)
MACRO_ALWAYS_BLOCK_STOCK_MOVE_RE = re.compile(
    r"(股价|盘前|盘后|异动|领涨|领跌|大涨|大跌|跳涨|跳水|"
    r"快速上涨|快速反弹|快速回调|盘中涨幅|盘中跌幅|盘中涨停|盘中跌停|打开涨停|打开跌停|涨停|跌停|"
    r"板块涨幅达|板块跌幅达|shares?\s+(rise|fall|gain|drop|jump|slide|slump)|"
    r"stocks?\s+(rise|fall|gain|drop|jump|slide|slump)|premarket|after-hours|market movers?)",
    re.IGNORECASE,
)
MACRO_SINGLE_STOCK_MOVE_RE = re.compile(
    r"(股价|个股|股票|盘前|盘后|异动|领涨|领跌|涨超|跌超|涨逾|跌逾|大涨|大跌|跳涨|跳水|走高|走低|"
    r"上扬|下挫|收涨|收跌|一度涨|一度跌|shares?\s+(rise|fall|gain|drop|jump|slide|slump)|"
    r"stocks?\s+(rise|fall|gain|drop|jump|slide|slump)|premarket|after-hours|market movers?)",
    re.IGNORECASE,
)
OPENCLAW_CMD = Path.home() / ".local" / "share" / "pnpm" / "bin" / "openclaw.CMD"
OPENCLAW_NODE_ENTRY = Path.home() / ".local" / "share" / "pnpm" / "global" / "v11" / "3954-19f07607808" / "node_modules" / "openclaw" / "openclaw.mjs"
OPENCLAW_SESSIONS = Path.home() / ".openclaw" / "agents" / "main" / "sessions" / "sessions.json"
WEIXIN_ACCOUNTS_DIR = Path.home() / ".openclaw" / "openclaw-weixin" / "accounts"
WEIXIN_PLUGIN_PACKAGE = (
    Path.home()
    / ".openclaw"
    / "npm"
    / "projects"
    / "tencent-weixin-openclaw-weixin-7783ac86ba"
    / "node_modules"
    / "@tencent-weixin"
    / "openclaw-weixin"
    / "package.json"
)


def ts() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def iso_now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def load_env_file(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def llm_config() -> dict:
    load_env_file(ROOT / ".env.local")
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key:
        raise RuntimeError("DEEPSEEK_API_KEY is not set")
    base_url = os.environ.get("DEEPSEEK_BASE_URL", "").strip()
    if not base_url:
        api_url = os.environ.get("DEEPSEEK_API_URL", "").strip()
        base_url = api_url.rsplit("/chat/completions", 1)[0].rstrip("/") if api_url else "https://api.deepseek.com"
    return {
        "provider": "deepseek",
        "baseURL": base_url,
        "apiKey": key,
        "model": os.environ.get("DEEPSEEK_MODEL", "deepseek-chat").strip() or "deepseek-chat",
    }


def resolve_base(cfg: dict) -> str:
    base = str(cfg.get("baseURL") or "").rstrip("/")
    if not base.endswith(("/v1", "/v3", "/api/v3")):
        base = base + "/v1"
    return base


def deepseek_json(cfg: dict, payload: dict, timeout: int = 120) -> dict:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = Request(
        f"{resolve_base(cfg)}/chat/completions",
        data=data,
        headers={"Authorization": f"Bearer {cfg['apiKey']}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(req, timeout=timeout) as resp:
            text = resp.read().decode("utf-8", errors="replace")
            status = int(resp.status)
    except HTTPError as exc:
        text = exc.read().decode("utf-8", errors="replace")
        status = int(exc.code)
    if status != 200:
        raise RuntimeError(f"DeepSeek digest HTTP {status}: {text[:300]}")
    return json.loads(text)


def item_text(item: dict) -> str:
    return " ".join(
        str(item.get(key) or "")
        for key in ("zh", "title", "summary", "source")
    ).strip()


def is_macro_stock_move_noise(item: dict) -> bool:
    source = str(item.get("source") or "").strip()
    if source in MACRO_STOCK_MOVE_SOURCES:
        return True
    text = item_text(item).lower()
    if not text:
        return False
    if MACRO_ALWAYS_BLOCK_STOCK_MOVE_RE.search(text):
        return True
    if any(term in text for term in MACRO_ASSET_TERMS):
        return False
    return bool(MACRO_SINGLE_STOCK_MOVE_RE.search(text))


def digest_candidate_items(industry: dict) -> list[dict]:
    items = list(industry.get("items", []) or [])
    if industry.get("key") == "macro":
        items = [item for item in items if not is_macro_stock_move_noise(item)]
    return items[:DIGEST_CANDIDATE_LIMIT]


def call_digest_llm(cfg: dict, industry: dict) -> str:
    candidate_items = digest_candidate_items(industry)
    item_count = len(candidate_items)
    point_range = DIGEST_POINT_RANGE if item_count >= 6 else f"最多 {item_count} 条，每条候选资讯最多提炼 1 条"
    ctx = "\n".join(
        f"{idx}. [{item.get('time', '—')}] {item.get('source', '')}｜{item.get('zh') or item.get('title', '')}"
        for idx, item in enumerate(candidate_items, start=1)
    )
    macro_rule = (
        "财经 / 宏观板块禁止输出单一个股涨跌、股价异动、盘前盘后、领涨领跌等行情噪声；"
        "只保留指数、利率、汇率、大宗商品、政策、经济数据、系统性金融风险和跨市场信息。"
        if industry.get("key") == "macro" else ""
    )
    prompt = (
        f"以下是「{industry['name']}」赛道近期资讯。请提炼「今日要点」{point_range}："
        "每条一句话（≤40 字），只客观陈述重要事件 / 趋势，"
        "不推荐标的、不预测涨跌、不构成建议。"
        f"{macro_rule}"
        "每条末尾必须保留该资讯对应的时间，格式为「- 内容 · MM-DD HH:MM」；"
        "如果来源时间为「—」，则末尾写「· 时间未知」。"
        "必须按时间倒序输出，最新消息排在最上面。"
        "直接用「- 」列点，不要多余前后缀。\n\n"
        f"{ctx}"
    )
    payload = {
        "model": cfg["model"],
        "messages": [
            {"role": "system", "content": "你是投研资讯摘要助手，只做客观信息提炼。"},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.3,
    }
    digest = (deepseek_json(cfg, payload, timeout=120)["choices"][0]["message"].get("content") or "").strip()
    return filter_digest_points(industry, sort_digest_points(digest))


def digest_point_sort_value(line: str) -> int:
    match = re.search(r"·\s*(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s*$", line)
    if not match:
        return 0
    month, day, hour, minute = (int(part) for part in match.groups())
    return (((month * 32 + day) * 24 + hour) * 60 + minute)


def sort_digest_points(digest: str) -> str:
    lines = [line.strip() for line in str(digest or "").splitlines() if line.strip()]
    bullet_lines = [line for line in lines if line.startswith(("-", "•"))]
    if not bullet_lines:
        return digest.strip()
    sorted_lines = sorted(
        bullet_lines,
        key=lambda line: digest_point_sort_value(line),
        reverse=True,
    )
    extras = [line for line in lines if line not in bullet_lines]
    return "\n".join([*sorted_lines, *extras]).strip()


def filter_digest_points(industry: dict, digest: str) -> str:
    if industry.get("key") != "macro":
        return digest.strip()
    lines = [line.strip() for line in str(digest or "").splitlines() if line.strip()]
    filtered = [
        line for line in lines
        if not line.startswith(("-", "•")) or not is_macro_stock_move_noise({"title": line})
    ]
    return "\n".join(filtered).strip()


def digest_hash(text: str) -> str:
    return hashlib.sha256(text.strip().encode("utf-8")).hexdigest()


def load_state() -> dict:
    try:
        state = json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        state = {}
    if not isinstance(state.get("sent_hashes"), dict):
        state["sent_hashes"] = {}
    if not isinstance(state.get("push_queue"), dict):
        state["push_queue"] = {}
    if not isinstance(state.get("last_send_status"), dict):
        state["last_send_status"] = {}
    return state


def save_state(state: dict) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(STATE_FILE)


def source_message_id_for(industry: dict, generated_at: str) -> str:
    note_date = (generated_at or "")[:10] or date.today().isoformat()
    return f"ai-research:investment-news-digest:{industry['key']}:{note_date}"


def push_message_id_for(industry: dict, generated_at: str) -> str:
    note_date = (generated_at or "")[:10] or date.today().isoformat()
    stamp = re.sub(r"[^0-9]", "", generated_at or "") or datetime.now().strftime("%Y%m%d%H%M%S")
    return f"ai-research:investment-news-push:{industry['key']}:{note_date}:{stamp}"


def source_item_payload(item: dict) -> dict:
    return {
        "title": str(item.get("title") or ""),
        "zh": str(item.get("zh") or ""),
        "url": str(item.get("url") or ""),
        "time": str(item.get("time") or ""),
        "source": str(item.get("source") or ""),
        "summary": str(item.get("summary") or ""),
    }


def source_item_key(item: dict) -> str:
    payload = source_item_payload(item)
    if payload["url"]:
        return f"url:{payload['url']}"
    title = payload["zh"] or payload["title"]
    return f"text:{payload['source']}|{payload['time']}|{title}".lower()


def source_item_sort_value(item: dict) -> int:
    match = re.match(r"^(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$", str(item.get("time") or ""))
    if not match:
        return 0
    month, day, hour, minute = (int(part) for part in match.groups())
    return (((month * 32 + day) * 24 + hour) * 60 + minute)


def existing_investment_digest(source_key: str) -> dict | None:
    with app_main.get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM investment_news_digests WHERE source_key = ?",
            (source_key,),
        ).fetchone()
        if not row:
            return None
        result = dict(row)
        result["source_items"] = app_main.json_list(result.pop("source_items_json", "[]"))
        result["metadata"] = app_main.json_object(result.pop("metadata_json", "{}"))
        return result


def merge_source_items(*item_groups: list[dict]) -> list[dict]:
    merged: list[dict] = []
    seen: set[str] = set()
    for group in item_groups:
        for item in group:
            payload = source_item_payload(item)
            key = source_item_key(payload)
            if key in seen:
                continue
            seen.add(key)
            merged.append(payload)
    return sorted(merged, key=source_item_sort_value, reverse=True)


def new_source_items(industry: dict, existing_digest: dict | None) -> list[dict]:
    current_items = [source_item_payload(item) for item in digest_candidate_items(industry)]
    if not existing_digest:
        return current_items
    existing_items = existing_digest.get("source_items") if isinstance(existing_digest.get("source_items"), list) else []
    if not existing_items:
        return []
    seen = {source_item_key(item) for item in existing_items if isinstance(item, dict)}
    return [item for item in current_items if source_item_key(item) not in seen]


def investment_digest_payload(industry: dict, digest: str, generated_at: str) -> tuple[str, dict]:
    digest_date = (generated_at or "")[:10] or date.today().isoformat()
    key = industry["key"]
    title = industry["name"]
    source_items = [source_item_payload(item) for item in digest_candidate_items(industry)]
    source_key = source_message_id_for(industry, generated_at)
    payload = {
        "source_key": source_key,
        "industry_key": key,
        "industry_name": title,
        "digest_date": digest_date,
        "generated_at": generated_at or digest_date,
        "digest_text": digest,
        "source_items": source_items,
        "metadata": {"source_app": "AI Research", "source_section": "Investment News", "auto_sync": True},
    }
    return source_key, payload


def upsert_investment_digest(payload: dict, existing_digest: dict | None, append_digest: str, generated_at: str) -> dict:
    existing_items = (
        existing_digest.get("source_items")
        if existing_digest and isinstance(existing_digest.get("source_items"), list)
        else []
    )
    payload_items = payload.get("source_items") if isinstance(payload.get("source_items"), list) else []
    merged_items = merge_source_items(existing_items, payload_items)
    current_text = str(existing_digest.get("digest_text") or "").rstrip() if existing_digest else ""
    next_text = current_text
    if append_digest.strip():
        next_text = (
            f"{current_text}\n\n增量更新：{generated_at}\n\n{append_digest.strip()}"
            if current_text else append_digest.strip()
        )
    source_key = str(payload["source_key"])
    digest_id = f"investment-digest:{hashlib.sha256(source_key.encode('utf-8')).hexdigest()[:20]}"
    metadata = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}
    with app_main.get_connection() as conn:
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
                payload.get("industry_key") or "",
                payload.get("industry_name") or "",
                payload.get("digest_date") or date.today().isoformat(),
                generated_at,
                next_text,
                json.dumps(merged_items, ensure_ascii=False),
                json.dumps(metadata, ensure_ascii=False),
            ),
        )
    return existing_investment_digest(source_key) or {"id": digest_id, **payload, "source_items": merged_items}


def openclaw_target() -> dict:
    channel = os.environ.get("OPENCLAW_WEIXIN_CHANNEL", "openclaw-weixin")
    account = os.environ.get("OPENCLAW_WEIXIN_ACCOUNT", "")
    target = os.environ.get("OPENCLAW_WEIXIN_TARGET", "")
    try:
        data = json.loads(OPENCLAW_SESSIONS.read_text(encoding="utf-8"))
        candidates = []
        for value in data.values() if isinstance(data, dict) else []:
            if not isinstance(value, dict):
                continue
            if value.get("lastTo") and value.get("lastAccountId"):
                candidates.append(value)
        candidates.sort(key=lambda x: int(x.get("endedAt") or x.get("updatedAt") or x.get("startedAt") or 0), reverse=True)
        if candidates:
            latest = candidates[0]
            account = account or latest.get("lastAccountId", "")
            target = target or latest.get("lastTo", "")
            channel = channel or latest.get("lastChannel", "openclaw-weixin")
    except (FileNotFoundError, json.JSONDecodeError):
        pass
    if not account or not target:
        raise RuntimeError("OpenClaw Weixin account/target not found")
    return {"channel": channel, "account": account, "target": target}


def weixin_client_version(version: str) -> int:
    parts = []
    for part in str(version or "0.0.0").split(".")[:3]:
        try:
            parts.append(int(part))
        except ValueError:
            parts.append(0)
    while len(parts) < 3:
        parts.append(0)
    major, minor, patch = parts[:3]
    return ((major & 0xFF) << 16) | ((minor & 0xFF) << 8) | (patch & 0xFF)


def load_weixin_plugin_meta() -> dict:
    try:
        data = json.loads(WEIXIN_PLUGIN_PACKAGE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        data = {}
    version = str(data.get("version") or "0.0.0")
    return {
        "appid": str(data.get("ilink_appid") or "bot"),
        "version": version,
        "client_version": str(weixin_client_version(version)),
    }


def load_direct_weixin_context(account_id: str, target: str, require_context_token: bool = True) -> dict:
    account_path = WEIXIN_ACCOUNTS_DIR / f"{account_id}.json"
    tokens_path = WEIXIN_ACCOUNTS_DIR / f"{account_id}.context-tokens.json"
    account = json.loads(account_path.read_text(encoding="utf-8"))
    try:
        tokens = json.loads(tokens_path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        tokens = {}
    context_token = tokens.get(target)
    if require_context_token and not context_token:
        raise RuntimeError("Weixin context token not found for target")
    token = str(account.get("token") or "").strip()
    if not token:
        raise RuntimeError("Weixin account token not found")
    return {
        "base_url": str(account.get("baseUrl") or "https://ilinkai.weixin.qq.com").rstrip("/"),
        "token": token,
        "context_token": context_token,
    }


def direct_send_weixin(
    text: str,
    target: dict,
    dry_run: bool = False,
    use_context_token: bool = True,
) -> dict:
    ctx = load_direct_weixin_context(
        target["account"],
        target["target"],
        require_context_token=use_context_token,
    )
    meta = load_weixin_plugin_meta()
    client_id = f"ai-research:{hashlib.sha1((text + iso_now()).encode('utf-8')).hexdigest()[:16]}"
    msg = {
        "from_user_id": "",
        "to_user_id": target["target"],
        "client_id": client_id,
        "message_type": 2,
        "message_state": 2,
        "item_list": [{"type": 1, "text_item": {"text": text}}],
    }
    if use_context_token and ctx.get("context_token"):
        msg["context_token"] = ctx["context_token"]
    body = {
        "msg": msg,
        "base_info": {
            "channel_version": meta["version"],
            "bot_agent": "OpenClaw",
        },
    }
    if dry_run:
        return {
            "ok": True,
            "dryRun": True,
            "messageId": client_id,
            "method": "direct-weixin",
            "contextToken": bool(msg.get("context_token")),
        }
    uin = int.from_bytes(os.urandom(4), "big")
    headers = {
        "Content-Type": "application/json",
        "AuthorizationType": "ilink_bot_token",
        "Authorization": f"Bearer {ctx['token']}",
        "X-WECHAT-UIN": base64.b64encode(str(uin).encode("utf-8")).decode("ascii"),
        "iLink-App-Id": meta["appid"],
        "iLink-App-ClientVersion": meta["client_version"],
    }
    req = Request(
        f"{ctx['base_url']}/ilink/bot/sendmessage",
        data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    with urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
    data = json.loads(raw or "{}")
    if data.get("ret") not in (None, 0):
        raise RuntimeError(
            f"direct sendMessage ret={data.get('ret')} errmsg={data.get('errmsg') or '(none)'} "
            f"contextToken={bool(msg.get('context_token'))}"
        )
    return {
        "ok": True,
        "messageId": client_id,
        "method": "direct-weixin",
        "contextToken": bool(msg.get("context_token")),
    }


def validate_wechat_digest_message(text: str) -> str:
    message = normalize_wechat_message(text)
    lines = [line.strip() for line in message.splitlines() if line.strip()]
    body_lines = [line for line in lines[1:] if line.startswith("- ")]
    if len(lines) < 2 or not body_lines:
        raise RuntimeError("blocked unsafe WeChat push: message has title but no bullet body")
    return message


def send_wechat(text: str, dry_run: bool = False) -> dict:
    target = openclaw_target()
    message = validate_wechat_digest_message(text)
    try:
        return direct_send_weixin(message, target, dry_run=dry_run, use_context_token=True)
    except Exception as exc:  # noqa: BLE001
        error = str(exc)
        if "direct sendMessage ret=-2" not in error:
            raise
        fallback = direct_send_weixin(message, target, dry_run=dry_run, use_context_token=False)
        fallback["contextTokenFallback"] = True
        return fallback


def restart_openclaw_gateway() -> dict:
    if not OPENCLAW_CMD.exists() and not OPENCLAW_NODE_ENTRY.exists():
        return {"ok": False, "error": f"OpenClaw CLI not found: {OPENCLAW_CMD}"}
    openclaw = ["node", str(OPENCLAW_NODE_ENTRY)] if OPENCLAW_NODE_ENTRY.exists() else [str(OPENCLAW_CMD)]
    proc = subprocess.run(
        [*openclaw, "gateway", "restart"],
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        timeout=60,
    )
    time.sleep(4)
    return {
        "ok": proc.returncode == 0,
        "stdout": proc.stdout.strip()[-800:],
        "stderr": proc.stderr.strip()[-800:],
    }


def is_login_required_error(error: str) -> bool:
    text = error.lower()
    return (
        "stale" in text
        or "token" in text
        or "ret=-2" in text
        or "unavailable for message actions" in text
        or "login" in text
    )


def is_direct_protocol_error(error: str) -> bool:
    return "direct sendMessage ret=" in error


def format_wechat_message(industry: dict, digest: str, generated_at: str) -> str:
    note_date = (generated_at or "")[:10] or date.today().isoformat()
    note_time = (generated_at or "")[11:16] if len(generated_at or "") >= 16 else datetime.now().strftime("%H:%M")
    note_time = note_time.replace(":", " : ")
    points = []
    for line in digest.splitlines():
        line = line.strip()
        if not line:
            continue
        points.append(line.lstrip("-• ").strip())
    if not points and digest.strip():
        points.append(digest.strip())
    body = "\n".join(f"- {point}" for point in points)
    return f"{industry['name']} · {note_date} · {note_time}\n{body}".strip()


def normalize_wechat_message(text: str) -> str:
    lines = str(text or "").strip().splitlines()
    if not lines:
        return ""
    lines[0] = re.sub(r"(\d{2}):(\d{2})\s*$", r"\1 : \2", lines[0])
    normalized = [lines[0].strip()]
    for line in lines[1:]:
        point = line.strip()
        if not point:
            continue
        if not point.startswith("- "):
            point = f"- {point.lstrip('-• ').strip()}"
        normalized.append(point)
    return "\n".join(normalized).strip()


def enqueue_push(state: dict, source_message_id: str, industry: dict, digest: str, generated_at: str) -> dict:
    queue = state.setdefault("push_queue", {})
    message = format_wechat_message(industry, digest, generated_at)
    h = digest_hash(f"{WECHAT_MESSAGE_VERSION}\n{message}")
    existing = queue.get(source_message_id) if isinstance(queue.get(source_message_id), dict) else {}
    now = iso_now()
    if existing.get("hash") == h and existing.get("status") == "sent":
        return existing
    item = {
        **existing,
        "key": source_message_id,
        "industry_key": industry.get("key", ""),
        "industry_name": industry.get("name", ""),
        "note_date": (generated_at or "")[:10] or date.today().isoformat(),
        "generated_at": generated_at,
        "message": message,
        "hash": h,
        "version": WECHAT_MESSAGE_VERSION,
        "status": "pending" if existing.get("hash") != h else existing.get("status", "pending"),
        "attempts": int(existing.get("attempts") or 0) if existing.get("hash") == h else 0,
        "last_error": existing.get("last_error", "") if existing.get("hash") == h else "",
        "created_at": existing.get("created_at") or now,
        "updated_at": now,
        "wechat_policy": "incremental",
    }
    queue[source_message_id] = item
    return item


def push_status_summary(state: dict) -> dict:
    queue = state.get("push_queue") if isinstance(state.get("push_queue"), dict) else {}
    items = sorted(queue.values(), key=lambda item: str(item.get("updated_at") or item.get("created_at") or ""), reverse=True)
    pending = [item for item in items if item.get("status") != "sent"]
    failed = [item for item in items if item.get("status") == "failed"]
    sent = [item for item in items if item.get("status") == "sent"]
    return {
        "last_run_at": state.get("last_run_at", ""),
        "last_generated_at": state.get("last_generated_at", ""),
        "last_send_status": state.get("last_send_status", {}),
        "send_cooldown_until": state.get("send_cooldown_until", ""),
        "pending_count": len(pending),
        "failed_count": len(failed),
        "sent_count": len(sent),
        "items": items[:12],
    }


def send_pending_pushes(
    state: dict,
    dry_run_send: bool = False,
    force: bool = False,
    resend_sent: bool = False,
) -> dict:
    queue = state.setdefault("push_queue", {})
    now_epoch = time.time()
    cooldown_until_epoch = float(state.get("send_cooldown_until_epoch") or 0)
    if cooldown_until_epoch > now_epoch and not force:
        return {
            "status": "paused",
            "reason": "send_cooldown",
            "send_cooldown_until": state.get("send_cooldown_until", ""),
            **push_status_summary(state),
        }

    results = []
    last_send_at = 0.0
    def send_order(pair: tuple[str, dict]) -> tuple[int, str]:
        item = pair[1]
        login_blocked = item.get("status") == "failed" and bool(item.get("requires_login"))
        return (1 if login_blocked else 0, str(item.get("created_at") or ""))

    for key, item in sorted(queue.items(), key=send_order):
        if not resend_sent and item.get("status") == "sent" and state["sent_hashes"].get(key) == item.get("hash"):
            continue
        message = normalize_wechat_message(str(item.get("message") or ""))
        if not message:
            continue
        if last_send_at and not dry_run_send:
            wait = SEND_SPACING_SECONDS - (time.time() - last_send_at)
            if wait > 0:
                time.sleep(wait)
        item["message"] = message
        item["last_attempt_at"] = iso_now()
        item["attempts"] = int(item.get("attempts") or 0) + 1
        try:
            sent = send_wechat(message, dry_run=dry_run_send)
        except Exception as first_exc:  # noqa: BLE001
            first_error = str(first_exc)
            gateway = {"ok": True, "skipped": True}
            if not is_direct_protocol_error(first_error):
                gateway = restart_openclaw_gateway()
            if not dry_run_send:
                time.sleep(SEND_RETRY_DELAY_SECONDS)
            try:
                sent = send_wechat(message, dry_run=dry_run_send)
            except Exception as second_exc:  # noqa: BLE001
                error = str(second_exc)
                if gateway and not gateway.get("ok"):
                    error = f"{error}\nGateway restart: {gateway.get('stderr') or gateway.get('stdout') or gateway.get('error')}"
                requires_login = is_login_required_error(error)
                item["status"] = "failed"
                item["last_error"] = error[:1000]
                item["requires_login"] = requires_login
                item["updated_at"] = iso_now()
                state["last_send_status"] = {
                    "ok": False,
                    "at": item["updated_at"],
                    "key": key,
                    "industry_name": item.get("industry_name", ""),
                    "error": item["last_error"],
                    "requires_login": requires_login,
                }
                if requires_login:
                    until = time.time() + SEND_COOLDOWN_SECONDS
                    state["send_cooldown_until_epoch"] = until
                    state["send_cooldown_until"] = datetime.fromtimestamp(until).isoformat(timespec="seconds")
                else:
                    state["send_cooldown_until_epoch"] = 0
                    state["send_cooldown_until"] = ""
                results.append({"key": key, "sent": False, "error": item["last_error"], "requires_login": requires_login})
                break
        item["status"] = "sent"
        item["last_error"] = ""
        item["requires_login"] = False
        item["last_sent_at"] = iso_now()
        item["updated_at"] = item["last_sent_at"]
        if not dry_run_send:
            state["sent_hashes"][key] = item.get("hash", "")
        state["last_send_status"] = {
            "ok": True,
            "at": item["last_sent_at"],
            "key": key,
            "industry_name": item.get("industry_name", ""),
            "requires_login": False,
        }
        state["send_cooldown_until_epoch"] = 0
        state["send_cooldown_until"] = ""
        last_send_at = time.time()
        results.append({"key": key, "sent": True, "dry_run_send": dry_run_send, "response": sent})

    return {"status": "done", "results": results, **push_status_summary(state)}


def run_once(send: bool = True, dry_run_send: bool = False) -> dict:
    cfg = llm_config()
    data = investment_news.fetch_radar(cfg)
    industries = {ind.get("key"): ind for ind in data.get("industries", [])}
    generated_at = data.get("generated_at") or ""
    state = load_state()
    results = []

    for key in TARGET_KEYS:
        industry = industries.get(key)
        candidate_items = digest_candidate_items(industry or {})
        if not industry or not candidate_items:
            results.append({"key": key, "status": "skipped", "reason": "no_items"})
            continue
        source_key = source_message_id_for(industry, generated_at)
        existing_digest = existing_investment_digest(source_key)
        incremental_items = new_source_items(industry, existing_digest)
        if existing_digest and not incremental_items:
            source_key, payload = investment_digest_payload(industry, "", generated_at)
            stored_digest = upsert_investment_digest(payload, existing_digest, "", generated_at)
            results.append({
                "key": key,
                "status": "unchanged",
                "reason": "no_new_items",
                "digest_id": stored_digest.get("id"),
            })
            continue

        digest_industry = industry if not existing_digest else {**industry, "items": incremental_items}
        digest = call_digest_llm(cfg, digest_industry)
        if not digest.strip():
            results.append({
                "key": key,
                "status": "skipped",
                "reason": "no_digest_after_filter",
            })
            continue
        source_key, payload = investment_digest_payload(digest_industry, digest, generated_at)
        stored_digest = upsert_investment_digest(payload, existing_digest, digest, generated_at)
        push_item = enqueue_push(state, push_message_id_for(industry, generated_at), digest_industry, digest, generated_at)
        results.append({
            "key": key,
            "status": "created" if not existing_digest else "appended",
            "new_items": len(incremental_items) if existing_digest else len(candidate_items),
            "digest_id": stored_digest.get("id"),
            "push_status": push_item.get("status", "pending"),
        })

    state["last_run_at"] = datetime.now().isoformat(timespec="seconds")
    state["last_generated_at"] = generated_at
    push_result = send_pending_pushes(state, dry_run_send=dry_run_send) if send else push_status_summary(state)
    save_state(state)
    return {"generated_at": generated_at, "results": results, "push": push_result}


def run_send_pending(dry_run_send: bool = False, force: bool = False, resend_sent: bool = False) -> dict:
    state = load_state()
    result = send_pending_pushes(state, dry_run_send=dry_run_send, force=force, resend_sent=resend_sent)
    save_state(state)
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Auto-sync Investment News digests to notes and WeChat.")
    parser.add_argument("--interval", type=int, default=1800, help="seconds between runs")
    parser.add_argument("--once", action="store_true", help="run once and exit")
    parser.add_argument("--no-wechat", action="store_true", help="update notes only")
    parser.add_argument("--dry-run-wechat", action="store_true", help="build OpenClaw payload but do not send")
    parser.add_argument("--send-pending-only", action="store_true", help="only send queued Investment News messages")
    parser.add_argument("--force-send", action="store_true", help="ignore send cooldown for queued messages")
    parser.add_argument("--resend-sent", action="store_true", help="also resend already sent queued messages")
    parser.add_argument("--status", action="store_true", help="print push queue status and exit")
    args = parser.parse_args()

    if args.status:
        print(json.dumps(push_status_summary(load_state()), ensure_ascii=False), flush=True)
        return 0
    if args.send_pending_only:
        print(json.dumps(run_send_pending(
            dry_run_send=args.dry_run_wechat,
            force=args.force_send,
            resend_sent=args.resend_sent,
        ), ensure_ascii=False), flush=True)
        return 0

    interval = max(300, args.interval)
    print(f"[{ts()}] investment-news auto sync started; interval={interval}s", flush=True)
    while True:
        try:
            result = run_once(send=not args.no_wechat, dry_run_send=args.dry_run_wechat)
            print(f"[{ts()}] {json.dumps(result, ensure_ascii=False)}", flush=True)
        except Exception as exc:  # noqa: BLE001
            print(f"[{ts()}] auto sync error: {exc}", flush=True)
        if args.once:
            break
        time.sleep(interval)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
