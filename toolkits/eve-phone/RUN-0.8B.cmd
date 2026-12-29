@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0\..\.." || exit /b 1
if /I not "%CD:~0,2%"=="C:" (
  echo This 0.8B runner must be launched from a checkout on local C:.
  exit /b 2
)
set "RUNS=%CD%\..\eve-phone-runs"
"%RUNS%\py\Scripts\python.exe" -B toolkits\eve-phone\run_5080.py
set "RESULT=%ERRORLEVEL%"
endlocal & exit /b %RESULT%
