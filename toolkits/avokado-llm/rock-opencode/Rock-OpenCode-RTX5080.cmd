@echo off
setlocal DisableDelayedExpansion
set "ROCK_SETUP_FILE=%~f0"
set "ROCK_SETUP_PROJECT=%~1"
set "ROCK_SETUP_MODE=%~2"
if /I "%~1"=="--check" set "ROCK_SETUP_MODE=--check"
powershell.exe -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; try { $lines=[IO.File]::ReadAllLines($env:ROCK_SETUP_FILE); $i=[Array]::IndexOf($lines,'# BEGIN POWERSHELL'); if($i -lt 0){throw 'Setup payload is missing.'}; $script=[scriptblock]::Create(($lines[($i+1)..($lines.Length-1)] -join [Environment]::NewLine)); & $script -ProjectPath $env:ROCK_SETUP_PROJECT -ModelPath $env:ROCK_GGUF -CheckOnly:($env:ROCK_SETUP_MODE -eq '--check'); exit 0 } catch { Write-Error $_ -ErrorAction Continue; exit 1 }"
if not errorlevel 1 exit /b 0
if /I not "%ROCK_SETUP_MODE%"=="--check" pause
exit /b 1
# BEGIN POWERSHELL
[CmdletBinding()]
param(
    [string] $ProjectPath,
    [string] $ModelPath,
    [switch] $CheckOnly
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
if ($env:OS -ne 'Windows_NT' -or -not [Environment]::Is64BitOperatingSystem -or
    $env:PROCESSOR_ARCHITECTURE -ne 'AMD64') {
    throw 'Run this script in 64-bit PowerShell on Windows x64.'
}
$repoUrl = 'https://github.com/iceiceice999/rock.git'
$root = Join-Path $env:LOCALAPPDATA 'OpenCode-RTX5080'
$openCodeHome = Join-Path $root 'opencode-2.6.7'
$llamaHome = Join-Path $root 'llama-b12939-cuda'
$configHome = Join-Path $root 'rock-config'
$openCode = Join-Path $openCodeHome 'opencode.exe'
$llama = Join-Path $llamaHome 'llama-server.exe'
$modelName = 'Huihui-Qwen3.5-9B-abliterated.Q8_0.gguf'
$modelHash = '9df7ce00f4df74344dd788ade97c412ef9850e58b44ff337e56fbf07be24a97f'
$modelUrl = "https://huggingface.co/mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF/resolve/419ca34f424adbd9276c09e0271cb6b718e8da1d/$modelName"
$endpoint = 'http://127.0.0.1:52593'
$port = 52593
$utf8 = New-Object System.Text.UTF8Encoding($false)
$curl = (Get-Command curl.exe -CommandType Application).Source
$tar = (Get-Command tar.exe -CommandType Application).Source

$nvidia = Get-Command nvidia-smi.exe -CommandType Application -ErrorAction SilentlyContinue
if (-not $nvidia) { throw 'Install the NVIDIA driver for the RTX 5080 first. nvidia-smi was not found.' }
$gpus = @(& $nvidia.Source '--query-gpu=uuid,name' '--format=csv,noheader')
$gpuIds = @($gpus | Where-Object { $_ -match ',\s*NVIDIA GeForce RTX 5080\s*$' } |
    ForEach-Object { ($_ -split ',', 2)[0].Trim() })
if ($LASTEXITCODE -ne 0 -or -not $gpuIds.Count) {
    throw 'The NVIDIA driver did not report a GeForce RTX 5080.'
}

function Get-Sha256($Path) {
    $file = [IO.File]::OpenRead($Path)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($file)).Replace('-', '') }
    finally { $sha.Dispose(); $file.Dispose() }
}

function Expand-ToolArchive($Archive, $Directory) {
    New-Item -ItemType Directory -Path $Directory -Force | Out-Null
    & $tar -xf $Archive -C $Directory
    if ($LASTEXITCODE -ne 0) { throw "Could not unpack $Archive" }
}

