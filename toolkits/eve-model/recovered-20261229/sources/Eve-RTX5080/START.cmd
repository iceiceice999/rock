@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Eve - RTX 5080
pushd "%~dp0" || exit /b 1
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "CURL=%SystemRoot%\System32\curl.exe"
set "NODE_OPTIONS="
set "NODE_PATH="
set "NODE_EXTRA_CA_CERTS="
set "NODE_USE_ENV_PROXY="
set "EVE_ACCEPTED_SHA="
if not exist "scripts\eve-team-design.mjs" goto :extract
if not exist "eve.mjs" goto :extract
if not exist "%CURL%" goto :missing
if not exist "%PS%" goto :missing
echo.
echo    Eve   /   RTX 5080   /   Windows x64
echo    Huihui-Qwen3.5-9B-abliterated  Q6_K   7.36 GB
echo.
echo    保存先  "%CD%\Eve-data"
echo    初回は Node.js、llama.cpp、指定したモデルを公式の配布ページから取得します。
echo    この無検閲版は拒否を弱めた第三者の改変モデルです。誤りや不適切な答えがあり得ます。
echo    設計案だけを作ります。端末の操作、費用の発生、外部への依頼文送信はしません。
echo    共有席では実名、顧客資料、パスワードなどを入力しないでください。
echo    18歳以上で、この端末の使用許可があり、このモデルの利用に同意する場合のみ Y を押してください。
echo.
"%SystemRoot%\System32\choice.exe" /c YN /n /m "  Y = 同意して開始   N = 中止  "
if errorlevel 2 goto :cancel
if not errorlevel 1 goto :cancel
set "EVE_ACCEPTED_SHA=c57ef5dc56ead87f054e808c14e4edbd4be60b3a32717cc38ea54e90dc296d2c"
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $p=(Get-Location).Path; if($p.StartsWith([IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){Write-Host 'Extract all files to a permanent folder.';exit 1}; $d=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($p)); if($d.DriveFormat -eq 'FAT32'){Write-Host 'FAT32 cannot hold this file. Choose NTFS or exFAT.';exit 1}; if($d.AvailableFreeSpace -lt 512MB){Write-Host 'Not enough free space.';exit 1}"
if errorlevel 1 goto :failed
if not exist "Eve-data\" mkdir "Eve-data"
if not exist "Eve-data\" goto :failed
set "N=Eve-data\node-v24.24.0.exe"
if exist "%N%" goto :verify
echo    Node.js を取得しています...
"%CURL%" -q --fail --location --proto "=https" --proto-redir "=https" --retry 2 --connect-timeout 20 --progress-bar --output "%N%.part" "https://nodejs.org/dist/v24.24.0/win-x64/node.exe"
if errorlevel 1 goto :failed
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; if((Get-FileHash -LiteralPath ($env:N+'.part') -Algorithm SHA256).Hash -ne '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'){exit 1}"
if errorlevel 1 goto :hash
move /y "%N%.part" "%N%" >nul
if errorlevel 1 goto :failed
:verify
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; if((Get-FileHash -LiteralPath $env:N -Algorithm SHA256).Hash -ne '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'){exit 1}"
if errorlevel 1 goto :hash
"%N%" "eve.mjs" --accepted-9b
if errorlevel 1 goto :failed
:cancel
popd
exit /b 0
:extract
echo ZIP を右クリックして「すべて展開」してから START.cmd を開いてください。
goto :failed
:hash
echo Node.js の SHA-256 が一致しません。実行しません。
goto :failed
:missing
echo Windows 標準の curl.exe と Windows PowerShell が必要です。
:failed
echo 直前のエラーを確認してください。店の制限やセキュリティ設定は変更しないでください。
pause
popd
exit /b 1
