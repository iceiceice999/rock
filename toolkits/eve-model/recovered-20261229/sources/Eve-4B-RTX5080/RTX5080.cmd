@echo off
setlocal EnableExtensions DisableDelayedExpansion
if /I not "%~d0"=="C:" (
  echo This kit requires the local Windows C: drive.
  goto END
)
cd /d "%~dp0" || goto END
chcp 65001 >nul
set "PYTHONUTF8=1"
set "PYTHONPATH="
set "PYTHONHOME="
set "HF_HUB_OFFLINE=1"
set "TRANSFORMERS_OFFLINE=1"
set "HF_HUB_DISABLE_TELEMETRY=1"
set "PYLAUNCHER_ALLOW_INSTALL="
if exist ".venv\Scripts\python.exe" goto STATUS
where py.exe >nul 2>nul
if errorlevel 1 (
  echo Python 3.12 required. Place a local environment at .venv\Scripts\python.exe.
  goto END
)
:STATUS
call :RUN status
if errorlevel 1 goto END
echo.
echo 1  GPU evaluation only, using the existing reference adapter
echo 2  Full 36-layer RTX 5080 training or resume, separate experiment
echo Q  Quit without starting a job
"%SystemRoot%\System32\choice.exe" /C 12Q /N /M "[1 / 2 / Q] "
if errorlevel 3 goto END
if errorlevel 2 goto TRAIN
if errorlevel 1 goto EVAL
goto END
:EVAL
call :RUN eval
goto END
:TRAIN
call :RUN train
goto END
:RUN
if exist ".venv\Scripts\python.exe" goto VENV
py -3.12 -B -X utf8 gpu_entry.py %1
exit /b %errorlevel%
:VENV
".venv\Scripts\python.exe" -B -X utf8 gpu_entry.py %1
exit /b %errorlevel%
:END
echo.
pause
endlocal
