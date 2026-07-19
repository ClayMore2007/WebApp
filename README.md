# AI Research Local App

Phase Zero prototype, now focused on a collapsible industry-chain map:

```text
seed data / RSS -> SQLite -> industry-chain hierarchy
```

React Flow, Obsidian Canvas, AFFiNE, and ECharts are not part of the current main workflow. The app reads SQLite and presents a top-down industry chain: theme -> chain -> segment industry -> upstream/midstream/downstream inside that segment -> material/process/subsegment -> companies.

The app frontend is a Vite React app with plain React components.

## Run

```powershell
cd C:\ClayMore\Wiki\APP\ai-research
python -m pip install -r requirements.txt
python scripts\init_db.py
python scripts\seed_db.py
python scripts\seed_segments.py
python scripts\seed_semiconductor_chains.py
python scripts\seed_evidence.py
cd frontend
pnpm install
cd ..
PowerShell -ExecutionPolicy Bypass -File scripts\build_frontend.ps1
python backend\app\main.py
```

`scripts\start_ai_research_app.ps1` checks whether frontend sources are newer than
`frontend\dist` and rebuilds before starting the server. The build helper prefers
`pnpm build` and falls back to the installed esbuild package when native Rollup is
blocked by Windows application policy.

Database changes are applied through `backend/app/db/migrations.py`. Applied
versions are recorded in the `schema_migrations` table.

Investment News and frontier digests are stored in the dedicated
`investment_news_digests` table and are not inserted into the notes timeline.

Background scheduled tasks execute `scripts\run_background.py` directly through
`pythonw.exe`, so startup, note workers, and investment-news sync do not create
PowerShell, command, or Windows Terminal windows. Reapply the hidden task
actions with `scripts\install_hidden_background_tasks.ps1` when tasks are recreated.

Open:

```text
http://127.0.0.1:8787
```

Views have shareable hash routes such as `#/industry`, `#/timeline`, `#/notes`,
`#/review`, and `#/frontier`.

If `python` opens the Microsoft Store on Windows, use a real Python executable or the bundled Codex Python path shown by the workspace runtime.

## RSS

RSS sources are configured in:

```text
config\sources.json
```

Fetch recent RSS items:

```powershell
python scripts\fetch_rss.py --limit 20
```

Run without writing to SQLite:

```powershell
python scripts\fetch_rss.py --dry-run
```

## Dashboard

Open:

```text
http://127.0.0.1:8787
```

The first screen contains a collapsible hierarchy:

- market theme
- chain
- segment industry
- upstream / midstream / downstream lanes inside each segment
- material / process / subsegment
- company cards

## Verify

```powershell
python scripts\verify_phase_zero.py
python -m unittest discover -s tests -v
```

## Scope

- SQLite schema
- Seed graph data with 3 chains and 20+ company nodes
- RSS source config
- RSS fetch, URL-based upsert, keyword matching to graph nodes
- Graph API
- Collapsible industry-chain page
- Evidence source tables for nodes and relationships
- Evidence confidence badges in the industry-chain page
- Extra AI compute semiconductor chains: AI chips, wafer manufacturing, semiconductor equipment, semiconductor materials, and advanced packaging/testing
