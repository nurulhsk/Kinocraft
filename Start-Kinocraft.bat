@echo off
title Kinocraft Studio
cd /d "%~dp0"
start "" cmd /c "timeout /t 5 /nobreak >nul & start http://localhost:3000"
call npm run dev
pause
