@echo off
setlocal EnableExtensions DisableDelayedExpansion
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0\prepare-5080.ps1"
set "RESULT=%ERRORLEVEL%"
endlocal & exit /b %RESULT%
