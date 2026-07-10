"""Investment News 资讯雷达数据层。

抓 12 赛道 108 个公开 RSS 源 → 合规过滤（赌/预测市场/加密/色情）+ 最近 N 天
+ 按赛道分组、时间倒序。纯标准库 + 线程池，零 key、零个股字段。

AI「今日要点」不在此模块。本模块只抓取、过滤、翻译标题并缓存客观资讯。
"""

from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOURCES_FILE = os.path.join(ROOT, "config", "investment_news_sources.json")
CACHE_DIR = os.path.join(ROOT, "data", "investment_news_cache")
CACHE_FILE = os.path.join(CACHE_DIR, "radar.json")
TRANSLATE_CACHE_FILE = os.path.join(CACHE_DIR, "title_zh_deepseek.json")

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")
BEIJING = timezone(timedelta(hours=8))
_CJK_RE = re.compile(r"[\u3400-\u9fff]")


def _strip_html(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s or "")).strip()


def _local(tag: str) -> str:
    return tag.split("}")[-1]


def _parse_dt(s: str):
    if not s:
        return None
    try:
        dt = parsedate_to_datetime(s)
    except Exception:
        try:
            dt = datetime.fromisoformat(s.strip().replace("Z", "+00:00"))
        except Exception:
            return None
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _fetch_source(src: dict, per: int, cutoff, redline: list[str]):
    """抓单个 RSS 源；返回 items 列表，出错返回 None。"""
    try:
        req = urllib.request.Request(src["url"], headers={
            "User-Agent": UA,
            "Accept": "application/rss+xml,application/atom+xml,application/xml,text/xml,*/*",
        })
        with urllib.request.urlopen(req, timeout=14) as r:
            raw = r.read()
        root = ET.fromstring(raw)
        out = []
        for n in [e for e in root.iter() if _local(e.tag) in ("item", "entry")]:
            if len(out) >= per:
                break
            d = {"title": "", "url": "", "time": "", "ts": 0, "summary": "", "source": src["name"]}
            rawtime = ""
            for c in n:
                t = _local(c.tag)
                if t == "title" and not d["title"]:
                    d["title"] = (c.text or "").strip()
                elif t == "link" and not d["url"]:
                    d["url"] = c.get("href") or (c.text or "").strip()
                elif t in ("pubDate", "published", "updated", "date") and not rawtime:
                    rawtime = (c.text or "").strip()
                elif t in ("description", "summary", "content") and not d["summary"]:
                    d["summary"] = _strip_html(c.text or "")[:160]
            if not d["title"]:
                continue
            blob = (d["title"] + " " + d["summary"]).lower()
            if any(k in blob for k in redline):  # 合规红线过滤
                continue
            dt = _parse_dt(rawtime)
            if dt is not None:
                if cutoff and dt < cutoff:
                    continue
                d["time"] = dt.astimezone(BEIJING).strftime("%m-%d %H:%M")
                d["ts"] = int(dt.timestamp())
            else:
                d["time"] = "—"
            out.append(d)
        return out
    except Exception:
        return None


