@echo off
setlocal
set PYTHONIOENCODING=utf-8
cd /d "%~dp0\.."
if not exist "logs" mkdir "logs"
python "scripts\sync_investment_news.py" --once >> "logs\investment-news-auto-sync-runs.log" 2>> "logs\investment-news-auto-sync-runs.err.log"
endlocal
