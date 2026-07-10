# WeChat Notes Ingest

## Goal

Send a message from WeChat ClawBot and store it as a local AI research note.

```text
/note 光模块订单节奏变化，后面复核中际旭创和新易盛。
```

The note is stored in SQLite, then appears in the Web `笔记` tab by month, week, and day.

## Local Smoke Test

Use stdin to avoid Chinese text encoding issues in PowerShell arguments:

```powershell
@'
/note 光模块订单节奏变化，后面复核中际旭创和新易盛。
'@ | python C:\ClayMore\Wiki\APP\ai-research\scripts\clawbot_note.py
```

Then open:

```text
http://127.0.0.1:8787
```

## DeepSeek Processing

The API key must be provided by environment variable only:

```powershell
$env:DEEPSEEK_API_KEY = "<your key>"
python C:\ClayMore\Wiki\APP\ai-research\scripts\process_notes.py --limit 5
```

To keep processing new WeChat notes automatically, start the worker from a shell that has the key in its environment:

```powershell
$env:DEEPSEEK_API_KEY = "<your key>"
python C:\ClayMore\Wiki\APP\ai-research\scripts\watch_notes.py --interval 30 --limit 3
```

Or:

```powershell
$env:DEEPSEEK_API_KEY = "<your key>"
C:\ClayMore\Wiki\APP\ai-research\scripts\start_note_worker.ps1
```

For one-step ingest and processing:

```powershell
@'
/note 光模块订单节奏变化，后面复核中际旭创和新易盛。
'@ | python C:\ClayMore\Wiki\APP\ai-research\scripts\clawbot_note.py --process
```

## ClawBot Routing Rule

When a WeChat message starts with `/note`, `/笔记`, `笔记：`, or `note:`, run `scripts\clawbot_note.py` and pass the whole message body via stdin. Do not write notes to Obsidian in this phase.

After ingest succeeds, reply with a short confirmation containing the note id.
