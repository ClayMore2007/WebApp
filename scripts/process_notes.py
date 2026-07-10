from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from env_loader import load_local_env


ROOT = Path(__file__).resolve().parents[1]
load_local_env(ROOT)
DB_PATH = ROOT / "data" / "app.db"
DEEPSEEK_URL = os.environ.get("DEEPSEEK_API_URL", "https://api.deepseek.com/chat/completions")
DEEPSEEK_MODEL = os.environ.get("DEEPSEEK_MODEL", "deepseek-chat")
PROMPT_VERSION = "notes-v1"
SINGLE_PASS_CHAR_LIMIT = 6000
CHUNK_CHAR_LIMIT = 3200
CHUNK_OVERLAP = 180


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def load_json_object(value: str) -> dict:
    try:
        result = json.loads(value or "{}")
    except json.JSONDecodeError:
        return {}
    return result if isinstance(result, dict) else {}


def json_array(value) -> str:
    return json.dumps(value if isinstance(value, list) else [], ensure_ascii=False)


def ensure_notes_schema(conn: sqlite3.Connection) -> None:
    schema = (ROOT / "backend" / "app" / "db" / "schema.sql").read_text(encoding="utf-8")
    conn.executescript(schema)
    existing_columns = {row[1] for row in conn.execute("PRAGMA table_info(notes)")}
    if "priority" not in existing_columns:
        conn.execute("ALTER TABLE notes ADD COLUMN priority TEXT NOT NULL DEFAULT 'P5'")
    existing_output_columns = {row[1] for row in conn.execute("PRAGMA table_info(note_ai_outputs)")}
    if "detailed_summary" not in existing_output_columns:
        conn.execute("ALTER TABLE note_ai_outputs ADD COLUMN detailed_summary TEXT NOT NULL DEFAULT ''")
    if "key_points_json" not in existing_output_columns:
        conn.execute("ALTER TABLE note_ai_outputs ADD COLUMN key_points_json TEXT NOT NULL DEFAULT '[]'")


def normalize_priority(value) -> str:
    priority = str(value or "").strip().upper()
    return priority if re.fullmatch(r"P[0-5]", priority) else ""


def list_of_strings(value, limit: int = 12) -> list[str]:
    if not isinstance(value, list):
        return []
    items = []
    for item in value:
        text = str(item).strip()
        if text:
            items.append(text)
        if len(items) >= limit:
            break
    return items


def extract_json(text: str) -> dict:
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?", "", cleaned).strip()
    cleaned = re.sub(r"```$", "", cleaned).strip()
    try:
        result = json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.S)
        if not match:
            raise
        result = json.loads(match.group(0))
    if not isinstance(result, dict):
        raise ValueError("AI response is not a JSON object")
    return result


def final_required_schema() -> dict:
    return {
        "short_title": "15字以内的简短主题，用于时间轴卡片显示",
        "summary": "100字以内摘要",
        "detailed_summary": "面向右侧详情栏的结构化整理结果，包含背景、关键判断、影响和注意事项，200-500字",
        "key_points": ["关键要点，最多8条"],
        "tags": ["标签"],
        "entities": [{"type": "company|chain|concept|product|person|other", "name": "实体名"}],
        "action_items": ["需要后续验证或处理的事项"],
        "related_chains": ["可能相关产业链"],
        "importance_level": "P0|P1|P2|P3|P4|P5",
        "confidence": "high|medium|low",
    }


def build_prompt(note: sqlite3.Row) -> list[dict]:
    system = (
        "你是个人投研笔记整理助手。请把用户的微信笔记整理成结构化 JSON。"
        "要优先保留原文中的事实、数字、公司、产业链和待验证点。"
        "只输出 JSON，不要输出 Markdown。保持谨慎，不要编造事实。"
    )
    user = {
        "note_date": note["note_date"],
        "raw_text": note["raw_text"],
        "required_schema": final_required_schema(),
    }
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
    ]


def split_long_text(text: str, limit: int = CHUNK_CHAR_LIMIT, overlap: int = CHUNK_OVERLAP) -> list[str]:
    text = str(text or "").strip()
    if len(text) <= limit:
        return [text] if text else []
    paragraphs = re.split(r"(\n{2,}|(?<=[。！？；;])\s+)", text)
    chunks: list[str] = []
    current = ""
    for part in paragraphs:
        if not part:
            continue
        if len(part) > limit:
            if current.strip():
                chunks.append(current.strip())
                current = ""
            start = 0
            while start < len(part):
                chunks.append(part[start:start + limit].strip())
                start += max(1, limit - overlap)
            continue
        if current and len(current) + len(part) > limit:
            chunks.append(current.strip())
            tail = current[-overlap:] if overlap and len(current) > overlap else ""
            current = f"{tail}{part}"
        else:
            current += part
    if current.strip():
        chunks.append(current.strip())
    return [chunk for chunk in chunks if chunk]


