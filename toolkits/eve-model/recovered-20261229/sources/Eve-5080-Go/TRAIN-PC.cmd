@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
set "EXITCODE=1"
set "STAGE=保存先の確認"
set "RESTART=0"
if /i "%~nx0"=="RESUME-EVE.cmd" set "RESTART=1"
if /i not "%~d0"=="C:" goto invalid
if /i not "%SystemDrive%"=="C:" goto invalid
if /i not "%SystemRoot:~0,3%"=="C:\" goto invalid
if /i not "%LOCALAPPDATA:~0,3%"=="C:\" goto invalid
set "SOURCE=%~dp0"
set "PATH=%SystemRoot%\System32;%SystemRoot%;%SystemRoot%\System32\WindowsPowerShell\v1.0"
set "PSEXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "KIT=%LOCALAPPDATA%\Eve-%RANDOM%-%RANDOM%-%RANDOM%"
if "%RESTART%"=="1" for %%F in ("%~dp0.") do set "KIT=%%~fF"
echo.
echo   Eve 0.8B  追加学習  PC専用版  156件  39更新
echo   外付けSSDは安全に取り外してから使ってください。
echo   今回の作業場所は "%KIT%" です。
echo.
"%PSEXE%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $d=[System.IO.DriveInfo]::new('C:\'); $min=26GB; if($env:RESTART -eq '1'){$min=1GB; if([IO.Path]::GetDirectoryName($env:KIT) -ne $env:LOCALAPPDATA -or [IO.Path]::GetFileName($env:KIT) -notmatch '^Eve-[0-9]+-[0-9]+-[0-9]+$'){throw 'Wrong resume folder'}}; if($d.DriveType -ne 'Fixed' -or $d.DriveFormat -ne 'NTFS' -or $d.AvailableFreeSpace -lt $min){throw 'Cドライブの形式と空きを確認してください。初回は26 GiB以上必要です。'}; if([IO.Path]::GetFullPath($env:LOCALAPPDATA).TrimEnd([char]92) -ne [Environment]::GetFolderPath('LocalApplicationData')){throw '利用者用フォルダーを確認できません。'}; foreach($path in @($env:LOCALAPPDATA,$env:SOURCE,(Join-Path $env:SOURCE 'data'))){$p=[IO.Path]::GetFullPath($path); if([IO.Path]::GetPathRoot($p) -ne 'C:\'){throw 'C ドライブを使ってください。'}; $parent='C:\'; foreach($part in $p.Substring(3).Split([char]92)) {if(-not $part){continue}; $parent=Join-Path $parent $part; if(([IO.File]::GetAttributes($parent) -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'リンクされたフォルダーは使えません。'}}; $parent=$null}; Write-Host ('C ドライブの空き '+[math]::Round($d.AvailableFreeSpace/1GB,1)+' GiB')"
if errorlevel 1 goto failed
if "%RESTART%"=="1" goto resume
set "STAGE=GPUの確認"
"%SystemRoot%\System32\nvidia-smi.exe" --query-gpu=index,name,memory.total,memory.free --format=csv
if errorlevel 1 goto failed
echo.
"%PSEXE%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $gpu=Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'; $a=(& $gpu --query-gpu=name --format=csv,noheader -i 0); if($LASTEXITCODE -ne 0 -or $a -notmatch 'RTX 5080'){throw 'RTX 5080 (GPU 0) を確認できません。'}"
if errorlevel 1 goto failed
echo   店でGPUの利用とダウンロードが許可されている場合だけ実行してください。
echo   モデルと学習用ソフトをダウンロードします。学習結果は自動で送信しません。
echo   実行記録から再構成した例を含みます。個人の設計書や会話は読み込みません。
echo   共有PCです。個人データを入れないでください。退店時に作業内容が消える場合があります。
if /i "%~1"=="start" goto approved
echo   上の作業場所で開始する場合は Y、中止する場合は N を押してください。
"%SystemRoot%\System32\choice.exe" /C YN /N /M "[Y/N] "
if errorlevel 2 goto canceled
if not errorlevel 1 goto failed
:approved
set "STAGE=新しい作業場所の作成"
mkdir "%KIT%" || goto failed
mkdir "%KIT%\data" || goto failed
set "WRK=%KIT%\w"
mkdir "%WRK%" || goto failed
set "TEMP=%WRK%"
set "TMP=%WRK%"
set "STAGE=学習ファイルの確認"
"%PSEXE%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; foreach($name in @('assets.py','train.py','export.py','corpus.py','takeaway.py','judge_compare.py','generation_probe.py','pipeline.py','system.txt','design_system.txt','windows-requirements.txt','data\train.jsonl','data\eval.jsonl','data\design_train.jsonl','data\design_eval.jsonl')){ $p=Join-Path $env:SOURCE $name; if(([IO.File]::GetAttributes($p) -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'リンクされたファイルは使えません。'}; [IO.File]::Copy($p,(Join-Path $env:KIT $name),$false) }"
if errorlevel 1 goto failed
copy /b /-y "%SOURCE%TRAIN-PC.cmd" "%KIT%\RESUME-EVE.cmd" >nul || goto failed
echo   再開する場合は "%KIT%\RESUME-EVE.cmd"
goto local
:resume
echo   自分がこの席で作った作業場所を再開します。他人のものは実行しないでください。
if not exist "%KIT%\pipeline.py" goto failed
if not exist "%KIT%\w\" goto failed
:local
set "WRK=%KIT%\w"
cd /d "%KIT%" || goto failed
set "CUDA_DEVICE_ORDER=PCI_BUS_ID"
set "CUDA_VISIBLE_DEVICES=0"
set "CUDA_CACHE_PATH=%WRK%\cuda"
set "UV_CACHE_DIR=%WRK%\uv-cache"
set "XDG_CACHE_HOME=%WRK%\cache"
set "UV_NO_CONFIG=1"
set "UV_PYTHON_PREFERENCE=only-managed"
set "HF_TOKEN="
set "HF_HUB_DISABLE_IMPLICIT_TOKEN=1"
set "NO_LOCAL_GGUF="
set "HF_ENDPOINT="
set "UV_HTTP_TIMEOUT=180"
set "UV_LINK_MODE=copy"
set "UV_NO_PYTHON_DOWNLOADS="
set "PYTHONHOME="
set "PYTHONPATH="
set "PYTHONUTF8=1"
set "PYTHONNOUSERSITE=1"
set "UV_NO_CACHE="
set "VIRTUAL_ENV="
set "UV_PYTHON_INSTALL_DIR=%WRK%\python"
set "UV_PYTHON_BIN_DIR=%WRK%\bin"
set "HF_HOME=%WRK%\hf"
set "TORCH_HOME=%WRK%\torch"
set "TEMP=%WRK%"
set "TMP=%WRK%"
set "PY=%WRK%\venv\Scripts\python.exe"
if exist "%WRK%\dependencies-ok.txt" if exist "%PY%" goto run
set "STAGE=準備ツール"
set "ATTEMPT=0"
:boot
set /a ATTEMPT+=1 >nul
set "BOOT=%WRK%\boot-%RANDOM%-%RANDOM%"
mkdir "%BOOT%" || goto failed
echo [1/4] Python の準備
"%PSEXE%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $archive=Join-Path $env:BOOT 'uv.zip'; Invoke-WebRequest -TimeoutSec 180 -UseBasicParsing -Uri 'https://files.pythonhosted.org/packages/11/0b/50e13ebc1eedb36d88524b7740f78351be33213073e3faf81ac8925d0c6e/uv-0.9.18-py3-none-win_amd64.whl' -OutFile $archive; if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne 'c82b0e2e36b33e2146fba5f0ae6906b9679b3b5fe6a712e5d624e45e441e58e9') { throw '取得したファイルの照合値が一致しません。' }; Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $env:BOOT 'uv')"
if errorlevel 1 goto bootretry
set "UV="
for /r "%BOOT%\uv" %%U in (uv.exe) do if exist "%%~fU" set "UV=%%~fU"
if not defined UV goto failed
"%UV%" --version
if errorlevel 1 goto failed
set "PY=%WRK%\venv\Scripts\python.exe"
set "STAGE=Python準備"
if exist "%PY%" goto checkpython
if exist "%WRK%\venv" goto failed
"%UV%" --no-config venv --python 3.12 "%WRK%\venv"
if errorlevel 1 goto bootretry
:checkpython
"%PY%" -B -s -X utf8 corpus.py
if errorlevel 1 goto failed
"%PY%" -B -s -X utf8 assets.py --space-only
if errorlevel 1 goto failed
echo [2/4] CUDA 版 PyTorch と学習ライブラリの準備
set "STAGE=ライブラリ取得"
set "INSTALLTRY=0"
:deps
set /a INSTALLTRY+=1 >nul
"%UV%" --no-config pip install --python "%PY%" --only-binary :all: --index-url https://pypi.org/simple -r windows-requirements.txt
if errorlevel 1 goto depretry
"%PY%" -B -s -X utf8 -c "import torch, peft, transformers, requests, safetensors; from transformers import Qwen3_5ForConditionalGeneration; print('PyTorch',torch.__version__,'Transformers',transformers.__version__)"
if errorlevel 1 goto failed
echo OK>"%WRK%\dependencies-ok.txt"
:run
echo [3/4] GPUと元モデルの確認、追加学習、評価、PCへの保存とGGUF変換
set "STAGE=学習・評価・変換・保存"
"%PY%" -B -s -X utf8 -u pipeline.py
if errorlevel 1 goto failed
echo [4/4] 学習結果と持ち帰り用ZIPの照合完了
set "EXITCODE=0"
echo.
echo   完了。EVE_GGUF_OK
echo   "%KIT%\Eve-Model.zip"
echo   席を離れる前に持ち帰り用ファイルを別の安全な保存先にコピーし、開けることを確認してください。
start "" "%SystemRoot%\explorer.exe" "%KIT%"
goto finish
:bootretry
if %ATTEMPT% GEQ 2 goto failed
echo   準備をもう一度試します。
goto boot
:depretry
if %INSTALLTRY% GEQ 2 goto failed
echo   ライブラリ取得をもう一度試します。
goto deps
:invalid
echo 外付けSSDは使いません。ZIPを C ドライブの新しいフォルダーにすべて展開してください。
goto failed
:canceled
echo 中止しました。
goto finish
:failed
echo 未完了。停止した箇所  %STAGE%
if defined KIT if exist "%KIT%\RESUME-EVE.cmd" echo 同じ作業の再開は "%KIT%\RESUME-EVE.cmd"
if defined KIT if exist "%KIT%\Eve-Adapter.zip.sha256" echo 学習の差分は "%KIT%\Eve-Adapter.zip"
echo 表示されたエラーを確認してください。PC の制限を変更しないでください。
:finish
if /i not "%~1"=="start" pause
exit /b %EXITCODE%
