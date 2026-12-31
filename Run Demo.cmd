@echo off
cd /d "%~dp0"
if not exist dist\app.js (
  echo Run pnpm install and pnpm run build first.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:4281 in your browser. Close this window to stop the demo.
node server.mjs
pause
