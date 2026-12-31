$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$rev=$env:EVE420_SAFE_REV
if ($rev -notmatch '^[a-f0-9]{40}$') { throw 'Use pinned launch command' }
$home420=Join-Path $env:LOCALAPPDATA 'Eve420'
$kit=Join-Path $home420 ('kit-safe-'+$rev.Substring(0,10))
$localRun=Join-Path $home420 'eve-phone-runs'
$mutex=New-Object System.Threading.Mutex($false,'Local\EveTask420RTX5080')
$locked=$false; $script:server=$null
function Check($label) { if($LASTEXITCODE -ne 0){throw "$label failed ($LASTEXITCODE); SSD progress preserved."} }
function Download($url,$dest){
 if(Test-Path $dest){return}
 New-Item -ItemType Directory -Force (Split-Path $dest -Parent)|Out-Null
 & curl.exe -fL --retry 3 -C - -o "$dest.part" $url
 Check "Download $dest"
 Move-Item "$dest.part" $dest
}
function Mem($ram=5120,$vram=4096){
 $os=Get-CimInstance Win32_OperatingSystem
 $free=[int]($os.FreePhysicalMemory/1024)
 $line=@(& nvidia-smi.exe --query-gpu=name,memory.free --format=csv,noheader,nounits)[0]; Check 'GPU query'
 if($line -notmatch 'RTX 5080'){throw "Not RTX 5080: $line"}
 $gpu=[int](($line -split ',')[-1].Trim())
 Write-Host "RAM free $free MiB / VRAM free $gpu MiB"
 if($free -lt $ram -or $gpu -lt $vram){throw 'Insufficient memory headroom; stopped.'}
}
function CopyMissing($src,$dst){
 if((Test-Path $src) -and !(Test-Path $dst)){
  $tmp="$dst.import-"+[guid]::NewGuid().ToString('N')
  Copy-Item $src $tmp
  if((Get-FileHash $src).Hash -ne (Get-FileHash $tmp).Hash){throw 'Import checksum mismatch'}
  Move-Item $tmp $dst
 }
}
function Verify($file,$size,$hash){
 if(!(Test-Path $file) -or (Get-Item $file).Length -ne $size -or (Get-FileHash $file).Hash.ToLowerInvariant() -ne $hash){throw "Wrong model: $file"}
}
function RunGuarded($exe,$argv,$name){
 $quoted=@($argv|ForEach-Object{'"'+($_ -replace '"','\"')+'"'})
 $p=Start-Process -FilePath $exe -ArgumentList $quoted -PassThru -NoNewWindow -RedirectStandardOutput (Join-Path $run "$name.log") -RedirectStandardError (Join-Path $run "$name.err.log")
 try{
  while(!$p.HasExited){
   if((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory -lt 2097152){throw "RAM guard: $name stopped; previous SSD checkpoint retained"}
   Start-Sleep 2
  }
  $p.WaitForExit()
  if($p.ExitCode -ne 0){throw "$name failed ($($p.ExitCode)); see SSD log"}
 }finally{if(!$p.HasExited){Stop-Process -Id $p.Id;$p.WaitForExit()}}
}
function StopServer{
 if($script:server -and !$script:server.HasExited){Stop-Process -Id $script:server.Id; $script:server.WaitForExit()}
 $script:server=$null
}
function StartServer($file,$port,$teacher){
 if($teacher){Mem 5120 14800}else{Mem}
 if(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue){throw "Port $port busy"}
 $args=@('-m',('"' + $file + '"'),'--jinja','-ngl','99','-c','4096','-np','1','--host','127.0.0.1','--port',"$port")
 if($teacher){$args+=@('--reasoning-budget','0')}
 $script:server=Start-Process $llama -ArgumentList $args -PassThru -WorkingDirectory (Split-Path $llama -Parent) -RedirectStandardOutput (Join-Path $run "server-$port.log") -RedirectStandardError (Join-Path $run "server-$port.err.log")
 for($i=0;$i -lt 180;$i++){
  if($script:server.HasExited){throw 'Server exited; inspect SSD log'}
  if((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory -lt 2097152){throw 'RAM guard during model loading'}
  try{if((Invoke-RestMethod "http://127.0.0.1:$port/health" -TimeoutSec 2).status -eq 'ok'){return}}catch{}
  Start-Sleep 1
 }
 throw 'Server not ready'
}
try{
 try{$locked=$mutex.WaitOne(0)}catch [System.Threading.AbandonedMutexException]{$locked=$true}
 if(!$locked){throw 'Another Eve420 job is running'}
 if($home420.Substring(0,2) -ne 'C:'){throw 'Local runtime needs C:'}
 Mem
 $busy=@(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and (($_.Name -match '^(pythonw?|uv|ollama|llama.*|torchrun|accelerate)\.exe$') -or ($_.Name -match '^(node|powershell|pwsh)\.exe$' -and $_.CommandLine -match 'train(-safe)?\.py|bank(-safe)?\.mjs|run_5080\.py|Eve-Start-5080|start-420-5080')) })
 if($busy.Count){$busy|Select-Object Name,ProcessId,CommandLine|Format-List;throw 'Possible other training job; no process was stopped.'}
 $apps=@(& nvidia-smi.exe --query-compute-apps=pid,process_name,used_memory --format=csv,noheader,nounits);Check 'GPU process query'
 if(@($apps|Where-Object{$_.Trim() -and $_ -notmatch 'No running processes'}).Count){$apps|Write-Host;throw 'GPU compute already active or uncertain'}
 Get-PSDrive -PSProvider FileSystem|Format-Table Name,Root,Free
 $drive=(Read-Host 'External SSD drive letter (e.g. E)').Trim().TrimEnd(':','\')
 if($drive -notmatch '^[D-Zd-z]$'){throw 'Choose external SSD D-Z'}
 $run=Join-Path ("$($drive):\") 'Eve420-0.8B'
 $os=Get-CimInstance Win32_OperatingSystem
 Write-Host ("Physical RAM {0:N1} GiB; C free {1:N1} GiB; SSD free {2:N1} GiB" -f ($os.TotalVisibleMemorySize/1048576),((Get-PSDrive C).Free/1GB),((Get-PSDrive $drive).Free/1GB))
 if((Get-PSDrive C).Free -lt 10GB -or (Get-PSDrive $drive).Free -lt 12GB){throw 'Need C: 10 GiB and SSD 12 GiB free; teacher download needs 25 GiB SSD'}
 New-Item -ItemType Directory -Force $kit,$localRun,$run|Out-Null
 Write-Host 'ChatGPT external checkpoint upload: NOT CONFIGURED; no upload performed. SSD is the checkpoint store.'
 $raw="https://raw.githubusercontent.com/iceiceice999/rock/$rev"
 foreach($file in @('lib/eve-phone.ts','data/eve-design-trial/goals.json','toolkits/eve-phone/train-safe.py','toolkits/eve-phone/eve420_checkpoint.py','toolkits/eve-phone/prepare-5080.ps1','toolkits/eve-phone/bank-safe.mjs','toolkits/eve-phone/gen.mjs','toolkits/eve-phone/eval.mjs','toolkits/eve-phone/hand.json','toolkits/eve-phone/review-bank.mjs')){
  Download "$raw/$file" (Join-Path $kit $file)
 }
 $tool=Join-Path $kit 'toolkits\eve-phone'
 $out=Join-Path $run 'phone-0.8b';$legacy=Join-Path $localRun 'phone-0.8b'
 $extra=(Read-Host 'Other existing Task420 run folder (Enter if none)').Trim().Trim('"')
 if($extra -and !(Test-Path $extra -PathType Container)){throw 'Legacy folder not found'}
 foreach($name in @('bank.jsonl','bank.jsonl.prev','bank-reviewed.sha256','bank-review.jsonl','ban.txt')){CopyMissing (Join-Path $localRun $name) (Join-Path $run $name)}
 $data=Join-Path $run 'data'
 if(!(Test-Path $data) -and (Test-Path (Join-Path $localRun 'data'))){
  $tmp=Join-Path $run ('data-import-'+[guid]::NewGuid().ToString('N'))
  Copy-Item (Join-Path $localRun 'data') $tmp -Recurse
  foreach($name in @('train.jsonl','valid.jsonl','test.jsonl')){
   if(!(Test-Path (Join-Path $tmp $name)) -or (Get-FileHash (Join-Path $tmp $name)).Hash -ne (Get-FileHash (Join-Path $localRun "data\$name")).Hash){throw 'Existing dataset incomplete; preserved.'}
  }
  Move-Item $tmp $data
 }
 $dataReady=(Test-Path (Join-Path $data 'train.jsonl')) -and (Test-Path (Join-Path $data 'valid.jsonl')) -and (Test-Path (Join-Path $data 'test.jsonl'))
 if(!$dataReady -and ((Test-Path (Join-Path $out 'checkpoints')) -or (Test-Path (Join-Path $out 'state.pt')) -or (Test-Path (Join-Path $legacy 'state.pt')) -or $extra)){throw 'Checkpoint exists without matching data. Restore exact dataset to SSD data folder; no replacement generated.'}
 $nodeCmd=Get-Command node.exe -ErrorAction SilentlyContinue
 if($nodeCmd -and [version]((& $nodeCmd.Source --version).TrimStart('v')) -ge [version]'22.6.0'){$node=$nodeCmd.Source}else{
  $zip=Join-Path $localRun 'node-v22.16.0-win-x64.zip'
  Download 'https://nodejs.org/dist/v22.16.0/node-v22.16.0-win-x64.zip' $zip
  $node=Join-Path $localRun 'node-v22.16.0-win-x64\node.exe'
  if(!(Test-Path $node)){Expand-Archive $zip $localRun -Force}
 }
 $bank=Join-Path $run 'bank.jsonl';$review=Join-Path $run 'bank-review.jsonl';$receipt=Join-Path $run 'bank-reviewed.sha256'
 $llamaDir=(Read-Host 'Existing llama.cpp b12939 folder (Enter to download)').Trim().Trim('"')
 if($llamaDir){$llama=Join-Path $llamaDir 'llama-server.exe'}else{
  $bin=Join-Path $localRun 'llama-bin'
  $found=@(Get-ChildItem $bin -Filter 'llama-server.exe' -Recurse -File -ErrorAction SilentlyContinue)
  if($found.Count -eq 0){
   foreach($name in @('llama-b12939-bin-win-cuda-12.4-x64.zip','cudart-llama-bin-win-cuda-12.4-x64.zip')){
    $zip=Join-Path $localRun $name
    Download "https://github.com/ggml-org/llama.cpp/releases/download/b12939/$name" $zip
    Expand-Archive $zip $bin -Force
   }
   $found=@(Get-ChildItem $bin -Filter 'llama-server.exe' -Recurse -File)
  }
  if($found.Count -ne 1){throw 'Cannot identify one llama-server.exe'}
  $llama=$found[0].FullName
 }
 if(!(Test-Path $llama)){throw 'llama-server missing'}
 $quant=Join-Path (Split-Path $llama -Parent) 'llama-quantize.exe'
 if(!(Test-Path $quant)){throw 'llama-quantize missing'}
 if(((& $llama --version 2>&1|Out-String) -notmatch '12939')){throw 'Wrong llama.cpp version'}
 if(!$dataReady){
  $complete=$false
  if(Test-Path $bank){& $node --experimental-strip-types (Join-Path $tool 'review-bank.mjs') "--bank=$bank" "--out=$review";$complete=($LASTEXITCODE -eq 0)}
  if(!$complete){
   $teacher=(Read-Host 'Existing pinned Inkling IQ3_S GGUF full path (Enter to find/download)').Trim().Trim('"')
   if(!$teacher){
    $teacher=Join-Path $run 'Inkling-2-Mini-Uncensored-AD-IQ3_S.gguf'
    $cached=Join-Path $localRun 'Inkling-2-Mini-Uncensored-AD-IQ3_S.gguf'
    if(Test-Path $cached){$teacher=$cached}
    if(!(Test-Path $teacher) -and (Get-PSDrive $drive).Free -lt 25GB){throw 'Teacher download needs SSD 25 GiB free'}
    Download 'https://huggingface.co/AtomicChat/Inkling-2-Mini-Uncensored-GGUF/resolve/84855a7747bf49911a06f27a81c275270bfaa2cb/Inkling-2-Mini-Uncensored-AD-IQ3_S.gguf' $teacher
   }
   Verify $teacher 13340510176 '23a8e6792481b6f1d0ebad51399e9ee2a2c2be8525b09ed1ae6737811159f892'
   StartServer $teacher 8080 $true
   & $node --experimental-strip-types (Join-Path $tool 'bank-safe.mjs') --port=8080 --parallel=1 --per=10 "--out=$bank";Check 'Teacher pilot'
   & $node --experimental-strip-types (Join-Path $tool 'bank-safe.mjs') --port=8080 --parallel=1 --per=150 "--out=$bank";Check 'Teacher bank'
   StopServer
  }
  & $node --experimental-strip-types (Join-Path $tool 'review-bank.mjs') "--bank=$bank" "--out=$review";Check '39 groups'
  $hash=(Get-FileHash $bank).Hash
  if(!(Test-Path $receipt) -or (Get-Content $receipt -Raw).Trim() -ne $hash){
   Start-Process notepad.exe -ArgumentList ('"'+$review+'"')
   if((Read-Host 'After checking all 195 labels, type APPROVED only if correct') -cne 'APPROVED'){throw 'Review not approved; bank retained'}
   Set-Content "$receipt.pending" $hash -Encoding ascii;Move-Item "$receipt.pending" $receipt -Force
  }
  $banScript=Join-Path $kit 'make-ban.mjs'
  @'
import fs from 'node:fs';
import { phoneLines } from './lib/eve-phone.ts';
const hand=JSON.parse(fs.readFileSync(new URL('./toolkits/eve-phone/hand.json',import.meta.url),'utf8'));
const goals=JSON.parse(fs.readFileSync(new URL('./data/eve-design-trial/goals.json',import.meta.url),'utf8'));
fs.writeFileSync(process.argv[2],[...hand.map(r=>r[1]),...goals.goals.map(r=>r.text)].flatMap(r=>phoneLines(r)).join('\n')+'\n');
'@ | Set-Content $banScript -Encoding utf8
  $ban=Join-Path $run 'ban.txt'
  & $node --experimental-strip-types $banScript $ban;Check 'Holdout exclusions'
  $pending=Join-Path $run ('data-pending-'+[guid]::NewGuid().ToString('N'))
  & $node --experimental-strip-types (Join-Path $tool 'gen.mjs') "--bank=$bank" "--out=$pending" --train=12000 --valid=200 --test=600 "--ban=$ban";Check 'Dataset'
  if(Test-Path $data){throw 'Existing partial data preserved; inspect and rename it before retry'}
  Move-Item $pending $data
 }elseif(!(Test-Path $bank) -or !(Test-Path $receipt) -or (Get-Content $receipt -Raw).Trim() -ne (Get-FileHash $bank).Hash){throw 'Existing data lacks matching reviewed bank; do not replace or resume blindly.'}
 # No teacher is loaded from this point.
 Mem
 & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $tool 'prepare-5080.ps1');Check 'CUDA setup'
 $python=Join-Path $localRun 'py\Scripts\python.exe';$base=Join-Path $localRun 'base'
 $training=@('-B',(Join-Path $tool 'train-safe.py'),'--base',$base,'--data',$data,'--out',$out,'--steps','1500','--batch','8','--micro-batch','1','--checkpoint-seconds','240','--require-gpu','--expected-gpu','RTX 5080','--legacy',$legacy)
 if($extra){$training+=@('--legacy',$extra)}
 Mem
 & $python @training|Tee-Object -FilePath (Join-Path $run 'training-safe.log') -Append;Check 'Training'
 $merged=Join-Path $out 'merged-safe'
 if(!(Test-Path $merged)){Mem;RunGuarded $python ($training+@('--merge')) 'merge'}
 $srcZip=Join-Path $localRun 'llama.cpp-b12939.zip';$convert=Join-Path $localRun 'llama.cpp-b12939\convert_hf_to_gguf.py'
 if(!(Test-Path $convert)){Download 'https://github.com/ggml-org/llama.cpp/archive/refs/tags/b12939.zip' $srcZip;Expand-Archive $srcZip $localRun -Force}
 $f16=Join-Path $run 'eve-phone-safe-f16.gguf';$q4=Join-Path $run 'eve-phone-safe-Q4_K_M.gguf'
 if(!(Test-Path $q4)){
  if(!(Test-Path $f16)){Mem;RunGuarded $python @($convert,$merged,'--outtype','f16','--outfile',"$f16.part") 'convert';Move-Item "$f16.part" $f16}
  Mem;RunGuarded $quant @($f16,"$q4.part",'Q4_K_M') 'quantize';Move-Item "$q4.part" $q4
 }
 $hash=(Get-FileHash $q4).Hash.ToLowerInvariant()
 Set-Content (Join-Path $run 'eve-phone-safe-Q4_K_M.gguf.sha256') "$hash  eve-phone-safe-Q4_K_M.gguf" -Encoding ascii
 StartServer $q4 8099 $false
 foreach($entry in @(@('hand',(Join-Path $tool 'hand.json')),@('test',(Join-Path $data 'test.jsonl')))){
  $result=Join-Path $run ($entry[0]+'-safe-result.json')
  & $node --experimental-strip-types (Join-Path $tool 'eval.mjs') --port=8099 "--data=$($entry[1])" "--out=$result.part";Check 'Evaluation'
  Move-Item "$result.part" $result -Force
 }
 StopServer
 Write-Host "Finished candidate and evaluation on SSD: $run. Acceptance requires task420 metrics."
}finally{
 StopServer
 if($locked){$mutex.ReleaseMutex()}
 $mutex.Dispose()
}
