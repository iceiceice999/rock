@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Eve - Local Design
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%PS%" goto :failed
if not exist "Eva.txt" goto :failed
if not exist "Check.txt" goto :failed
if not exist "Team.txt" goto :failed
if not exist "Team.schema.json" goto :failed
if /i "%MODEL_KIND%"=="lite" goto :lite
set "WEIGHT_NAME=Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf"
set "WEIGHT_BYTES=4683074400"
set "WEIGHT_SHA=fdf02c16fb654ff60b2c30f1e91573ebc603a7084df3449df89120dca2b18170"
set "WEIGHT_URL=https://huggingface.co/bartowski/Qwen2.5-Coder-7B-Instruct-abliterated-GGUF/resolve/a416f57ecabe9841551055493e6945895e54e135/Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf"
goto :ready
:lite
set "WEIGHT_NAME=nexus-coder-q4_k_m.gguf"
set "WEIGHT_BYTES=986045472"
set "WEIGHT_SHA=dd36d5306a2719cef722abf781cd8418b9cda1d6eef828786f37858e1a99b0cb"
set "WEIGHT_URL=https://huggingface.co/King3Djbl/nexus-coder-GGUF/resolve/3f5f2031783879fbb0a895fc6c34281d451e2618/nexus-coder-q4_k_m.gguf"
echo 軽量版は日本語設計の精度に難があります。試用専用です。
:ready
echo.
echo  EVE   /   %MODE%   /   %WEIGHT_NAME%
echo  モデルの保存先    "%CD%\Eva-data"
echo  初回のみ未取得のモデルをダウンロードします。会話はローカル処理です。
echo  対話終了は /exit です。設計案から作業を自動実行する機能はありません。
echo.
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop';$here=(Get-Location).Path;if($here.StartsWith([IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Extract the full ZIP to a normal folder first.'};$drive=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($here));$bytes=[long]$env:WEIGHT_BYTES;if($drive.DriveFormat -eq 'FAT32' -and $bytes -gt 4294967295){throw 'FAT32. Use LITE.cmd or a different drive. Do not format this drive.'};function ValidateFile($f){ $i=Get-Item -LiteralPath $f;if($i.Length -ne $bytes){throw 'Model length mismatch. Existing files were kept.'};if((Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash -ne $env:WEIGHT_SHA){throw 'Model SHA-256 mismatch. Do not run this file.'} };$folder=Join-Path $here 'Eva-data';[void][IO.Directory]::CreateDirectory($folder);if((Get-Item -LiteralPath $folder).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Use a local Eva-data directory.'};$f=Join-Path $folder $env:WEIGHT_NAME;if(Test-Path -LiteralPath $f){ValidateFile $f} else{ $lock=[IO.File]::Open(($f+'.lock'),'OpenOrCreate','ReadWrite','None');try{ if(Test-Path -LiteralPath $f){throw 'Already downloaded. Start again.'};$part=$f+'.part';[long]$got=0;if(Test-Path -LiteralPath $part){ $i=Get-Item -LiteralPath $part;if($i.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Cannot resume into a link.'};$got=$i.Length };if($got -gt $bytes){throw 'Unexpected partial file length.'};if($drive.AvailableFreeSpace -lt ($bytes-$got+256MB)){throw 'Insufficient space. Use LITE.cmd or a different drive.'};if($got -lt $bytes){ Write-Host ('Hugging Face  '+$got+' / '+$bytes+' bytes');$curl=Join-Path $env:SystemRoot 'System32\curl.exe';& $curl -q --proto '=https' --proto-redir '=https' -fL -C - --retry 3 --connect-timeout 20 --speed-limit 256 --speed-time 90 --progress-bar --max-filesize $bytes -o $part $env:WEIGHT_URL;if($LASTEXITCODE -ne 0){throw 'Transfer interrupted. Start the same launcher to resume.'} };ValidateFile $part;[IO.File]::Move($part,$f) } finally{$lock.Dispose()} };Write-Host 'Model SHA-256 OK'"
if errorlevel 1 goto :failed
if /i "%HARDWARE%"=="cpu" goto :cpu
echo [Vulkan]   GPU の実使用は CHECK.cmd の記録で確認してください。
set "PKG_NAME=llama-b13759-bin-win-vulkan-x64.zip"
set "PKG_BYTES=31213082"
set "PKG_SHA=fd87831806e9cfb0287c46d0d923fd31fc040abbc57b0e3c72177a800963d8b8"
set "LAYERS=auto"
call :run
if not errorlevel 1 goto :done
echo Vulkan 版が終了コード 0 を返さなかったため、CPU 版を試します。
:cpu
echo [CPU]
set "PKG_NAME=llama-b13759-bin-win-cpu-x64.zip"
set "PKG_BYTES=27809255"
set "PKG_SHA=d19bc55b02fa0d1ed29f3b7b5330b3b710a50a1c8bc63321d8b9d47fa9530027"
set "LAYERS=0"
call :run
if errorlevel 1 goto :failed
:done
if /i "%MODE%"=="check" pause
popd
exit /b 0

