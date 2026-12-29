@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
set "ENTRY=%~dp0eve-pc.mjs"
if not exist "%ENTRY%" set "ENTRY=%~dp0..\..\public\eve-pc.mjs"
if not exist "%ENTRY%" goto :needFile
set "NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODE%" set "NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%NODE%" for %%a in (node.exe) do set "NODE=%%~$PATH:a"
if not exist "%NODE%" goto :needNode
"%NODE%" -e "let [m,n]=process.versions.node.split('.').map(Number);process.exit(m>22||m===22&&n>=13?0:1)"
if errorlevel 1 goto :needNode
for /f "usebackq delims=" %%d in (`powershell.exe -NoProfile -NonInteractive -Command "(Get-AppxPackage -Name OpenAI.Codex -ErrorAction SilentlyContinue).InstallLocation"`) do if exist "%%d\app\resources\codex.exe" set "PATH=%%d\app\resources;%PATH%"
"%NODE%" "%ENTRY%"
if errorlevel 1 pause
exit /b
:needFile
echo Save https://avoado.si/eve-pc.mjs beside this launcher.
pause
exit /b 1
:needNode
echo Eve PC needs Node.js 22.13 or later. Get the current LTS from https://nodejs.org/
pause
exit /b 1