def build_chunk_prompt(note: sqlite3.Row, chunk: str, index: int, total: int) -> list[dict]:
    system = (
        "你是个人投研长文笔记的分段整理助手。"
        "请只整理当前分段，不要补充原文没有的信息。只输出 JSON。"
    )
    user = {
        "note_date": note["note_date"],
        "chunk_index": index,
        "chunk_total": total,
        "chunk_text": chunk,
        "required_schema": {
            "chunk_summary": "当前分段100字以内摘要",
            "key_points": ["当前分段关键要点，最多6条"],
            "tags": ["标签"],
            "entities": [{"type": "company|chain|concept|product|person|other", "name": "实体名"}],
            "action_items": ["当前分段需要后续验证或处理的事项"],
            "related_chains": ["可能相关产业链"],
            "importance_level": "P0|P1|P2|P3|P4|P5",
            "confidence": "high|medium|low",
        },
    }
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
    ]


def build_merge_prompt(note: sqlite3.Row, chunk_results: list[dict]) -> list[dict]:
    system = (
        "你是个人投研长文笔记的总整理助手。"
        "请基于各分段整理结果合并成最终笔记 JSON，去重、归并同义项，"
        "给出适合时间轴卡片显示的简短主题。只输出 JSON。"
    )
    compact_chunks = [
        {
            "chunk_index": index + 1,
            "chunk_summary": item.get("chunk_summary") or item.get("summary") or "",
            "key_points": list_of_strings(item.get("key_points"), 8),
            "tags": list_of_strings(item.get("tags"), 8),
            "entities": item.get("entities") if isinstance(item.get("entities"), list) else [],
            "action_items": list_of_strings(item.get("action_items"), 8),
            "related_chains": list_of_strings(item.get("related_chains"), 8),
            "importance_level": normalize_priority(item.get("importance_level")),
            "confidence": item.get("confidence") or "medium",
        }
        for index, item in enumerate(chunk_results)
    ]
    user = {
        "note_date": note["note_date"],
        "raw_text_length": len(str(note["raw_text"] or "")),
        "chunk_count": len(compact_chunks),
        "chunk_results": compact_chunks,
        "required_schema": final_required_schema(),
    }
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": json.dumps(user, ensure_ascii=False)},
    ]


