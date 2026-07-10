from __future__ import annotations

import argparse
import json
import os
import time
from datetime import datetime

from process_notes import process_notes


def ts() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def main() -> int:
    parser = argparse.ArgumentParser(description="Watch pending notes and process them with DeepSeek.")
    parser.add_argument("--interval", type=int, default=30, help="polling interval in seconds")
    parser.add_argument("--limit", type=int, default=3, help="max notes per pass")
    parser.add_argument("--once", action="store_true", help="run one pass and exit")
    args = parser.parse_args()

    interval = max(5, args.interval)
    limit = max(1, args.limit)
    print(f"[{ts()}] note worker started; interval={interval}s limit={limit}", flush=True)

    while True:
        if not os.environ.get("DEEPSEEK_API_KEY", "").strip():
            print(f"[{ts()}] DEEPSEEK_API_KEY is not set; waiting", flush=True)
            if args.once:
                return 2
            time.sleep(interval)
            continue

        try:
            result = process_notes(limit=limit, dry_run=False)
            if result.get("processed") or result.get("failed"):
                print(f"[{ts()}] {json.dumps(result, ensure_ascii=False)}", flush=True)
        except SystemExit as exc:
            print(f"[{ts()}] worker skipped: {exc}", flush=True)
        except Exception as exc:
            print(f"[{ts()}] worker error: {exc}", flush=True)

        if args.once:
            break
        time.sleep(interval)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
