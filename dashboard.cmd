@echo off
setlocal

set "SCRIPT_DIR=%~dp0"
set "LAUNCHER=%SCRIPT_DIR%Launch-MarketingDashboard.ps1"

if not exist "%LAUNCHER%" (
  echo Could not find Launch-MarketingDashboard.ps1 next to this command.
  exit /b 1
)

if /I "%MARKETING_DASHBOARD_DRY_RUN%"=="1" (
  echo %LAUNCHER%
  exit /b 0
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%LAUNCHER%" %*
exit /b %ERRORLEVEL%
