@echo off
setlocal DisableDelayedExpansion
if not exist "%~dp0START.cmd" (
  echo Extract the full ZIP to your SSD first.
  pause
  exit /b 1
)
"%~dp0START.cmd" lite
