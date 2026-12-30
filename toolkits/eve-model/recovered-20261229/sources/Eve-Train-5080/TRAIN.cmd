@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
set "KIT=%CD%"
set "EXITCODE=1"
set "OWNED="
set "PSEXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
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
set "UV_NO_CACHE=1"
set "VIRTUAL_ENV="
set "STAGE=check"
echo.
echo   EVE  /  0.8B   Windows NVIDIA   -   136 examples + 22 checks
echo.
echo   保存先を確認してください。SSD 上で起動してください。
echo   "%KIT%"
echo.
if not exist "export.py" goto invalid
if not exist "train.py" goto invalid
if not exist "data\train.jsonl" goto invalid
if not exist "assets.py" goto invalid
if not exist "windows-requirements.txt" goto invalid
if not exist "%PSEXE%" goto failed
"%PSEXE%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $d=New-Object System.IO.DriveInfo ([IO.Path]::GetPathRoot($env:KIT)); $t=New-Object System.IO.DriveInfo ([IO.Path]::GetPathRoot($env:TEMP)); if ($d.Name.Substring(0,2) -eq $env:SystemDrive) {throw 'Extract the entire folder to the external SSD first.'}; if($d.DriveFormat -eq 'FAT32' -or $d.DriveType -notin @('Removable','Fixed')){throw 'Use an external exFAT or NTFS drive. Do not format an existing drive.'}; if($t.AvailableFreeSpace -lt 12GB){throw 'Free space needed on the temporary drive: 12 GiB.'}; Write-Host ('Drive: '+$d.Name+'  '+$d.DriveFormat+'  Free: '+[math]::Round($d.AvailableFreeSpace/1GB,1)+' GiB')"
if errorlevel 1 goto failed
echo.
nvidia-smi.exe --query-gpu=index,name,memory.total,memory.free --format=csv
if errorlevel 1 goto failed
echo.
echo   外付けSSD・店の利用条件を確認してください。学習にGPUを使用します。
echo   初回は元モデル約1.75GBとPython環境を取得します。
echo   外部サービスに学習データを送りません。Eve 本体は変更しません。
echo   このドライブに保存してよければ Y 、中止するには N を押してください。
"%SystemRoot%\System32\choice.exe" /C YN /N /M "[Y/N] "
if errorlevel 2 goto canceled
if not errorlevel 1 goto failed
set "STAGE=temporary-folder"
set "WRK=%TEMP%\EveLoRA-%RANDOM%-%RANDOM%-%RANDOM%"
mkdir "%WRK%" || goto failed
set "OWNED=1"
set "UV_PYTHON_INSTALL_DIR=%WRK%\python"
set "UV_PYTHON_BIN_DIR=%WRK%\bin"
set "HF_HOME=%WRK%\hf"
set "TORCH_HOME=%WRK%\torch"
set "TEMP=%WRK%"
set "TMP=%WRK%"
set "STAGE=uv"
echo [1/4] Python の準備
"%PSEXE%" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $archive=Join-Path $env:WRK 'uv.zip'; Invoke-WebRequest -UseBasicParsing -Uri 'https://files.pythonhosted.org/packages/11/0b/50e13ebc1eedb36d88524b7740f78351be33213073e3faf81ac8925d0c6e/uv-0.9.18-py3-none-win_amd64.whl' -OutFile $archive; if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne 'c82b0e2e36b33e2146fba5f0ae6906b9679b3b5fe6a712e5d624e45e441e58e9') { throw 'uv hash mismatch' }; Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $env:WRK 'uv')"
if errorlevel 1 goto failed
set "UV="
for /r "%WRK%\uv" %%U in (uv.exe) do if exist "%%~fU" set "UV=%%~fU"
if not defined UV goto failed
"%UV%" --version
if errorlevel 1 goto failed
set "PY=%WRK%\venv\Scripts\python.exe"
set "STAGE=python"
"%UV%" --no-config venv --python 3.12 "%WRK%\venv"
if errorlevel 1 goto failed
"%PY%" -B -s -X utf8 corpus.py
if errorlevel 1 goto failed
"%PY%" -B -s -X utf8 assets.py --space-only
if errorlevel 1 goto failed
echo [2/4] CUDA 版 PyTorch と学習ライブラリの準備
set "STAGE=packages"
"%UV%" --no-config pip install --python "%PY%" --only-binary :all: --index-url https://pypi.org/simple -r windows-requirements.txt
if errorlevel 1 goto failed
echo [3/4] GPUと元モデルの確認、追加学習、評価、SSDへの保存とGGUF変換
set "STAGE=training"
"%PY%" -B -s -X utf8 -u train.py
if errorlevel 1 goto failed
echo [4/4] 保存結果の再確認
set "STAGE=verify"
"%PY%" -B -s -X utf8 -u export.py --verify
if errorlevel 1 goto failed
set "EXITCODE=0"
echo.
echo   完了。EVE_GGUF_OK
echo   "%KIT%\runs"
echo   この画面が閉じたら、Windows で SSD を安全に取り外してください。
goto finish
:invalid
echo ZIP の中で実行せず、フォルダを丸ごと外付け SSD に展開してください。
goto failed
:canceled
echo 中止しました。
goto finish
:failed
echo.
echo   未完了。停止した箇所  %STAGE%
echo   上に表示されたエラーを確認してください。PC の制限は変更しないでください。
:finish
if defined OWNED if exist "%WRK%\." rmdir /s /q "%WRK%"
popd
pause
exit /b %EXITCODE%