def call_deepseek(api_key: str, messages: list[dict]) -> dict:
    payload = {
        "model": DEEPSEEK_MODEL,
        "messages": messages,
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
    }
    request = Request(
        DEEPSEEK_URL,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urlopen(request, timeout=60) as response:
        data = json.loads(response.read().decode("utf-8"))
    content = data["choices"][0]["message"]["content"]
    parsed = extract_json(content)
    return {"parsed": parsed, "raw": data}


def process_note_with_deepseek(api_key: str, note: sqlite3.Row) -> dict:
    raw_text = str(note["raw_text"] or "")
    if len(raw_text) <= SINGLE_PASS_CHAR_LIMIT:
        result = call_deepseek(api_key, build_prompt(note))
        return {"parsed": result["parsed"], "raw": {"mode": "single", "response": result["raw"]}}

    chunks = split_long_text(raw_text)
    chunk_results = []
    for index, chunk in enumerate(chunks, start=1):
        result = call_deepseek(api_key, build_chunk_prompt(note, chunk, index, len(chunks)))
        chunk_results.append(result["parsed"])
    final = call_deepseek(api_key, build_merge_prompt(note, chunk_results))
    return {
        "parsed": final["parsed"],
        "raw": {
            "mode": "chunked",
            "chunk_count": len(chunks),
            "chunks": chunk_results,
            "final_response": final["raw"],
        },
    }


def related_node_ids(conn: sqlite3.Connection, parsed: dict) -> list[str]:
    names = []
    for item in parsed.get("entities") or []:
        if isinstance(item, dict) and item.get("name"):
            names.append(str(item["name"]).strip())
    names.extend(str(item).strip() for item in parsed.get("related_chains") or [] if item)
    names.extend(str(item).strip() for item in parsed.get("tags") or [] if item)
    names = [name for name in names if name]
    if not names:
        return []

    matched: list[str] = []
    for row in conn.execute("SELECT id, label FROM graph_nodes WHERE type IN ('company', 'chain', 'stage', 'concept', 'sector')"):
        label = str(row["label"] or "")
        if any(name == label or name in label or label in name for name in names):
            matched.append(row["id"])
    return matched[:12]


def investment_news_title(note: sqlite3.Row) -> str:
    source = str(note["source"] or "").strip().lower()
    raw_text = str(note["raw_text"] or "")
    if source not in {"investment_news", "vibe_research"} and not raw_text.startswith("Investment News 今日要点"):
        return ""
    first_line = raw_text.splitlines()[0].strip() if raw_text else ""
    prefix = "Investment News 今日要点 · "
    if first_line.startswith(prefix):
        title = first_line[len(prefix):].strip()
        title = re.sub(r"\s*·\s*\d{4}-\d{2}-\d{2}\s*$", "", title).strip()
        return title
    return str(note["title"] or "").strip()


def store_output(conn: sqlite3.Connection, note: sqlite3.Row, result: dict) -> None:
    parsed = result["parsed"]
    raw = result["raw"]
    related_ids = related_node_ids(conn, parsed)
    output_id = f"note-ai:{note['id']}:{int(time.time())}"
    short_title = str(parsed.get("short_title") or "").strip()[:80]
    display_title = investment_news_title(note) or short_title
    summary = str(parsed.get("summary") or "").strip()
    detailed_summary = str(parsed.get("detailed_summary") or parsed.get("detail") or "").strip()
    confidence = str(parsed.get("confidence") or "medium").strip() or "medium"
    importance = normalize_priority(parsed.get("importance_level"))

    conn.execute(
        """
        INSERT INTO note_ai_outputs (
          id, note_id, provider, model, prompt_version, short_title, summary,
          detailed_summary, key_points_json,
          tags_json, entities_json, action_items_json, related_node_ids_json,
          importance_level, confidence, raw_response_json, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            output_id,
            note["id"],
            "deepseek",
            DEEPSEEK_MODEL,
            PROMPT_VERSION,
            short_title,
            summary,
            detailed_summary,
            json_array(list_of_strings(parsed.get("key_points"), 10)),
            json_array(parsed.get("tags")),
            json_array(parsed.get("entities")),
            json_array(parsed.get("action_items")),
            json_array(related_ids),
            importance,
            confidence,
            json.dumps(raw, ensure_ascii=False),
            utc_now(),
        ),
    )
    for node_id in related_ids:
        conn.execute(
            """
            INSERT OR IGNORE INTO note_links (
              id, note_id, node_id, relation_type, confidence, review_status, metadata_json
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                f"note-link:{note['id']}:{node_id}",
                note["id"],
                node_id,
                "mentions",
                confidence,
                "pending",
                json.dumps({"provider": "deepseek", "output_id": output_id}, ensure_ascii=False),
            ),
        )
    conn.execute(
        """
        UPDATE notes
        SET title = COALESCE(NULLIF(?, ''), title),
            summary = ?,
            priority = CASE WHEN ? != '' AND priority = '' THEN ? ELSE priority END,
            ai_status = 'done',
            status = CASE WHEN status = 'raw_imported' THEN 'processed' ELSE status END
        WHERE id = ?
        """,
        (display_title, summary, importance, importance, note["id"]),
    )


def process_notes(limit: int, dry_run: bool, note_id: str = "") -> dict:
    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not api_key and not dry_run:
        raise SystemExit("DEEPSEEK_API_KEY is not set")

    stats = {"processed": 0, "failed": 0}
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        ensure_notes_schema(conn)
        if note_id:
            notes = conn.execute(
                """
                SELECT *
                FROM notes
                WHERE id = ?
                LIMIT 1
                """,
                (note_id,),
            ).fetchall()
        else:
            notes = conn.execute(
                """
                SELECT *
                FROM notes
                WHERE ai_status IN ('pending', 'failed')
                ORDER BY received_at ASC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        for note in notes:
            if dry_run:
                raw_text = str(note["raw_text"] or "")
                chunks = split_long_text(raw_text) if len(raw_text) > SINGLE_PASS_CHAR_LIMIT else []
                print(json.dumps({
                    "id": note["id"],
                    "mode": "chunked" if chunks else "single",
                    "text_length": len(raw_text),
                    "chunk_count": len(chunks),
                    "prompt": build_merge_prompt(note, [{"chunk_summary": "..."}]) if chunks else build_prompt(note),
                }, ensure_ascii=False))
                stats["processed"] += 1
                continue
            try:
                conn.execute("UPDATE notes SET ai_status = 'processing' WHERE id = ?", (note["id"],))
                conn.commit()
                result = process_note_with_deepseek(api_key, note)
                store_output(conn, note, result)
                conn.commit()
                stats["processed"] += 1
            except (HTTPError, URLError, TimeoutError, ValueError, KeyError, json.JSONDecodeError) as exc:
                conn.execute(
                    "UPDATE notes SET ai_status = 'failed', metadata_json = ? WHERE id = ?",
                    (
                        json.dumps({**load_json_object(note["metadata_json"]), "last_ai_error": str(exc)}, ensure_ascii=False),
                        note["id"],
                    ),
                )
                conn.commit()
                stats["failed"] += 1
                print(f"failed {note['id']}: {exc}")
    return stats


def main() -> int:
    parser = argparse.ArgumentParser(description="Process pending notes with DeepSeek.")
    parser.add_argument("--limit", type=int, default=5)
    parser.add_argument("--note-id", default="", help="process one note by id")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    result = process_notes(max(1, args.limit), args.dry_run, args.note_id.strip())
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
