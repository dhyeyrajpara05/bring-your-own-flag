@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
 echo Install Node.js 24 from https://nodejs.org first.
 pause
 exit /b 1
)
if not exist node_modules (
 call npm ci
 if errorlevel 1 (
 pause
 exit /b 1
 )
)
set BYOF_OPEN=1
call npm run dev
pause
