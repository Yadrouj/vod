@echo off
setlocal
cd /d "%~dp0"
set "PY=%~dp0.media-cache\telegram-youtube\.venv\Scripts\python.exe"
if not exist "%PY%" (
  python -m venv "%~dp0.media-cache\telegram-youtube\.venv"
  if errorlevel 1 goto failed
)
"%PY%" -c "import telethon, openpyxl, python_socks" >nul 2>&1
if errorlevel 1 (
  "%PY%" -m pip install -r scripts\telegram-youtube-requirements.txt
  if errorlevel 1 goto failed
)
if not "%~1"=="" goto command
if not exist ".media-cache\telegram-youtube\account.json" (
  "%PY%" scripts\telegram_youtube_queue.py init
  if errorlevel 1 goto failed
)
"%PY%" scripts\telegram_youtube_queue.py login
if errorlevel 1 goto failed
"%PY%" scripts\telegram_youtube_queue.py sample
echo.
echo Connected. Nothing sent. For ONE authorized test film, run:
echo telegram-archive.cmd run --execute --rights-confirmed
echo Never share account.json, .session files, login codes or passwords.
pause
exit /b 0
:command
"%PY%" scripts\telegram_youtube_queue.py %*
exit /b %errorlevel%
:failed
echo Setup stopped. No queue processing was started.
pause
exit /b 1