function Get-VerifiedDownload($Url, $Destination, $Sha256) {
    $partial = "$Destination.part"
    if (Test-Path -LiteralPath $Destination) {
        if ((Get-Sha256 $Destination) -ne $Sha256) {
            throw "Checksum mismatch: $Destination"
        }
        return
    }
    if ((Test-Path -LiteralPath $partial) -and
        (Get-Sha256 $partial) -eq $Sha256) {
        Move-Item -LiteralPath $partial -Destination $Destination
        return
    }
    Write-Host "Downloading $(Split-Path -Leaf $Destination) ..."
    & $curl --fail --location --retry 2 --continue-at '-' --output $partial $Url
    if ($LASTEXITCODE -ne 0) { throw "Download interrupted. Rerun this script to resume: $partial" }
    if ((Get-Sha256 $partial) -ne $Sha256) {
        throw "Checksum mismatch. Move the invalid partial file aside before retrying: $partial"
    }
    Move-Item -LiteralPath $partial -Destination $Destination
}

function Get-LocalModelId {
    $response = & $curl --noproxy 127.0.0.1 --fail --silent --max-time 3 "$endpoint/v1/models" 2>$null
    if ($LASTEXITCODE -ne 0) { return }
    $catalog = $response | ConvertFrom-Json
    if ($catalog.data) { return [string] $catalog.data[0].id }
}

# A previous path is a convenience only. It never authorizes a model.
$stampFile = Join-Path $root 'model.json'
$stamp = if (Test-Path -LiteralPath $stampFile) { Get-Content -LiteralPath $stampFile -Raw | ConvertFrom-Json }
$downloadModel = -not $ModelPath -and -not $stamp.path
if (-not $ModelPath) {
    $ModelPath = if ($stamp.path) { $stamp.path } else { Join-Path $root $modelName }
}
if ($CheckOnly) {
    Write-Host "Detected NVIDIA GeForce RTX 5080. Expected model: $modelName"
    if (-not (Test-Path -LiteralPath $ModelPath -PathType Leaf)) { throw 'Model not installed.' }
    if ((Get-Sha256 $ModelPath) -ne $modelHash) { throw 'Model checksum mismatch.' }
    Write-Host 'Model verified. This check did not install or launch software.'
    return
}
Write-Host "Unfiltered local model: $modelName (9.5 GB)"
Write-Host "SHA-256: $modelHash"
Write-Host 'Safeguards are reduced. Outputs may be inappropriate or inaccurate.'
Write-Host 'Not suitable for minors or public display. Review outputs and follow applicable laws.'
Write-Host 'This permission applies only to this model and run. It does not authorize training.'
if ([Console]::IsInputRedirected -or (Read-Host 'Type YES to allow this model to be downloaded if needed and run') -cne 'YES') {
    throw 'Model use was not approved. Setup stopped.'
}

New-Item -ItemType Directory -Force -Path $root, $configHome | Out-Null

$git = Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue
if ($git) {
    $gitExe = $git.Source
} else {
    $gitHome = Join-Path $root 'mingit-2.56.1.2'
    $gitExe = Join-Path $gitHome 'cmd\git.exe'
    if (-not (Test-Path -LiteralPath $gitExe)) {
        $name = 'MinGit-2.56.1.2-64-bit.zip'
        $archive = Join-Path $root $name
        Get-VerifiedDownload "https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.2/$name" $archive 'e9a9cad9be796c049d2bf709aadb728d85615011675b8e0c67548bda66f30d28'
        Expand-ToolArchive $archive $gitHome
    }
    $env:Path = "$(Split-Path -Parent $gitExe);$env:Path"
}

function Test-RockOrigin($Directory) {
    $origin = & $gitExe -C $Directory config --get remote.origin.url 2>$null
    return $LASTEXITCODE -eq 0 -and $origin -match '^(https://github\.com/|git@github\.com:)iceiceice999/rock(\.git)?/?$'
}

if (-not $ProjectPath -and $env:ROCK_SETUP_FILE) {
    $installerDirectory = Split-Path -Parent $env:ROCK_SETUP_FILE
    if (Test-RockOrigin $installerDirectory) {
        $ProjectPath = & $gitExe -C $installerDirectory rev-parse --show-toplevel
        if ($LASTEXITCODE -ne 0) { throw 'Could not locate the Rock working tree.' }
    }
}
if (-not $ProjectPath) { $ProjectPath = Join-Path $env:USERPROFILE 'source\rock' }
$project = [IO.Path]::GetFullPath($ProjectPath)
if (-not (Test-Path -LiteralPath $project)) {
    $parent = Split-Path -Parent $project
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
    Write-Host "Cloning $repoUrl to $project ..."
    & $gitExe -c core.longpaths=true clone --depth 1 --single-branch --branch main -- $repoUrl $project
    if ($LASTEXITCODE -ne 0) { throw 'GitHub clone did not complete. See the Git output above.' }
}
if (-not (Test-RockOrigin $project) -or -not (Test-Path -LiteralPath (Join-Path $project 'scripts\map.mjs'))) {
    throw "Expected the root of an iceiceice999/rock checkout: $project"
}

