@echo off
setlocal
cd /d "%~dp0"
where.exe npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 LTS and restart this script.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\vite.cmd" (
  call npm.cmd ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
call npm.cmd start
if errorlevel 1 pause
