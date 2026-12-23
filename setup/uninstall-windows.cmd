@echo off
setlocal
cd /d "%~dp0.."
set "key=HKCU\Software\Google\Chrome\NativeMessagingHosts\local.network_plusplus"
reg query "%key%" /ve >nul 2>&1
if errorlevel 1 goto cleanup
reg query "%key%" /ve | findstr /i /l /c:"%CD%\native\local.network_plusplus.json" >nul
if errorlevel 1 (
  echo Another copy is registered. Run uninstall from that folder.
  pause
  exit /b 1
)
reg delete "%key%" /f || exit /b 1
:cleanup
for %%F in (config.json RouteIndex.class launch.cmd local.network_plusplus.json) do if exist "native\%%F" del /q "native\%%F"
echo Connector removed. Project settings and browser extension retained.
pause
