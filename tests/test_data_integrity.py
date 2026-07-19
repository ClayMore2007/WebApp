from __future__ import annotations

from argparse import Namespace
from contextlib import closing
import json
import sqlite3
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from backend.app import main as backend_main  # noqa: E402
from backend.app.db.migrations import apply_migrations  # noqa: E402
import ingest_note as note_ingest  # noqa: E402
import sync_a_stock_master as stock_sync  # noqa: E402
from clawbot_note import extract_priority, strip_note_prefix  # noqa: E402


class DataIntegrityTests(unittest.TestCase):
    def test_versioned_migrations_are_idempotent(self) -> None:
        with TemporaryDirectory() as directory:
            db_path = Path(directory) / "migrations.db"
            with closing(sqlite3.connect(db_path)) as conn:
                first_version = apply_migrations(conn, ROOT / "backend" / "app" / "db" / "schema.sql")
                second_version = apply_migrations(conn, ROOT / "backend" / "app" / "db" / "schema.sql")
                versions = [row[0] for row in conn.execute("SELECT version FROM schema_migrations ORDER BY version")]
                foreign_keys = conn.execute("PRAGMA foreign_keys").fetchone()[0]
                analysis_table = conn.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'investment_news_item_analysis'"
                ).fetchone()
                overview_table = conn.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'note_overview_analyses'"
                ).fetchone()

        self.assertEqual(first_version, 6)
        self.assertEqual(second_version, 6)
        self.assertEqual(versions, [1, 2, 3, 4, 5, 6])
        self.assertEqual(foreign_keys, 1)
        self.assertIsNotNone(analysis_table)
        self.assertIsNotNone(overview_table)

    def test_frontier_notes_migrate_to_dedicated_digest_store(self) -> None:
        with TemporaryDirectory() as directory:
            db_path = Path(directory) / "frontier-migration.db"
            schema_path = ROOT / "backend" / "app" / "db" / "schema.sql"
            with closing(sqlite3.connect(db_path)) as conn:
                conn.executescript(schema_path.read_text(encoding="utf-8"))
                conn.execute(
                    "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
                )
                conn.executemany(
                    "INSERT INTO schema_migrations (version, name) VALUES (?, ?)",
                    [(1, "baseline_schema"), (2, "runtime_schema_upgrades"), (3, "repair_orphan_references")],
                )
                conn.execute(
                    """
                    INSERT INTO notes (
                      id, source, source_message_id, raw_text, normalized_text,
                      note_date, content_hash, metadata_json
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        "note:frontier",
                        "investment_news",
                        "ai-research:investment-news-digest:ai:2026-07-10",
                        "- 一条前沿资讯 · 07-10 12:00",
                        "- 一条前沿资讯 · 07-10 12:00",
                        "2026-07-10",
                        "frontier-hash",
                        '{"industry_key":"ai","industry_name":"AI / 大模型","source_items":[{"title":"一条前沿资讯"}]}',
                    ),
                )
                conn.commit()

                version = apply_migrations(conn, schema_path)
                note_count = conn.execute("SELECT COUNT(*) FROM notes").fetchone()[0]
                digest = conn.execute(
                    "SELECT industry_key, industry_name, digest_text FROM investment_news_digests"
                ).fetchone()

        self.assertEqual(version, 6)
        self.assertEqual(note_count, 0)
        self.assertEqual(digest, ("ai", "AI / 大模型", "- 一条前沿资讯 · 07-10 12:00"))

    def test_priority_removal_preserves_multiline_body(self) -> None:
        source = "第一行\n第二行 /P1\n第三行  保留双空格"
        cleaned, priority = extract_priority(strip_note_prefix(source))

        self.assertEqual(priority, "P1")
        self.assertEqual(cleaned, "第一行\n第二行 \n第三行  保留双空格")

    def test_ingest_stores_raw_and_normalized_text_separately(self) -> None:
        raw_text = "第一行\n第二行  保留双空格\n"
        with TemporaryDirectory() as directory:
            db_path = Path(directory) / "notes.db"
            with patch.object(note_ingest, "DB_PATH", db_path):
                result = note_ingest.ingest_note(
                    Namespace(
                        text=raw_text,
                        source="wechat",
                        source_message_id="message-1",
                        sender="",
                        conversation_id="",
                        note_date="2026-07-10",
                        received_at="2026-07-10T00:00:00+00:00",
                        title="",
                        priority="P2",
                        metadata="",
                    )
                )

            with closing(sqlite3.connect(db_path)) as conn:
                stored = conn.execute(
                    "SELECT raw_text, normalized_text, priority FROM notes WHERE id = ?",
                    (result["id"],),
                ).fetchone()

        self.assertEqual(stored, (raw_text, "第一行 第二行 保留双空格", "P2"))

    def test_batch_entity_attachment_is_read_only(self) -> None:
        conn = sqlite3.connect(":memory:")
        conn.row_factory = sqlite3.Row
        backend_main.ensure_entity_schema(conn)
        conn.execute(
            "INSERT INTO entity_profiles (id, entity_type, label, summary, metadata_json) VALUES (?, ?, ?, ?, ?)",
            ("entity:company:test", "company", "测试公司", "摘要", '{"importance_level":"p1"}'),
        )
        conn.commit()
        nodes = [
            {
                "id": "company:test",
                "type": "company",
                "label": "旧名称",
                "metadata": {"entity_id": "entity:company:test"},
            }
        ]
        changes_before = conn.total_changes

        backend_main.attach_entities(conn, nodes)

        self.assertEqual(conn.total_changes, changes_before)
        self.assertEqual(nodes[0]["entity"]["label"], "测试公司")

    def test_industry_card_names_are_detached_without_losing_shared_content(self) -> None:
        with TemporaryDirectory() as directory:
            db_path = Path(directory) / "industry-card-migration.db"
            schema_path = ROOT / "backend" / "app" / "db" / "schema.sql"
            with closing(sqlite3.connect(db_path)) as conn:
                conn.executescript(schema_path.read_text(encoding="utf-8"))
                conn.execute(
                    "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
                )
                conn.executemany(
                    "INSERT INTO schema_migrations (version, name) VALUES (?, ?)",
                    [(1, "baseline_schema"), (2, "runtime_schema_upgrades"), (3, "repair_orphan_references"),
                     (4, "split_frontier_digests_from_notes"), (5, "add_note_overview_analyses")],
                )
                conn.execute(
                    "INSERT INTO entity_profiles (id, entity_type, label, summary, metadata_json) VALUES (?, ?, ?, ?, ?)",
                    ("entity:stage:test", "stage", "当前显示名称", "共享摘要", '{"note":"共享备注"}'),
                )
                conn.execute(
                    """
                    INSERT INTO graph_nodes (id, type, label, summary, metadata_json)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    ("stage:test", "stage", "旧存储名称", "", '{"entity_id":"entity:stage:test","lane":"midstream"}'),
                )
                conn.commit()

                version = apply_migrations(conn, schema_path)
                card = conn.execute(
                    "SELECT label, summary, metadata_json FROM graph_nodes WHERE id = 'stage:test'"
                ).fetchone()
                profile_count = conn.execute(
                    "SELECT COUNT(*) FROM entity_profiles WHERE entity_type = 'stage'"
                ).fetchone()[0]

        self.assertEqual(version, 6)
        self.assertEqual(card[0], "当前显示名称")
        self.assertEqual(card[1], "共享摘要")
        self.assertEqual(json.loads(card[2]), {"lane": "midstream", "note": "共享备注"})
        self.assertEqual(profile_count, 0)

    def test_stock_sync_restores_canonical_name_and_keeps_temporary_alias_searchable(self) -> None:
        stocks = [{
            "ticker": "SH600459",
            "code": "600459",
            "name": "XD贵研铂",
            "quote_name": "XD贵研铂",
            "exchange": "SH",
            "market": "A股",
            "board": "沪市主板",
            "industry": "贵金属",
            "pinyin_initials": "",
            "pinyin_aliases": "",
            "search_text": "",
            "source": stock_sync.SOURCE,
        }]
        with patch.object(stock_sync, "fetch_canonical_name", return_value="贵研铂业"):
            stock_sync.finalize_stock_names(stocks)

        self.assertEqual(stocks[0]["name"], "贵研铂业")
        self.assertIn("贵研铂业", stocks[0]["search_text"])
        self.assertIn("xd贵研铂", stocks[0]["search_text"])

    def test_stock_sync_repairs_prefixed_company_card_names(self) -> None:
        conn = sqlite3.connect(":memory:")
        conn.executescript(
            """
            CREATE TABLE graph_nodes (
              id TEXT PRIMARY KEY, type TEXT NOT NULL, label TEXT NOT NULL, metadata_json TEXT NOT NULL DEFAULT '{}'
            );
            CREATE TABLE entity_profiles (
              id TEXT PRIMARY KEY, entity_type TEXT NOT NULL, label TEXT NOT NULL,
              summary TEXT NOT NULL DEFAULT '', metadata_json TEXT NOT NULL DEFAULT '{}',
              updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );
            INSERT INTO entity_profiles (id, entity_type, label, metadata_json)
            VALUES ('entity:company:xd', 'company', 'XD贵研铂', '{"ticker":"SH600459"}');
            INSERT INTO graph_nodes (id, type, label, metadata_json)
            VALUES ('company:xd', 'company', 'XD贵研铂', '{"ticker":"SH600459","entity_id":"entity:company:xd"}');
            """
        )
        stocks = [{
            "ticker": "SH600459",
            "name": "贵研铂业",
            "pinyin_initials": "gyby",
            "pinyin_aliases": "gyby",
        }]

        repaired = stock_sync.repair_prefixed_company_names(conn, stocks)
        node_label = conn.execute("SELECT label FROM graph_nodes WHERE id = 'company:xd'").fetchone()[0]
        profile_label = conn.execute("SELECT label FROM entity_profiles WHERE id = 'entity:company:xd'").fetchone()[0]

        self.assertEqual(repaired, 2)
        self.assertEqual(node_label, "贵研铂业")
        self.assertEqual(profile_label, "贵研铂业")

    def test_orphan_note_links_are_repaired(self) -> None:
        conn = sqlite3.connect(":memory:")
        conn.executescript(
            """
            CREATE TABLE graph_nodes (id TEXT PRIMARY KEY);
            CREATE TABLE notes (id TEXT PRIMARY KEY);
            CREATE TABLE note_links (
              id TEXT PRIMARY KEY,
              note_id TEXT NOT NULL,
              node_id TEXT NOT NULL
            );
            INSERT INTO graph_nodes (id) VALUES ('node:kept');
            INSERT INTO notes (id) VALUES ('note:kept');
            INSERT INTO note_links (id, note_id, node_id) VALUES
              ('link:kept', 'note:kept', 'node:kept'),
              ('link:orphan', 'note:kept', 'node:missing');
            """
        )

        backend_main.repair_orphan_references(conn)

        remaining = conn.execute("SELECT id FROM note_links ORDER BY id").fetchall()
        self.assertEqual(remaining, [("link:kept",)])


if __name__ == "__main__":
    unittest.main()