$nodeName = 'node-v24.24.0-win-x64'
$nodeHome = Join-Path $root $nodeName
$npm = Join-Path $nodeHome 'npm.cmd'
if (-not (Test-Path -LiteralPath $npm)) {
    $archive = Join-Path $root "$nodeName.zip"
    Get-VerifiedDownload "https://nodejs.org/dist/v24.24.0/$nodeName.zip" $archive '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
    Expand-ToolArchive $archive $root
}
$env:Path = "$nodeHome;$env:Path"
if (-not (Test-Path -LiteralPath (Join-Path $project 'node_modules\.package-lock.json'))) {
    Write-Host 'Installing the Rock repository dependencies ...'
    Push-Location -LiteralPath $project
    try {
        & $npm ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'npm ci did not complete. See the npm output above.' }
    } finally { Pop-Location }
}

if ($downloadModel -and -not (Test-Path -LiteralPath $ModelPath)) {
    Get-VerifiedDownload $modelUrl $ModelPath $modelHash
}
$model = Get-Item -LiteralPath $ModelPath
Write-Host 'Verifying the exact GGUF model requested for this run ...'
if ($model.Length -ne 9527502208 -or (Get-Sha256 $model.FullName) -ne $modelHash) {
    throw "The selected file does not match the approved Huihui model: $ModelPath"
}
$stampJson = @{ path = $model.FullName; sha256 = $modelHash } | ConvertTo-Json
[IO.File]::WriteAllText($stampFile, $stampJson, $utf8)

if (-not (Test-Path -LiteralPath $openCode -PathType Leaf)) {
    $zipName = 'opencode-windows-x64.zip'
    $archive = Join-Path $root $zipName
    Get-VerifiedDownload "https://github.com/anomalyco/opencode/releases/download/v2.6.7/$zipName" $archive 'f0714eb89b2dc8390b75f1a739f7ac6bd1a873b046db6673672dd9d8d939f1c2'
    Expand-ToolArchive $archive $openCodeHome
}

$llamaReady = Join-Path $llamaHome 'installed.txt'
if (-not (Test-Path -LiteralPath $llamaReady) -or -not (Test-Path -LiteralPath $llama)) {
    $archives = [ordered]@{
        'llama-b12939-bin-win-cuda-12.4-x64.zip' = '811c10c86ebef91d22bc03cf74c031f6f34f7fdfd1861002525cce0d5e05417b'
        'cudart-llama-bin-win-cuda-12.4-x64.zip' = '8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6'
    }
    foreach ($name in $archives.Keys) {
        $archive = Join-Path $root $name
        Get-VerifiedDownload "https://github.com/ggml-org/llama.cpp/releases/download/b12939/$name" $archive $archives[$name]
        Expand-ToolArchive $archive $llamaHome
    }
    if (-not (Test-Path -LiteralPath $llama)) { throw 'llama-server.exe was missing from the unpacked release.' }
    [IO.File]::WriteAllText($llamaReady, 'b12939 CUDA 12.4', $utf8)
}

$deviceList = & $llama --list-devices | Out-String
$device = [regex]::Match($deviceList, '(?m)^\s*(CUDA\d+):\s+NVIDIA GeForce RTX 5080\b')
if ($LASTEXITCODE -ne 0 -or -not $device.Success) { throw 'llama.cpp did not find the RTX 5080 CUDA device.' }

$modelAlias = "huihui-$modelHash"
$serverArgs = @('-m', ('"' + $model.FullName + '"'), '--alias', $modelAlias, '--host', '127.0.0.1',
        '--port', $port, '--jinja', '-c', '8192', '-np', '1', '--reasoning-budget', '0',
        '--device', $device.Groups[1].Value, '--n-gpu-layers', 'all', '--fit', 'off')
