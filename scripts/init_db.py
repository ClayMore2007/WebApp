from pathlib import Path
import sqlite3
import sys


ROOT = Path(__file__).resolve().parents[1]
DB_PATH = ROOT / "data" / "app.db"
SCHEMA_PATH = ROOT / "backend" / "app" / "db" / "schema.sql"
sys.path.insert(0, str(ROOT))

from backend.app.db.migrations import apply_migrations  # noqa: E402


def main() -> int:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        version = apply_migrations(conn, SCHEMA_PATH)
    print(f"initialized {DB_PATH} at schema version {version}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
