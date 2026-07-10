from __future__ import annotations

import argparse
import email.utils
import hashlib
import html
import json
from datetime import datetime, timezone
from pathlib import Path
import re
import sqlite3
from typing import Any
from urllib.error import URLError
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"
SOURCES_PATH = ROOT / "config" / "sources.json"
CHAINS_PATH = ROOT / "config" / "chains.json"


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def normalize_space(value: str | None) -> str:
    return re.sub(r"\s+", " ", value or "").strip()


def strip_html(value: str) -> str:
    text = re.sub(r"<[^>]+>", " ", value)
    return normalize_space(html.unescape(text))


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def child_text(element: ET.Element, names: set[str]) -> str:
    for child in element:
        if local_name(child.tag) in names:
            return normalize_space("".join(child.itertext()))
    return ""


def child_attr(element: ET.Element, name: str, attr: str) -> str:
    for child in element:
        if local_name(child.tag) == name:
            return normalize_space(child.attrib.get(attr))
    return ""


def normalize_date(value: str) -> str:
    if not value:
        return ""
    try:
        parsed = email.utils.parsedate_to_datetime(value)
    except (TypeError, ValueError, IndexError):
        return value
    if parsed:
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).replace(microsecond=0).isoformat()
    return value


def item_id_for(title: str, link: str) -> str:
    basis = link or title
    digest = hashlib.sha1(basis.encode("utf-8")).hexdigest()[:16]
    return f"item:{digest}"


def content_hash_for(title: str, link: str, summary: str) -> str:
    basis = "\n".join([title, link, summary])
    return hashlib.sha1(basis.encode("utf-8")).hexdigest()


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def fetch_text(url: str, timeout: int) -> str:
    request = Request(url, headers={"User-Agent": "ClayMore-AI-Research/0.1"})
    with urlopen(request, timeout=timeout) as response:
        return response.read().decode("utf-8", errors="replace")


def parse_feed(xml_text: str) -> list[dict[str, str]]:
    root = ET.fromstring(xml_text)
    entries = [item for item in root.iter() if local_name(item.tag) in {"item", "entry"}]
    parsed: list[dict[str, str]] = []
    for entry in entries:
        title = child_text(entry, {"title"})
        link = child_text(entry, {"link"})
        if not link:
            link = child_attr(entry, "link", "href")
        summary = strip_html(child_text(entry, {"description", "summary", "content", "encoded"}))
        published_at = child_text(entry, {"pubdate", "published", "updated"})
        if not title:
            continue
        parsed.append(
            {
                "title": title,
                "url": link,
                "summary": summary,
                "published_at": normalize_date(published_at),
            }
        )
    return parsed


def load_match_terms(conn: sqlite3.Connection) -> tuple[dict[str, list[str]], dict[str, str]]:
    chain_config = load_json(CHAINS_PATH)
    chain_terms: dict[str, list[str]] = {}
    chain_names: dict[str, str] = {}
    for chain in chain_config.get("chains", []):
        node_id = f"chain:{chain['id']}"
        chain_names[node_id] = chain["name"]
        chain_terms[node_id] = [chain["name"], *chain.get("keywords", [])]

    for row in conn.execute("SELECT id, label, type FROM graph_nodes WHERE type IN ('stage', 'company', 'concept', 'sector')"):
        chain_terms[row["id"]] = [row["label"]]
    return chain_terms, chain_names


def match_nodes(title: str, summary: str, terms: dict[str, list[str]]) -> list[str]:
    text = f"{title}\n{summary}".lower()
    matched: list[str] = []
    for node_id, keywords in terms.items():
        if any(keyword.lower() in text for keyword in keywords if keyword):
            matched.append(node_id)
    return matched


def upsert_source(conn: sqlite3.Connection, source: dict[str, Any], checked_at: str) -> None:
    conn.execute(
        """
        INSERT INTO sources (id, type, name, config_json, enabled, last_checked_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            type=excluded.type,
            name=excluded.name,
            config_json=excluded.config_json,
            enabled=excluded.enabled,
            last_checked_at=excluded.last_checked_at
        """,
        (
            source["id"],
            source.get("type", "rss"),
            source["name"],
            json.dumps({"url": source["url"]}, ensure_ascii=False),
            1 if source.get("enabled", True) else 0,
            checked_at,
        ),
    )


def insert_item(
    conn: sqlite3.Connection,
    source: dict[str, Any],
    entry: dict[str, str],
    fetched_at: str,
    matched_node_ids: list[str],
) -> bool:
    item_id = item_id_for(entry["title"], entry["url"])
    content_hash = content_hash_for(entry["title"], entry["url"], entry["summary"])
    metadata = {
        "matched_node_ids": matched_node_ids,
        "matched_chains": [node_id for node_id in matched_node_ids if node_id.startswith("chain:")],
        "source_name": source["name"],
    }
    before = conn.total_changes
    conn.execute(
        """
        INSERT INTO items (
            id, source_id, title, url, source_type, media_type, published_at,
            fetched_at, summary, content_hash, status, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            title=excluded.title,
            summary=excluded.summary,
            published_at=excluded.published_at,
            fetched_at=excluded.fetched_at,
            metadata_json=excluded.metadata_json
        """,
        (
            item_id,
            source["id"],
            entry["title"],
            entry["url"],
            source.get("type", "rss"),
            "html",
            entry["published_at"],
            fetched_at,
            entry["summary"],
            content_hash,
            "new",
            json.dumps(metadata, ensure_ascii=False),
        ),
    )
    return conn.total_changes > before


def run(limit_per_source: int, timeout: int, dry_run: bool) -> dict[str, int]:
    if not DB_PATH.exists():
        raise SystemExit("database does not exist; run scripts/init_db.py and scripts/seed_db.py first")

    config = load_json(SOURCES_PATH)
    enabled_sources = [source for source in config.get("sources", []) if source.get("enabled", True)]
    stats = {"sources": 0, "fetched": 0, "inserted_or_updated": 0, "failed": 0}

    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        terms, _ = load_match_terms(conn)
        for source in enabled_sources:
            checked_at = utc_now()
            try:
                xml_text = fetch_text(source["url"], timeout)
                entries = parse_feed(xml_text)[:limit_per_source]
            except (ET.ParseError, TimeoutError, URLError, OSError) as exc:
                stats["failed"] += 1
                print(f"failed {source['name']}: {exc}")
                continue

            stats["sources"] += 1
            stats["fetched"] += len(entries)
            if dry_run:
                print(f"{source['name']}: fetched {len(entries)} items")
                continue

            upsert_source(conn, source, checked_at)
            for entry in entries:
                matched = match_nodes(entry["title"], entry["summary"], terms)
                if insert_item(conn, source, entry, checked_at, matched):
                    stats["inserted_or_updated"] += 1

    return stats


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch configured RSS feeds into SQLite items.")
    parser.add_argument("--limit", type=int, default=20, help="Max entries per source.")
    parser.add_argument("--timeout", type=int, default=15, help="HTTP timeout in seconds.")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and parse without writing SQLite.")
    args = parser.parse_args()

    stats = run(limit_per_source=args.limit, timeout=args.timeout, dry_run=args.dry_run)
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
