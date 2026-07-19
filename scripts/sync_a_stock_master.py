from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import re
import sqlite3
import time
import unicodedata
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

try:
    from pypinyin import Style, pinyin
except ImportError:  # pragma: no cover - optional local dependency
    Style = None
    pinyin = None


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"
SOURCE = "eastmoney_push2_clist"
CORPORATE_ACTION_PREFIX_RE = re.compile(r"^(?:XD|XR|DR)", re.IGNORECASE)


PINYIN_BOUNDARIES = [
    (-20319, "a"),
    (-20283, "b"),
    (-19775, "c"),
    (-19218, "d"),
    (-18710, "e"),
    (-18526, "f"),
    (-18239, "g"),
    (-17922, "h"),
    (-17417, "j"),
    (-16474, "k"),
    (-16212, "l"),
    (-15640, "m"),
    (-15165, "n"),
    (-14922, "o"),
    (-14914, "p"),
    (-14630, "q"),
    (-14149, "r"),
    (-14090, "s"),
    (-13318, "t"),
    (-12838, "w"),
    (-12556, "x"),
    (-11847, "y"),
    (-11055, "z"),
]

CJK_INITIAL_OVERRIDES = {
    "昊": "h",
    "钽": "t",
    "钰": "y",
}


def chinese_initial(char: str) -> str:
    if char.isascii():
        return char.lower() if char.isalnum() else ""
    if char in CJK_INITIAL_OVERRIDES:
        return CJK_INITIAL_OVERRIDES[char]
    try:
        head, tail = char.encode("gb2312")
    except UnicodeEncodeError:
        return ""
    code = head * 256 + tail - 65536
    result = ""
    for boundary, initial in PINYIN_BOUNDARIES:
        if code >= boundary:
            result = initial
        else:
            break
    return result


def initials(text: str) -> str:
    return "".join(chinese_initial(char) for char in unicodedata.normalize("NFKC", text))


def pinyin_initial_aliases(text: str, max_aliases: int = 64) -> list[str]:
    normalized = unicodedata.normalize("NFKC", text)
    aliases = {initials(normalized)}
    if pinyin is None or Style is None:
        return sorted(alias for alias in aliases if alias)

    groups = []
    for item in pinyin(normalized, style=Style.FIRST_LETTER, heteronym=True, strict=False, errors=lambda chars: list(chars)):
        choices = []
        for value in item:
            first = chinese_initial(str(value)[0]) if value else ""
            if first:
                choices.append(first)
        groups.append(sorted(set(choices)) or [""])

    variants = [""]
    for group in groups:
        variants = [prefix + initial for prefix in variants for initial in group]
        if len(variants) > max_aliases:
            variants = variants[:max_aliases]
    aliases.update(alias for alias in variants if alias)
    return sorted(aliases)


def exchange_from_market(market: int | str, code: str) -> str:
    market_text = str(market)
    if code.startswith(("4", "8", "920")):
        return "BJ"
    if market_text == "1" or code.startswith(("5", "6", "9")):
        return "SH"
    return "SZ"


def board_from_code(code: str) -> str:
    if code.startswith("688"):
        return "科创板"
    if code.startswith(("300", "301", "302")):
        return "创业板"
    if code.startswith(("430", "8", "920")):
        return "北交所"
    if code.startswith("6"):
        return "沪市主板"
    if code.startswith(("000", "001", "002", "003")):
        return "深市主板"
    return ""


def has_corporate_action_prefix(name: str) -> bool:
    return bool(CORPORATE_ACTION_PREFIX_RE.match(str(name or "").strip()))