:run
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop';$here=(Get-Location).Path;$archive=Join-Path $here ('runtime/'+$env:PKG_NAME);if((Get-Item -LiteralPath $archive).Length -ne [long]$env:PKG_BYTES){throw 'Runtime length mismatch.'};if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $env:PKG_SHA){throw 'Runtime SHA-256 mismatch.'};Add-Type -AssemblyName System.IO.Compression.FileSystem;$run=Join-Path ([IO.Path]::GetTempPath()) ('Eva-'+[Guid]::NewGuid().ToString('N'));[void](New-Item -ItemType Directory -Path $run -ErrorAction Stop);$code=1;try{ [IO.Compression.ZipFile]::ExtractToDirectory($archive,$run);$exe=Join-Path $run 'llama-cli.exe';$env:LLAMA_CACHE=$run;$env:LLAMA_ARG_SERVER_BASE=$null;$env:APPDATA=$run;$env:LOCALAPPDATA=$run;$model=Join-Path $here ('Eva-data/'+$env:WEIGHT_NAME);$opt=@('-m',$model,'--offline','-c','8192','-ngl',$env:LAYERS,'--no-display-prompt');if($env:MODE -eq 'check'){ $folder=Join-Path $here ('diagnostics/'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[Guid]::NewGuid().ToString('N').Substring(0,6));[void][IO.Directory]::CreateDirectory($folder);Write-Host $folder;[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$trace=Join-Path $folder 'runtime.log';$report=Join-Path $folder 'result.txt';$devices=(& $exe --offline --list-devices | Out-String);Write-Host $devices;$devices | Set-Content -LiteralPath (Join-Path $folder 'devices.txt') -Encoding UTF8;$opt+=@('--system-prompt-file','Eva.txt','-f','Check.txt','--single-turn','--temp','0','--seed','42','-n','512','--simple-io','--color','off','--log-file',$trace,'--log-verbosity','4','--log-colors','off');$ErrorActionPreference='Continue';& $exe @opt 2> (Join-Path $folder 'diagnostic-stderr.log') | Tee-Object -FilePath $report;$code=$LASTEXITCODE;$ErrorActionPreference='Stop';$raw=if(Test-Path -LiteralPath $trace){Get-Content -LiteralPath $trace -Raw}else{''};$label='GPU offload unconfirmed';if($env:LAYERS -eq '0'){$label='CPU mode'} elseif($raw -match 'offloaded [1-9][0-9]*/[0-9]+ layers to GPU'){$label=$Matches[0]};$info=@($env:WEIGHT_NAME,$env:PKG_NAME,('CLI exit code '+$code),$label);$info | Set-Content -LiteralPath (Join-Path $folder 'summary.txt') -Encoding UTF8;$info | ForEach-Object {Write-Host $_};Write-Host 'Inspect result.txt for the actual answer. No jobs are submitted.' } else{ if($env:MODE -eq 'team'){$opt+=@('--system-prompt-file','Team.txt','--json-schema-file','Team.schema.json','--temp','0')} else{$opt+=@('--system-prompt-file','Eva.txt','--temp','0.2')};$opt+='--no-show-timings';& $exe @opt;$code=$LASTEXITCODE } } finally{ if([IO.Directory]::Exists($run)){[IO.Directory]::Delete($run,$true)} };exit $code"
if errorlevel 1 exit /b 1
exit /b 0

:failed
echo 起動に失敗しました。エラーを確認してください。
echo 通信が途切れた場合は、同じ入口から再開できます。
pause
popd
exit /b 1
