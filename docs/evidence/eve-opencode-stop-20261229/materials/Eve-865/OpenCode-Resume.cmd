@echo off
setlocal
set "OCROOT=%LOCALAPPDATA%\OpenCode-RTX5080"
set "OPENCODE_CONFIG_DIR=%OCROOT%\rock-config"
set "OPENCODE_DISABLE_PROJECT_CONFIG=1"
set "OPENCODE_DISABLE_MODELS_FETCH=1"
set "OPENCODE_DISABLE_FREE_MODELS=1"
set "PATH=%OCROOT%\node-v24.24.0-win-x64;%PATH%"
cd /d "%USERPROFILE%\source\rock" || exit /b 1
"%OCROOT%\opencode-2.6.7\opencode.exe" --standalone --session ses_d3f036f9dffeXihxsf81LdNCKI
if errorlevel 1 pause