function Assert-LocalServer([int] $ExpectedPid) {
    $connections = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop)
    if ($connections.Count -ne 1 -or $connections[0].LocalAddress -ne '127.0.0.1' -or
        $connections[0].OwningProcess -ne $ExpectedPid) {
        throw 'The local listener has changed. No existing process was stopped.'
    }
    $proc = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $ExpectedPid"
    $expectedArgs = ' ' + ($serverArgs -join ' ')
    if (-not $proc -or $proc.ExecutablePath -ne $llama -or -not $proc.CommandLine -or
        -not $proc.CommandLine.EndsWith($expectedArgs, [StringComparison]::Ordinal) -or
        -not $proc.CreationDate -or $proc.CreationDate.ToUniversalTime() -lt $model.LastWriteTimeUtc) {
        throw 'The running server does not match this launcher and model version.'
    }
}

$server = $null
try {
    $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($listener) {
        $owner = Get-Process -Id ($listener | Select-Object -First 1 -ExpandProperty OwningProcess)
        Assert-LocalServer $owner.Id
    } else {
        if (Get-Process -Name 'llama-server' -ErrorAction SilentlyContinue) {
            throw 'A different llama-server is already running. Close it before starting another model.'
        }
        $gpuId = $gpuIds[0]
        $freeMiB = (& $nvidia.Source "--id=$gpuId" '--query-gpu=memory.free' '--format=csv,noheader,nounits' | Out-String).Trim()
        if ($LASTEXITCODE -ne 0 -or $freeMiB -notmatch '^\d+$') { throw 'Could not check available RTX 5080 VRAM.' }
        while ([int] $freeMiB -lt 10240) {
            $message = "The RTX 5080 has $freeMiB MiB free. Qwen needs approximately 10 GiB free."
            Write-Host "$message Waiting for GPU work to finish ..."
            Start-Sleep -Seconds 20
            $freeMiB = (& $nvidia.Source "--id=$gpuId" '--query-gpu=memory.free' '--format=csv,noheader,nounits' | Out-String).Trim()
            if ($LASTEXITCODE -ne 0 -or $freeMiB -notmatch '^\d+$') { throw 'Could not check available RTX 5080 VRAM.' }
        }
        $server = Start-Process -FilePath $llama -ArgumentList $serverArgs -WorkingDirectory $llamaHome `
            -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root 'llama.log') `
            -RedirectStandardError (Join-Path $root 'llama-error.log')
    }

    $deadline = (Get-Date).AddMinutes(8)
    $modelId = Get-LocalModelId
    if (-not $modelId) { Write-Host 'Waiting for Qwen to load on the RTX 5080 ...' }
    while (-not $modelId -and (Get-Date) -lt $deadline -and (-not $server -or -not $server.HasExited)) {
        Start-Sleep -Seconds 2
        $modelId = Get-LocalModelId
    }
    if (-not $modelId) { throw "The local model did not start. Check $(Join-Path $root 'llama-error.log')." }
    if ($modelId -cne $modelAlias) {
        throw "The existing local server is serving a different model: $modelId"
    }
    $processId = if ($server) { $server.Id } else { $owner.Id }
    Assert-LocalServer $processId
    $gpuProcesses = @(& $nvidia.Source '--query-compute-apps=gpu_uuid,pid' '--format=csv,noheader')
    $isOn5080 = $gpuProcesses | Where-Object {
        $parts = $_ -split ',\s*', 2
        $parts[0] -in $gpuIds -and $parts[1] -eq [string] $processId
    }
    if (-not $isOn5080) { throw "llama-server (PID $processId) was not visible on the RTX 5080." }

    $json = @'
{
  "model": "local/qwen35-9b",
  "default_agent": "local-build",
  "shell": "powershell.exe",
  "share": "disabled",
  "update": "disable",
  "websearch": false,
  "formatter": false,
  "lsp": false,
  "policies": [
    { "action": "provider.use", "resource": "*", "effect": "deny" },
    { "action": "provider.use", "resource": "local", "effect": "allow" },
    { "action": "mcp.use", "resource": "*", "effect": "deny" },
    { "action": "plugin.use", "resource": "*", "effect": "deny" },
    { "action": "skill.use", "resource": "*", "effect": "deny" }
  ],
  "providers": {
    "local": {
      "name": "Local RTX 5080",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "http://127.0.0.1:52593/v1", "encoding": "none" },
      "body": { "chat_template_kwargs": { "enable_thinking": false } },
      "models": {
        "qwen35-9b": {
          "modelID": "",
          "name": "Huihui Qwen3.5 9B unfiltered (RTX 5080)",
          "capabilities": { "tools": true, "freeform": [], "input": ["text"], "output": ["text"] },
          "limit": { "context": 8192, "output": 2048 }
        }
      }
    }
  },
  "agents": {
    "local-build": {
      "mode": "primary",
      "model": "local/qwen35-9b",
      "system": "You are a coding agent working on iceiceice999/rock on Windows. For repository work, start at AGENTS.md and use node scripts/map.mjs with the relevant area: eve, noah, sites, amc or the area the guide indicates. Read the named source and design files before changing them. Use local Qwen for every task. Follow the user's requested scope, preserve other edits, run focused tests in PowerShell and report actual results in the user's language. Git and npm are available."
    }
  },
  "permissions": [
    { "action": "*", "resource": "*", "effect": "deny" },
    { "action": "read", "resource": "*", "effect": "allow" },
    { "action": "read", "resource": "*.env*", "effect": "ask" },
    { "action": "edit", "resource": "*", "effect": "allow" },
    { "action": "glob", "resource": "*", "effect": "allow" },
    { "action": "grep", "resource": "*", "effect": "allow" },
    { "action": "question", "resource": "*", "effect": "allow" },
    { "action": "shell", "resource": "*", "effect": "ask" }
  ]
}
'@
    $config = $json | ConvertFrom-Json
    $config.providers.local.models.'qwen35-9b'.modelID = $modelId
    [IO.File]::WriteAllText((Join-Path $configHome 'opencode.json'), ($config | ConvertTo-Json -Depth 15), $utf8)

    $env:OPENCODE_CONFIG_DIR = $configHome
    $env:OPENCODE_DISABLE_PROJECT_CONFIG = '1'
    $env:OPENCODE_DISABLE_FREE_MODELS = '1'
    $env:OPENCODE_DISABLE_MODELS_FETCH = '1'
    Push-Location -LiteralPath $project
    try {
        $models = @(& $openCode models --standalone | Where-Object { $_ -match '\S' })
        if ($LASTEXITCODE -ne 0 -or $models.Count -ne 1 -or $models[0].Trim() -ne 'local/qwen35-9b') {
            throw 'OpenCode did not load the local-only model configuration.'
        }
        Write-Host "Ready: local/qwen35-9b at $endpoint, project $project"

        $installedLauncher = Join-Path $root 'Rock-OpenCode-RTX5080.cmd'
        if ($env:ROCK_SETUP_FILE -and $env:ROCK_SETUP_FILE -ne $installedLauncher) {
            Copy-Item -LiteralPath $env:ROCK_SETUP_FILE -Destination $installedLauncher -Force
        }
        $desktop = [Environment]::GetFolderPath('DesktopDirectory')
        if ($desktop -and (Test-Path -LiteralPath $installedLauncher)) {
            $shell = New-Object -ComObject WScript.Shell
            $shortcut = $shell.CreateShortcut((Join-Path $desktop 'Rock OpenCode RTX 5080.lnk'))
            $shortcut.TargetPath = $installedLauncher
            $shortcut.Arguments = '"' + $project + '"'
            $shortcut.WorkingDirectory = $project
            $shortcut.IconLocation = "$openCode,0"
            $shortcut.Save()
        }
        Assert-LocalServer $processId
        & $openCode --standalone
        if ($LASTEXITCODE -ne 0) { throw "OpenCode exited with code $LASTEXITCODE." }
    } finally {
        Pop-Location
    }
} finally {
    # Use only the process handle returned by our own Start-Process.
    # A previously running server belongs to its original session.
    if ($null -ne $server) {
        try {
            if (-not $server.HasExited) {
                try { $server.Kill() }
                catch [System.InvalidOperationException] {
                    if (-not $server.HasExited) { throw }
                }
                if (-not $server.WaitForExit(10000)) {
                    throw 'The model process did not stop within 10 seconds.'
                }
            }
        } finally {
            $server.Dispose()
        }
    }
}
