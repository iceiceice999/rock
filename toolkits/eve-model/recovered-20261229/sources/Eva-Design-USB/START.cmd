@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Eva - Local Design
pushd "%~dp0" || exit /b 1
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "CURL=%SystemRoot%\System32\curl.exe"
if not exist "%PS%" goto :missing
if not exist "%CURL%" goto :missing
if not exist "Eva.txt" goto :needextract
set "MODEL=Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf"
set "MSIZE=4683074400"
set "MHASH=fdf02c16fb654ff60b2c30f1e91573ebc603a7084df3449df89120dca2b18170"
set "MURL=https://huggingface.co/bartowski/Qwen2.5-Coder-7B-Instruct-abliterated-GGUF/resolve/main/Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf"
set "LABEL=Qwen2.5-Coder 7B    4.68 GB"
if /i not "%~1"=="lite" goto :ready
set "MODEL=nexus-coder-q4_k_m.gguf"
set "MSIZE=986045472"
set "MHASH=dd36d5306a2719cef722abf781cd8418b9cda1d6eef828786f37858e1a99b0cb"
set "MURL=https://huggingface.co/King3Djbl/nexus-coder-GGUF/resolve/main/nexus-coder-q4_k_m.gguf"
set "LABEL=NEXUS-Coder 1.5B    986 MB"
:ready
echo.
echo  EVA   /   %LABEL%
echo  保存先    "%CD%\Eva-data"
echo  初回のみ Hugging Face と GitHub から取得します。
echo  会話はローカルで処理します。終了は /exit です。
echo.
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $here=(Get-Location).Path; if ($here.StartsWith([IO.Path]::GetFullPath($env:TEMP).TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) {Write-Host 'Extract ZIP to the SSD first.'; exit 1}; $drive=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($here)); $need=[long]$env:MSIZE; if($drive.DriveFormat -eq 'FAT32' -and $need -gt 4294967295){Write-Host 'FAT32: use LITE.cmd or an exFAT/NTFS drive.'; exit 1}; $p=Join-Path 'Eva-data' $env:MODEL; if(Test-Path -LiteralPath $p){$need=0} elseif(Test-Path -LiteralPath ($p+'.part')){$need=[math]::Max([long]0,($need-(Get-Item -LiteralPath ($p+'.part')).Length))}; if($drive.AvailableFreeSpace -lt ($need+512MB)){Write-Host 'Not enough free space. Try LITE.cmd or another drive.'; exit 1}"
if errorlevel 1 goto :failed
if not exist "Eva-data\" mkdir "Eva-data"
if not exist "Eva-data\" goto :failed
echo [1/3] Windows runtime
call :fetch "llama-b13759-bin-win-vulkan-x64.zip" "31213082" "fd87831806e9cfb0287c46d0d923fd31fc040abbc57b0e3c72177a800963d8b8" "https://github.com/ggml-org/llama.cpp/releases/download/b13759/llama-b13759-bin-win-vulkan-x64.zip"
if errorlevel 1 goto :failed
echo [2/3] %LABEL%
call :fetch "%MODEL%" "%MSIZE%" "%MHASH%" "%MURL%"
if errorlevel 1 goto :failed
echo [3/3] 起動中。入力欄が出たら日本語で依頼してください。
echo  例    エヴァを入口にして、必要な時にノアへ作業を渡す仕組みを設計して
set "LIB=llama-b13759-bin-win-vulkan-x64.zip"
set "MODE=auto"
call :chat
if not errorlevel 1 goto :done
echo GPU で起動できません。CPU 版を試します。
call :fetch "llama-b13759-bin-win-cpu-x64.zip" "27809255" "d19bc55b02fa0d1ed29f3b7b5330b3b710a50a1c8bc63321d8b9d47fa9530027" "https://github.com/ggml-org/llama.cpp/releases/download/b13759/llama-b13759-bin-win-cpu-x64.zip"
if errorlevel 1 goto :failed
set "LIB=llama-b13759-bin-win-cpu-x64.zip"
set "MODE=0"
call :chat
if errorlevel 1 goto :failed
:done
popd
exit /b 0

:chat
setlocal DisableDelayedExpansion
set "RUN=Eva-data\run-%RANDOM%-%RANDOM%-%RANDOM%"
if exist "%RUN%" exit /b 1
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory((Join-Path (Resolve-Path 'Eva-data').Path $env:LIB),[IO.Path]::GetFullPath($env:RUN))"
if errorlevel 1 exit /b 1
set "CLI="
for /r "%RUN%" %%I in (llama-cli.exe) do if exist "%%~fI" set "CLI=%%~fI"
if not defined CLI goto :noexe
set "LLAMA_CACHE=%CD%\%RUN%\cache"
set "APPDATA=%CD%\%RUN%"
set "LOCALAPPDATA=%CD%\%RUN%"
"%CLI%" -m "Eva-data\%MODEL%" --offline -c 8192 -ngl %MODE% --system-prompt-file "Eva.txt" --temp 0.3 --no-show-timings --no-display-prompt
set "RESULT=%errorlevel%"
goto :cleanup
:noexe
echo llama-cli.exe was not found.
set "RESULT=1"
:cleanup
if exist "%RUN%\" rmdir /s /q "%RUN%"
if not "%RESULT%"=="0" exit /b 1
exit /b 0

:fetch
set "TARGET=Eva-data\%~1"
set "SIZE=%~2"
set "HASH=%~3"
set "URL=%~4"
set "ITEM=%TARGET%"
if exist "%TARGET%" goto :verify
set "ITEM=%TARGET%.part"
if not exist "%ITEM%" goto :download
for %%I in ("%ITEM%") do if "%%~zI"=="%SIZE%" goto :verify
echo 中断したダウンロードの続きを取得します。
:download
"%CURL%" -q --proto "=https" --proto-redir "=https" -fL --connect-timeout 20 --speed-limit 256 --speed-time 90 --retry 3 --progress-bar -C - -o "%ITEM%" "%URL%"
if errorlevel 1 exit /b 1
:verify
echo SHA-256   %~1
"%PS%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $f=Get-Item -LiteralPath $env:ITEM; if($f.Length -ne [long]$env:SIZE){Write-Host 'Incomplete file. Retry.';exit 1}; if((Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash -ne $env:HASH){Write-Host 'SHA-256 mismatch. File blocked.';exit 1}; if($env:ITEM -ne $env:TARGET){[IO.File]::Move($f.FullName,[IO.Path]::GetFullPath($env:TARGET))}"
if errorlevel 1 exit /b 1
exit /b 0

:needextract
echo ZIP を SSD にすべて展開し、展開したフォルダーで起動してください。
goto :failed
:missing
echo Requires Windows x64 with curl.exe and Windows PowerShell.
:failed
echo.
echo 起動できませんでした。上のエラーを確認してください。
echo 通信の中断時は同じファイルをもう一度開くと再開できます。
pause
popd
exit /b 1
