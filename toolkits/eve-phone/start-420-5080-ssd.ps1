$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version Latest
$rev = '0fb93e126266064bcbdf8ee881dcdf6ee1e20509'
$raw = "https://raw.githubusercontent.com/iceiceice999/rock/$rev"
$home420 = Join-Path $env:LOCALAPPDATA 'Eve420'
$kit = Join-Path $home420 'kit'
$run = Join-Path $home420 'eve-phone-runs'
$mutex = New-Object System.Threading.Mutex($false,'Local\EveTask420RTX5080')
$locked = $false
$server = $null
function CheckExit($label) { if ($LASTEXITCODE -ne 0) { throw "$label failed (exit $LASTEXITCODE)." } }
function GetFile($url,$dest) {
    if (Test-Path $dest) { return }
    New-Item -ItemType Directory -Force (Split-Path $dest -Parent) | Out-Null
    & curl.exe -fL --retry 3 -C - -o "$dest.part" $url
    CheckExit "Download $dest"
    Move-Item "$dest.part" $dest
}
function VerifyFile($path,$bytes,$hash) {
    if (!(Test-Path $path) -or (Get-Item $path).Length -ne $bytes -or (Get-FileHash $path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $hash) {
        throw "Hash or size mismatch: $path"
    }
}
function StartServer($model,$port,$teacher) {
    $args = @('-m',('"' + $model + '"'),'--jinja','-ngl','99','-c','8192','-np','1','--host','127.0.0.1','--port',"$port")
    if ($teacher) { $args += @('--reasoning-budget','0') }
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Port $port is occupied. No other server was stopped." }
    $p = Start-Process -FilePath $llama -ArgumentList $args -PassThru -WorkingDirectory (Split-Path $llama -Parent) -RedirectStandardOutput (Join-Path $run "server-$port.log") -RedirectStandardError (Join-Path $run "server-$port.err.log")
    $script:server = $p
    for ($i=0; $i -lt 180; $i++) {
        if ($p.HasExited) { throw "llama-server exited; see server-$port.err.log." }
        try { $h = Invoke-RestMethod "http://127.0.0.1:$port/health" -TimeoutSec 2; if ($h.status -eq 'ok') { return } } catch {}
        Start-Sleep -Seconds 1
    }
    throw "llama-server did not become ready."
}
function StopOwnServer {
    if ($script:server -and !$script:server.HasExited) { Stop-Process -Id $script:server.Id; $script:server.WaitForExit() }
    $script:server = $null
}
function CopyResults {
    $source = Join-Path $run 'phone-0.8b'
    if (Test-Path $source) {
        $dest = Join-Path $ssd 'phone-0.8b'
        & robocopy $source $dest /E /R:2 /W:2 /XF '*.lock'
        if ($LASTEXITCODE -ge 8) { throw 'SSD copy failed. Local run is preserved.' }
    }
}
try {
    $locked = $mutex.WaitOne(0)
    if (!$locked) { throw 'Task 420 is already running. No duplicate job started.' }
    if ($home420.Substring(0,2).ToUpperInvariant() -ne 'C:') { throw 'Task 420 needs a local C: work folder.' }
    $gpu = & nvidia-smi.exe --query-gpu=name,memory.total,memory.free --format=csv,noheader,nounits
    CheckExit 'GPU check'
    if (@($gpu)[0] -notmatch 'RTX 5080') { throw "RTX 5080 not detected: $gpu" }
    Write-Host "GPU: $gpu" -ForegroundColor Green
    $busy = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and (($_.Name -match 'python|node|uv|powershell|pwsh') -and $_.CommandLine -match 'toolkits[\\/]eve-phone|run_5080\.py|EveTask420RTX5080') -and $_.ProcessId -ne $PID })
    if ($busy.Count) { $busy | Select-Object ProcessId,Name,CommandLine | Format-List; throw 'Existing Task 420 process found. No duplicate job started.' }
    $active = @(Get-Process -Name 'llama-server' -ErrorAction SilentlyContinue)
    if ($active.Count) {
        $active | Select-Object Id,Path | Format-Table
        throw 'Existing llama-server is active. Close it yourself if it is safe, then paste this command again. Existing jobs are never stopped automatically.'
    }
    Get-PSDrive -PSProvider FileSystem | Format-Table Name,Root,Free
    $drive = (Read-Host 'SSD drive letter (example E)').Trim().TrimEnd(':','\')
    if ($drive -notmatch '^[D-Zd-z]$') { throw 'Choose the external SSD drive letter (D-Z).' }
    $ssdRoot = "$($drive):\"
    if (!(Test-Path $ssdRoot)) { throw "SSD is not accessible: $ssdRoot" }
    $ssd = Join-Path $ssdRoot 'Eve420-0.8B'
    New-Item -ItemType Directory -Force $kit,$run,$ssd | Out-Null
    $files = @('lib/eve-phone.ts','data/eve-design-trial/goals.json','toolkits/eve-phone/train.py','toolkits/eve-phone/run_5080.py','toolkits/eve-phone/prepare-5080.ps1','toolkits/eve-phone/bank.mjs','toolkits/eve-phone/gen.mjs','toolkits/eve-phone/eval.mjs','toolkits/eve-phone/hand.json','toolkits/eve-phone/review-bank.mjs')
    foreach ($file in $files) { GetFile "$raw/$file" (Join-Path $kit $file) }
    $tool = Join-Path $kit 'toolkits\eve-phone'
    $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($nodeCmd -and [int]((& $nodeCmd.Source --version).TrimStart('v').Split('.')[0]) -ge 22) { $node = $nodeCmd.Source }
    else {
        $nodeZip = Join-Path $run 'node-v22.16.0-win-x64.zip'
        GetFile 'https://nodejs.org/dist/v22.16.0/node-v22.16.0-win-x64.zip' $nodeZip
        $node = Join-Path $run 'node-v22.16.0-win-x64\node.exe'
        if (!(Test-Path $node)) { Expand-Archive $nodeZip $run -Force }
    }
    $bank = Join-Path $run 'bank.jsonl'
    $review = Join-Path $run 'bank-review.jsonl'
    $receipt = Join-Path $run 'bank-reviewed.sha256'
    $data = Join-Path $run 'data'
    $dataReady = (Test-Path (Join-Path $data 'train.jsonl')) -and (Test-Path (Join-Path $data 'valid.jsonl')) -and (Test-Path (Join-Path $data 'test.jsonl'))
    $llamaDir = (Read-Host 'Existing b12939 llama.cpp folder (with llama-server.exe). Enter for download').Trim().Trim('"')
    if ($llamaDir) { $llama = Join-Path $llamaDir 'llama-server.exe' }
    else {
        $bin = Join-Path $run 'llama-bin'
        $llama = Join-Path $bin 'llama-server.exe'
        if (!(Test-Path $llama)) {
            $release = 'https://github.com/ggml-org/llama.cpp/releases/download/b12939'
            foreach ($name in @('llama-b12939-bin-win-cuda-12.4-x64.zip','cudart-llama-bin-win-cuda-12.4-x64.zip')) {
                $zip = Join-Path $run $name
                GetFile "$release/$name" $zip
                Expand-Archive $zip $bin -Force
            }
            $found = @(Get-ChildItem $bin -Filter 'llama-server.exe' -Recurse -File)
            if ($found.Count -ne 1) { throw 'Unable to locate llama-server.exe in downloaded release.' }
            $llama = $found[0].FullName
        }
    }
    if (!(Test-Path $llama)) { throw "llama-server.exe missing: $llama" }
    $quant = Join-Path (Split-Path $llama -Parent) 'llama-quantize.exe'
    if (!(Test-Path $quant)) { throw 'llama-quantize.exe is missing from the b12939 release.' }
    $llamaVersion = (& $llama --version 2>&1 | Out-String)
    if ($llamaVersion -notmatch '12939') { throw "Task 420 requires llama.cpp b12939: $llamaVersion" }
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $tool 'prepare-5080.ps1')
    CheckExit 'RTX setup'
    $python = Join-Path $run 'py\Scripts\python.exe'
    if (!$dataReady) {
        $teacher = (Read-Host 'Existing Inkling-2-Mini-Uncensored-AD-IQ3_S.gguf full path. Enter for 13.34 GB download').Trim().Trim('"')
        if (!$teacher) {
            $teacher = Join-Path $run 'Inkling-2-Mini-Uncensored-AD-IQ3_S.gguf'
            GetFile 'https://huggingface.co/AtomicChat/Inkling-2-Mini-Uncensored-GGUF/resolve/84855a7747bf49911a06f27a81c275270bfaa2cb/Inkling-2-Mini-Uncensored-AD-IQ3_S.gguf' $teacher
        }
        VerifyFile $teacher 13340510176 '23a8e6792481b6f1d0ebad51399e9ee2a2c2be8525b09ed1ae6737811159f892'
        StartServer $teacher 8080 $true
        $t = [Diagnostics.Stopwatch]::StartNew()
        & $node --experimental-strip-types (Join-Path $tool 'bank.mjs') --port=8080 --per=10 "--out=$bank"
        CheckExit 'Teacher pilot'
        Write-Host ("Pilot seconds: {0:N0}; approximate full bank minutes (if starting from zero): {1:N0}" -f $t.Elapsed.TotalSeconds,($t.Elapsed.TotalSeconds*15/60))
        & $node --experimental-strip-types (Join-Path $tool 'bank.mjs') --port=8080 --per=150 "--out=$bank"
        CheckExit 'Teacher generation'
        StopOwnServer
        & $node --experimental-strip-types (Join-Path $tool 'review-bank.mjs') "--bank=$bank" "--out=$review"
        CheckExit '39-group data check'
        $bankHash = (Get-FileHash $bank -Algorithm SHA256).Hash
        if (!(Test-Path $receipt) -or (Get-Content $receipt -Raw).Trim() -ne $bankHash) {
            Start-Process notepad.exe -ArgumentList ('"' + $review + '"')
            Write-Host 'Task 420 requires reviewing all 195 samples; reject any incorrectly labeled group.'
            if ((Read-Host 'Type APPROVED only after the 195 rows have been reviewed and labels pass') -cne 'APPROVED') { throw 'Teacher-bank review not approved. Run again after correcting the bank.' }
            Set-Content $receipt $bankHash -Encoding ascii
        }
        $banScript = Join-Path $kit 'make-ban.mjs'
        @'
import fs from 'node:fs';
import { phoneLines } from './lib/eve-phone.ts';
const hand = JSON.parse(fs.readFileSync(new URL('./toolkits/eve-phone/hand.json', import.meta.url),'utf8'));
const goals = JSON.parse(fs.readFileSync(new URL('./data/eve-design-trial/goals.json', import.meta.url),'utf8'));
const requests = [...hand.map(r => r[1]), ...goals.goals.map(r => r.text)];
fs.writeFileSync(process.argv[2], requests.flatMap(r=>phoneLines(r)).join('\n')+'\n');
'@ | Set-Content $banScript -Encoding utf8
        $ban = Join-Path $run 'ban.txt'
        & $node --experimental-strip-types $banScript $ban
        CheckExit 'Holdout exclusion list'
        & $node --experimental-strip-types (Join-Path $tool 'gen.mjs') "--bank=$bank" "--out=$data" --train=12000 --valid=200 --test=600 "--ban=$ban"
        CheckExit 'Train/validation/test generation'
    } elseif (!(Test-Path $bank) -or !(Test-Path $receipt) -or (Get-Content $receipt -Raw).Trim() -ne (Get-FileHash $bank -Algorithm SHA256).Hash) {
        throw 'Existing data has no matching reviewed teacher bank; refusing to assume it is approved.'
    }
    & $python -B (Join-Path $tool 'run_5080.py')
    CheckExit 'RTX 5080 training'
    CopyResults
    $merged = Join-Path $run 'phone-0.8b\merged'
    $srcZip = Join-Path $run 'llama.cpp-b12939.zip'
    $convert = Join-Path $run 'llama.cpp-b12939\convert_hf_to_gguf.py'
    if (!(Test-Path $convert)) {
        GetFile 'https://github.com/ggml-org/llama.cpp/archive/refs/tags/b12939.zip' $srcZip
        Expand-Archive $srcZip $run -Force
    }
    $f16 = Join-Path $run 'eve-phone-f16.gguf'
    $q4 = Join-Path $run 'eve-phone-Q4_K_M.gguf'
    & $python $convert $merged --outtype f16 --outfile $f16
    CheckExit 'GGUF conversion'
    & $quant $f16 $q4 Q4_K_M
    CheckExit 'Quantization'
    Copy-Item $q4 (Join-Path $ssd 'eve-phone-Q4_K_M.gguf') -Force
    $hash = (Get-FileHash $q4 -Algorithm SHA256).Hash.ToLowerInvariant()
    Set-Content (Join-Path $ssd 'eve-phone-Q4_K_M.gguf.sha256') "$hash  eve-phone-Q4_K_M.gguf" -Encoding ascii
    StartServer $q4 8099 $false
    & $node --experimental-strip-types (Join-Path $tool 'eval.mjs') --port=8099 "--data=$(Join-Path $tool 'hand.json')" "--out=$(Join-Path $ssd 'hand-result.json')"
    CheckExit 'Hand evaluation'
    & $node --experimental-strip-types (Join-Path $tool 'eval.mjs') --port=8099 "--data=$(Join-Path $data 'test.jsonl')" "--out=$(Join-Path $ssd 'test-result.json')"
    CheckExit 'Test evaluation'
    StopOwnServer
    Write-Host "Training and quantized evaluation complete. Results: $ssd" -ForegroundColor Green
    Write-Host "Check hand-result.json and test-result.json against task 420 before calling the model accepted."
} finally {
    StopOwnServer
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