def _load_translate_cache() -> dict[str, str]:
    try:
        with open(TRANSLATE_CACHE_FILE, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _save_translate_cache(cache: dict[str, str]) -> None:
    os.makedirs(CACHE_DIR, exist_ok=True)
    tmp = TRANSLATE_CACHE_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(cache, f, ensure_ascii=False)
    os.replace(tmp, TRANSLATE_CACHE_FILE)


def _needs_translation(title: str) -> bool:
    """Translate non-Chinese RSS titles; keep Chinese titles untouched."""
    if not title:
        return False
    return len(_CJK_RE.findall(title)) < max(2, len(title) // 8)


def _resolve_llm_base(cfg: dict) -> str:
    base = str(cfg.get("baseURL") or "").rstrip("/")
    if not base.endswith(("/v1", "/v3", "/api/v3")):
        base = base + "/v1"
    return base


def _extract_json_array(text: str) -> list:
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"\[[\s\S]*\]", text)
        if not m:
            return []
        try:
            data = json.loads(m.group(0))
        except json.JSONDecodeError:
            return []
    return data if isinstance(data, list) else []


def _post_json(url: str, payload: dict, headers: dict[str, str], timeout: int = 90) -> tuple[int, str]:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={**headers, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return int(resp.status), resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        return int(exc.code), exc.read().decode("utf-8", errors="replace")


def _deepseek_translate_batch(titles: list[str], cfg: dict) -> dict[str, str]:
    """Translate a batch of RSS titles with the user's DeepSeek-compatible API config."""
    if not titles:
        return {}
    prompt = (
        "把下面的投资/科技新闻标题翻译成简体中文。要求：\n"
        "1. 保留公司名、产品名、股票代码、版本号和专有名词；\n"
        "2. 只输出 JSON 对象，格式为 {\"items\":[{\"title\": 原文, \"zh\": 中文标题}]}；\n"
        "3. 不要输出 Markdown，不要解释。\n\n"
        f"{json.dumps(titles, ensure_ascii=False)}"
    )
    payload = {
        "model": cfg.get("model") or "deepseek-chat",
        "messages": [
            {"role": "system", "content": "你是专业财经新闻标题翻译器，只输出严格 JSON。"},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.1,
    }
    status, text = _post_json(
        f"{_resolve_llm_base(cfg)}/chat/completions",
        payload,
        headers={"Authorization": f"Bearer {cfg['apiKey']}"},
        timeout=90,
    )
    if status != 200:
        raise RuntimeError(f"DeepSeek 翻译 HTTP {status}: {text[:300]}")
    content = json.loads(text)["choices"][0]["message"].get("content") or ""
    try:
        data = json.loads(content)
        if isinstance(data, dict):
            rows = data.get("items") or data.get("translations") or data.get("data") or []
        else:
            rows = data
    except json.JSONDecodeError:
        rows = _extract_json_array(content)

    out: dict[str, str] = {}
    for idx, row in enumerate(rows if isinstance(rows, list) else []):
        if isinstance(row, dict):
            title = str(row.get("title") or row.get("source") or "").strip()
            zh = str(row.get("zh") or row.get("translation") or "").strip()
        elif isinstance(row, str):
            title = titles[idx] if idx < len(titles) else ""
            zh = row.strip()
        else:
            title, zh = "", ""
        if title and zh:
            if title in titles:
                out[title] = zh
            elif idx < len(titles):
                out[titles[idx]] = zh
    return out


def _attach_zh_titles(industries: list[dict], llm: dict | None = None) -> None:
    """Populate item.zh so the UI shows Chinese titles while preserving originals."""
    cache = _load_translate_cache()
    titles = []
    for ind in industries:
        for item in ind.get("items", []):
            title = item.get("title", "")
            if not title:
                continue
            if not _needs_translation(title):
                cache.setdefault(title, title)
            elif title not in cache:
                titles.append(title)

    if titles and llm and llm.get("apiKey") and llm.get("baseURL"):
        for i in range(0, len(titles), 30):
            batch = titles[i:i + 30]
            try:
                cache.update(_deepseek_translate_batch(batch, llm))
            except Exception:
                for title in batch:
                    cache.setdefault(title, title)
        for title in titles:
            cache.setdefault(title, title)
        _save_translate_cache(cache)

    for ind in industries:
        for item in ind.get("items", []):
            title = item.get("title", "")
            item["zh"] = cache.get(title, title)


def fetch_radar(llm: dict | None = None) -> dict:
    """抓全部源，返回 12 赛道数据并落盘缓存。"""
    cfg = json.load(open(SOURCES_FILE, encoding="utf-8"))
    days = cfg.get("fetch", {}).get("recent_days", 7)
    per = cfg.get("fetch", {}).get("per_source", 6)
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    redline = [k.lower() for k in cfg.get("redline_keywords", [])]

    byhint: dict[str, list] = {}
    for s in cfg["sources"]:
        byhint.setdefault(s["hint"], []).append(s)

    industries, tasks = [], []
    for i, ind in enumerate(cfg["industries"]):
        pool = byhint.get(ind["key"], [])
        industries.append({"key": ind["key"], "name": ind["name"], "accent": ind["accent"], "total": len(pool), "items": []})
        for s in pool:
            tasks.append((i, s))

    with ThreadPoolExecutor(max_workers=40) as ex:
        results = list(ex.map(lambda t: (t[0], _fetch_source(t[1], per, cutoff, redline)), tasks))

    failed = 0
    for idx, items in results:
        if items is None:
            failed += 1
            continue
        industries[idx]["items"].extend(items)
    for ind in industries:
        ind["items"].sort(key=lambda x: x.get("ts", 0), reverse=True)
    _attach_zh_titles(industries, llm)

    data = {
        "generated_at": datetime.now(BEIJING).strftime("%Y-%m-%d %H:%M"),
        "recent_days": days,
        "industries": industries,
        "stats": {"industries": len(cfg["industries"]), "total_sources": len(cfg["sources"]), "failed_sources": failed},
    }
    os.makedirs(CACHE_DIR, exist_ok=True)
    tmp = CACHE_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, CACHE_FILE)  # 原子改名，防两次并发刷新交错写坏缓存
    return data


def load_cache():
    try:
        with open(CACHE_FILE, encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def skeleton() -> dict:
    """无缓存时返回赛道骨架（空 items），前端提示点刷新。"""
    cfg = json.load(open(SOURCES_FILE, encoding="utf-8"))
    byhint: dict[str, int] = {}
    for s in cfg["sources"]:
        byhint[s["hint"]] = byhint.get(s["hint"], 0) + 1
    return {
        "generated_at": None,
        "recent_days": cfg.get("fetch", {}).get("recent_days", 7),
        "industries": [{"key": i["key"], "name": i["name"], "accent": i["accent"], "total": byhint.get(i["key"], 0), "items": []} for i in cfg["industries"]],
        "stats": {"industries": len(cfg["industries"]), "total_sources": len(cfg["sources"])},
    }


def get_radar(force: bool = False) -> dict:
    if force:
        return fetch_radar()
    return load_cache() or skeleton()
