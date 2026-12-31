$ErrorActionPreference='Stop'
$drive=(Read-Host 'SSD drive letter').Trim().TrimEnd(':','\')
if($drive -notmatch '^[D-Zd-z]$'){throw 'Invalid drive'}
$run=Join-Path "$($drive):\" 'Eve420-0.8B'
$root=Join-Path $run 'phone-0.8b\checkpoints'
$mutex=New-Object System.Threading.Mutex($false,'Local\EveTask420RTX5080')
$locked=$false
try{
 try{$locked=$mutex.WaitOne(0)}catch [System.Threading.AbandonedMutexException]{$locked=$true}
 if(!$locked){throw 'Wait for a safe training stop before exporting'}
 $latest=Get-Content (Join-Path $root 'latest.json') -Raw|ConvertFrom-Json
 $gen=Join-Path $root $latest.generation
 $meta=Get-Content (Join-Path $gen 'complete.json') -Raw|ConvertFrom-Json
 if($meta.schema -ne 'eve420-ssd-v1' -or $meta.step -ne $latest.step){throw 'Invalid checkpoint receipt'}
 foreach($entry in $meta.files.PSObject.Properties){
  $file=Join-Path $gen $entry.Name
  if(!(Test-Path $file) -or (Get-Item $file).Length -ne $entry.Value.bytes -or (Get-FileHash $file).Hash.ToLowerInvariant() -ne $entry.Value.sha256){throw "Checksum mismatch $file"}
 }
 foreach($entry in $meta.identity.data_sha256.PSObject.Properties){
  $file=Join-Path $run ("data\"+$entry.Name+'.jsonl')
  if((Get-FileHash $file).Hash.ToLowerInvariant() -ne $entry.Value){throw "Dataset checksum mismatch $file"}
 }
 $zip=Join-Path $run ("Eve420-resume-step-"+$meta.step+"-"+(Get-Date -Format 'yyyyMMdd-HHmmss')+".zip")
 $items=@($gen,(Join-Path $run 'data'),(Join-Path $run 'bank.jsonl'),(Join-Path $run 'bank-reviewed.sha256'))
 Compress-Archive -LiteralPath $items -DestinationPath $zip -CompressionLevel Fastest
 $hash=(Get-FileHash $zip).Hash.ToLowerInvariant()
 Set-Content "$zip.sha256" "$hash  $([IO.Path]::GetFileName($zip))" -Encoding ascii
 Write-Host "Verified source checkpoint step $($meta.step). Attach $zip and $zip.sha256 using ChatGPT file attachment. External upload NOT performed."
}finally{if($locked){$mutex.ReleaseMutex()};$mutex.Dispose()}
