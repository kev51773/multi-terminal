@echo off
cd /d "%~dp0"

for /f "tokens=2 delims=:" %%p in ('findstr /C:"port" settings.json') do set "PORT=%%p"
set "PORT=%PORT:,=%"
set "PORT=%PORT: =%"

if "%PORT%"=="" set PORT=3000

echo Starting Multi Terminal on port %PORT%...
start "" node server.js

timeout /t 2 /nobreak >nul

start http://localhost:%PORT%

echo Server started at http://localhost:%PORT%
