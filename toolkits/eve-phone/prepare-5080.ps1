$ErrorActionPreference = 'Stop'

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if ((Split-Path -Qualifier $RepoRoot).ToUpperInvariant() -ne 'C:') {
  throw "The RTX 5080 workflow must use the local C: drive. Current checkout: $RepoRoot"
}
$RunsRoot = Join-Path (Split-Path $RepoRoot -Parent) 'eve-phone-runs'
$PyRoot = Join-Path $RunsRoot 'py'
$BaseRoot = Join-Path $RunsRoot 'base'
New-Item -ItemType Directory -Force -Path $RunsRoot | Out-Null

if (-not (Get-Command uv.exe -ErrorAction SilentlyContinue) -and -not (Get-Command uv -ErrorAction SilentlyContinue)) {
  Write-Host 'Installing uv for the current Windows user...'
  irm https://astral.sh/uv/install.ps1 | iex
}
$UvCommand = Get-Command uv.exe -ErrorAction SilentlyContinue
if (-not $UvCommand) { $UvCommand = Get-Command uv -ErrorAction SilentlyContinue }
if (-not $UvCommand) {
  $UvCandidate = Join-Path $env:USERPROFILE '.local\bin\uv.exe'
  if (Test-Path $UvCandidate) { $Uv = $UvCandidate } else { throw 'uv was not found after installation.' }
} else { $Uv = $UvCommand.Source }

if (-not (Test-Path (Join-Path $PyRoot 'Scripts\python.exe'))) {
  & $Uv venv --python 3.12 $PyRoot
  if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python 3.12 environment.' }
}
$Python = Join-Path $PyRoot 'Scripts\python.exe'
& $Uv pip install --python $Python torch==2.16.0 --index-url https://download.pytorch.org/whl/cu132
if ($LASTEXITCODE -ne 0) { throw 'Could not install the pinned CUDA PyTorch build.' }
& $Uv pip install --python $Python transformers==5.27.1 peft==0.22.0 accelerate safetensors sentencepiece gguf
if ($LASTEXITCODE -ne 0) { throw 'Could not install the task-420 training packages.' }

$env:HF_HUB_DISABLE_TELEMETRY = '1'
$Code = @"
from huggingface_hub import snapshot_download
snapshot_download(repo_id='huihui-ai/Huihui-Qwen3.5-0.8B-abliterated', revision='4813135658fe51b2e535b8e77927d2f23909ce42', local_dir=r'$BaseRoot')
"@
& $Python -c $Code
if ($LASTEXITCODE -ne 0) { throw 'Pinned 0.8B base download failed.' }

$Weights = Join-Path $BaseRoot 'model.safetensors-00001-of-00001.safetensors'
if (-not (Test-Path $Weights)) { throw "Missing pinned base weights: $Weights" }
$Item = Get-Item $Weights
if ($Item.Length -ne 1746942600) { throw "Unexpected base model byte count: $($Item.Length)" }
$Hash = (Get-FileHash -Algorithm SHA256 $Weights).Hash.ToLowerInvariant()
if ($Hash -ne '37b0b6be0bf8e4d4ac025e229872d894d43d2b0cb946cfe237b1e60f154013ea') {
  throw "Pinned base SHA-256 mismatch: $Hash"
}

$NvidiaSmi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
if (-not $NvidiaSmi) { $NvidiaSmi = Get-Command nvidia-smi -ErrorAction SilentlyContinue }
if (-not $NvidiaSmi) { throw 'nvidia-smi is unavailable. Install or repair the NVIDIA driver first.' }
$Gpu = & $NvidiaSmi.Source --query-gpu=name,memory.free --format=csv,noheader,nounits | Select-Object -First 1
if ($Gpu -notmatch 'RTX 5080') { throw "RTX 5080 not detected; no training was started. Detected: $Gpu" }
$Probe = & $Python -c "import torch; print(torch.cuda.is_available()); print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'NO CUDA')"
if ($LASTEXITCODE -ne 0 -or $Probe.Count -lt 2 -or $Probe[0] -ne 'True' -or $Probe[1] -notmatch 'RTX 5080') {
  throw "PyTorch cannot use the RTX 5080; no CPU fallback is allowed. Result: $($Probe -join ' / ')"
}
Write-Host "Prepared pinned 0.8B base and CUDA environment on $Gpu"
Write-Host "Runtime files: $RunsRoot (outside the Git checkout)"
Write-Host 'Next: review the teacher bank, generate train/valid/test, then run RUN-0.8B.cmd.'
