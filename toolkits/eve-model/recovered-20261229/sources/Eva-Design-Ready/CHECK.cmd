@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
if not exist "runtime\launch.cmd" (
 echo Extract the entire ZIP before starting.
 pause
 exit /b 1
)
set "MODEL_KIND=main"
set "MODE=check"
set "HARDWARE=auto"
runtime\launch.cmd
