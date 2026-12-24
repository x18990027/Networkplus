@echo off
setlocal
chcp 65001 >nul
set PYTHONUTF8=1
where py >nul 2>&1
if errorlevel 1 (
  python "%~dp0compat-mac.command"
) else (
  py -3 "%~dp0compat-mac.command"
)
if errorlevel 1 echo Check Python 3.9+ or use install-windows.cmd.
pause