def fetch_json(url: str, timeout: int = 30, retries: int = 4) -> dict:
    last_error: Exception | None = None
    for attempt in range(retries):
        request = Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0",
                "Accept": "application/json, text/plain, */*",
                "Referer": "https://quote.eastmoney.com/",
                "Connection": "close",
            },
        )
        try:
            with urlopen(request, timeout=timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except Exception as exc:
            last_error = exc
            if attempt + 1 < retries:
                time.sleep(0.5 * (attempt + 1))
    if last_error:
        raise last_error
    return {}


def fetch_canonical_name(stock: dict) -> str:
    code = str(stock.get("code") or "").strip()
    exchange = str(stock.get("exchange") or "").upper()
    if not code:
        return ""
    secid = f"{'1' if exchange == 'SH' else '0'}.{code}"
    url = f"https://push2.eastmoney.com/api/qt/stock/get?{urlencode({'secid': secid, 'fields': 'f57,f58'})}"
    try:
        payload = fetch_json(url, timeout=15)
    except Exception:
        return ""
    name = str((payload.get("data") or {}).get("f58") or "").strip()
    return name if name and not has_corporate_action_prefix(name) else ""


def finalize_stock_names(stocks: list[dict]) -> list[dict]:
    temporary = [stock for stock in stocks if has_corporate_action_prefix(stock.get("quote_name", ""))]
    canonical_by_ticker: dict[str, str] = {}
    if temporary:
        with ThreadPoolExecutor(max_workers=8) as executor:
            future_by_ticker = {executor.submit(fetch_canonical_name, stock): stock["ticker"] for stock in temporary}
            for future in as_completed(future_by_ticker):
                ticker = future_by_ticker[future]
                try:
                    canonical_by_ticker[ticker] = future.result()
                except Exception:
                    canonical_by_ticker[ticker] = ""

    for stock in stocks:
        quote_name = str(stock.get("quote_name") or "").strip()
        canonical_name = canonical_by_ticker.get(stock["ticker"], "") or quote_name
        if has_corporate_action_prefix(canonical_name):
            canonical_name = CORPORATE_ACTION_PREFIX_RE.sub("", canonical_name, count=1).strip()
        pinyin_initials = initials(canonical_name)
        pinyin_aliases = " ".join(pinyin_initial_aliases(canonical_name))
        stock.update(
            {
                "name": canonical_name,
                "pinyin_initials": pinyin_initials,
                "pinyin_aliases": pinyin_aliases,
                "search_text": (
                    f"{stock['ticker']} {stock['code']} {canonical_name} {quote_name} "
                    f"{pinyin_initials} {pinyin_aliases} {stock['industry']}"
                ).lower(),
            }
        )
    return stocks


def fetch_page(page: int, size: int = 100) -> list[dict]:
    params = {
        "pn": page,
        "pz": size,
        "po": 1,
        "np": 1,
        "ut": "bd1d9ddb04089700cf9c27f6f7426281",
        "fltt": 2,
        "invt": 2,
        "fid": "f3",
        "fs": "m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048",
        "fields": "f12,f13,f14,f100",
    }
    url = f"https://push2delay.eastmoney.com/api/qt/clist/get?{urlencode(params)}"
    payload = fetch_json(url)
    return payload.get("data", {}).get("diff", []) or []


def fetch_stocks() -> list[dict]:
    stocks = []
    page = 1
    seen_codes = set()
    while True:
        rows = fetch_page(page)
        if not rows:
            break
        page += 1
        before = len(seen_codes)
        for row in rows:
            code = str(row.get("f12") or "").strip()
            name = str(row.get("f14") or "").strip()
            if len(code) != 6 or not name or code in seen_codes:
                continue
            if "退" in name or name.upper().startswith("PT"):
                continue
            seen_codes.add(code)
            exchange = exchange_from_market(row.get("f13"), code)
            ticker = f"{exchange}{code}"
            industry = str(row.get("f100") or "").strip()
            stocks.append(
                {
                    "ticker": ticker,
                    "code": code,
                    "name": name,
                    "quote_name": name,
                    "exchange": exchange,
                    "market": "A股",
                    "board": board_from_code(code),
                    "industry": industry,
                    "pinyin_initials": "",
                    "pinyin_aliases": "",
                    "search_text": "",
                    "source": SOURCE,
                }
            )
        if len(seen_codes) == before:
            break
        if len(rows) < 100:
            break
        time.sleep(0.08)
    return finalize_stock_names(stocks)


def ensure_schema(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS stock_master (
          ticker TEXT PRIMARY KEY,
          code TEXT NOT NULL,
          name TEXT NOT NULL,
          exchange TEXT NOT NULL,
          market TEXT NOT NULL DEFAULT 'A股',
          board TEXT NOT NULL DEFAULT '',
          industry TEXT NOT NULL DEFAULT '',
          pinyin_initials TEXT NOT NULL DEFAULT '',
          pinyin_aliases TEXT NOT NULL DEFAULT '',
          search_text TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    existing_columns = {row[1] for row in conn.execute("PRAGMA table_info(stock_master)")}
    if "pinyin_aliases" not in existing_columns:
        conn.execute("ALTER TABLE stock_master ADD COLUMN pinyin_aliases TEXT NOT NULL DEFAULT ''")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_stock_master_code ON stock_master(code)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_stock_master_name ON stock_master(name)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_stock_master_initials ON stock_master(pinyin_initials)")


def repair_prefixed_company_names(conn: sqlite3.Connection, stocks: list[dict]) -> int:
    tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    if "graph_nodes" not in tables or "entity_profiles" not in tables:
        return 0
    stock_by_ticker = {str(stock["ticker"]).upper(): stock for stock in stocks}
    repaired = 0
    profile_names: dict[str, str] = {}
    for profile_id, label, metadata_json in conn.execute(
        "SELECT id, label, metadata_json FROM entity_profiles WHERE entity_type = 'company'"
    ).fetchall():
        try:
            metadata = json.loads(metadata_json or "{}")
        except json.JSONDecodeError:
            metadata = {}
        ticker = str(metadata.get("ticker") or "").upper()
        stock = stock_by_ticker.get(ticker)
        if not stock or not has_corporate_action_prefix(label):
            continue
        metadata.update(
            {
                "pinyin_initials": stock["pinyin_initials"],
                "pinyin_aliases": stock["pinyin_aliases"],
            }
        )
        conn.execute(
            "UPDATE entity_profiles SET label = ?, metadata_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (stock["name"], json.dumps(metadata, ensure_ascii=False), profile_id),
        )
        profile_names[str(profile_id)] = stock["name"]
        repaired += 1

    for node_id, label, metadata_json in conn.execute(
        "SELECT id, label, metadata_json FROM graph_nodes WHERE type = 'company'"
    ).fetchall():
        if not has_corporate_action_prefix(label):
            continue
        try:
            metadata = json.loads(metadata_json or "{}")
        except json.JSONDecodeError:
            metadata = {}
        ticker = str(metadata.get("ticker") or "").upper()
        stock = stock_by_ticker.get(ticker)
        canonical_name = stock["name"] if stock else profile_names.get(str(metadata.get("entity_id") or ""), "")
        if not canonical_name:
            continue
        if stock:
            metadata.update(
                {
                    "pinyin_initials": stock["pinyin_initials"],
                    "pinyin_aliases": stock["pinyin_aliases"],
                }
            )
        conn.execute(
            "UPDATE graph_nodes SET label = ?, metadata_json = ? WHERE id = ?",
            (canonical_name, json.dumps(metadata, ensure_ascii=False), node_id),
        )
        repaired += 1
    return repaired


def save(stocks: list[dict]) -> None:
    now = time.strftime("%Y-%m-%d %H:%M:%S")
    with sqlite3.connect(DB_PATH) as conn:
        ensure_schema(conn)
        conn.execute("DELETE FROM stock_master WHERE source = ?", (SOURCE,))
        conn.executemany(
            """
            INSERT INTO stock_master (
              ticker, code, name, exchange, market, board, industry,
              pinyin_initials, pinyin_aliases, search_text, source, updated_at
            )
            VALUES (
              :ticker, :code, :name, :exchange, :market, :board, :industry,
              :pinyin_initials, :pinyin_aliases, :search_text, :source, :updated_at
            )
            ON CONFLICT(ticker) DO UPDATE SET
              code = excluded.code,
              name = excluded.name,
              exchange = excluded.exchange,
              market = excluded.market,
              board = excluded.board,
              industry = excluded.industry,
              pinyin_initials = excluded.pinyin_initials,
              pinyin_aliases = excluded.pinyin_aliases,
              search_text = excluded.search_text,
              source = excluded.source,
              updated_at = excluded.updated_at
            """,
            [{**stock, "updated_at": now} for stock in stocks],
        )
        repair_prefixed_company_names(conn, stocks)


def main() -> int:
    stocks = fetch_stocks()
    if not stocks:
        raise SystemExit("未获取到 A 股股票列表")
    save(stocks)
    print(f"synced {len(stocks)} A-share stocks into {DB_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
