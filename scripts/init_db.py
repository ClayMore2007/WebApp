from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"
SCHEMA_PATH = ROOT / "backend" / "app" / "db" / "schema.sql"


def main() -> int:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    schema = SCHEMA_PATH.read_text(encoding="utf-8")
    with sqlite3.connect(DB_PATH) as conn:
        conn.executescript(schema)
    print(f"initialized {DB_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
