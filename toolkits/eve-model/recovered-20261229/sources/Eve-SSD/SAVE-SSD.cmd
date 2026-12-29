@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Eve - Save and verify model
pushd "%~dp0" || exit /b 1
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "CURL=%SystemRoot%\System32\curl.exe"
set "GGUF=Huihui-Qwen3.5-9B-abliterated.Q6_K.gguf"
set "H=c57ef5dc56ead87f054e808c14e4edbd4be60b3a32717cc38ea54e90dc296d2c"
set "COUNT=7359260032"
set "SOURCE=https://huggingface.co/mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF/resolve/72b59c53830374ec9b1268cdd422d8d086017952/%GGUF%"
if not exist "%PS%" goto :missing
if not exist "START.cmd" goto :extract
if not exist "runtime.mjs" goto :extract
set "ROOTDIR=%CD%"
set "DST=%CD%\Eve-data\%GGUF%"
if not exist "%DST%" if exist "%CD%\%GGUF%" set "DST=%CD%\%GGUF%"
echo.
echo  Eve   /   無検閲 9B   /   保存と照合のみ
echo  端末へのインストールやモデルの実行は行いません。
echo  保存・確認先  "%DST%"
echo.
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $p=$env:ROOTDIR; $root=[IO.Path]::GetPathRoot($p); if($p.StartsWith([IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){Write-Host 'Extract the ZIP onto your SSD first.'; exit 1}; if($root.TrimEnd('\') -eq $env:SystemDrive){Write-Host 'System drive. Move the entire Eve-SSD folder to your external SSD first.';exit 1}; $d=[IO.DriveInfo]::new($root); Write-Host ('Drive {0}  {1}  {2}  Free {3:N1} GB' -f $root,$d.VolumeLabel,$d.DriveFormat,($d.AvailableFreeSpace/1e9)); if($d.DriveFormat -notin @('NTFS','exFAT')){Write-Host 'Use exFAT or NTFS. Do not format your drive.';exit 1}; $part=$env:DST+'.part'; $n=[int64]$env:COUNT; if(Test-Path -LiteralPath $env:DST){Write-Host 'Already present. Verify only.';exit 0}; if(Test-Path -LiteralPath $part){$n-=(Get-Item -LiteralPath $part).Length}; if($n -lt 0 -or $d.AvailableFreeSpace -lt ($n+128MB)){Write-Host 'Check partial file or free space.';exit 1}; Write-Host ('Download needed: {0:N2} GB' -f ($n/1e9))"
if errorlevel 1 goto :fail
echo  表示されたドライブが自分のSSDであることを確認してください。
echo  未取得のときはHugging Faceから最大約7.36GBを取得します。
echo  未成年には向かず、誤りや不適切な回答があり得る第三者改変版です。
echo  18歳以上で店の許可があり、上記に同意する場合だけ Y。
"%SystemRoot%\System32\choice.exe" /c YN /n /m "  Y = 保存または照合   N = 中止  "
if errorlevel 2 goto :cancel
if not errorlevel 1 goto :cancel
if exist "%DST%" goto :check
if not exist "Eve-data\" mkdir "Eve-data"
if not exist "Eve-data\" goto :fail
if exist "%DST%.part" for %%F in ("%DST%.part") do if "%%~zF"=="%COUNT%" goto :part
if not exist "%CURL%" goto :missing
"%CURL%" -q --fail --location --proto "=https" --proto-redir "=https" --connect-timeout 20 --retry 2 --speed-limit 1024 --speed-time 90 --progress-bar --continue-at - --output "%DST%.part" "%SOURCE%"
if errorlevel 1 goto :network
:part
set "CHECK=%DST%.part"
goto :hash
:check
set "CHECK=%DST%"
:hash
echo  ファイルのサイズと SHA-256 を確認しています。SSDは抜かないでください。
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $p=$env:CHECK; if((Get-Item -LiteralPath $p).Length -ne [long]$env:COUNT){exit 1}; if((Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash -ne $env:H){exit 1}; if($p -ne $env:DST){[IO.File]::Move($p,$env:DST)}; if(-not [IO.File]::Exists($env:DST)){exit 1}"
if errorlevel 1 goto :badfile
echo.
echo  EVE_FILE_OK    7,359,260,032 bytes    SHA-256 OK
echo  "%DST%"
echo  モデル保存済み。GPUで試す場合は同じフォルダーの START.cmd を開きます。
pause
:cancel
popd
exit /b 0
:network
echo  取得が止まりました。ネットワークと店の利用条件を確認してください。
echo  途中の .part は残ります。再度 SAVE-SSD.cmd を開くと再開を試みます。
goto :fail
:badfile
echo  サイズ、照合、または保存に失敗しました。元のファイルは上書きしていません。
echo  ファイルの使用を中止してください。破損時は別の空フォルダーに展開し直してください。
goto :fail
:missing
echo  Windows PowerShell または標準の curl.exe が使えません。
goto :fail
:extract
echo  ZIP内からは起動しないでください。SSDへ「すべて展開」してから開きます。
:fail
echo  保存完了を確認できません。SSDのドライブ名、形式、空き容量を確認してください。
echo  初期化はしないでください。店の設定変更も不要です。
pause
popd
exit /b 1
