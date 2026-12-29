[CmdletBinding()]
param([switch]$CheckOnly,[switch]$AuditOnly)
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$node=Join-Path $env:LOCALAPPDATA 'OpenCode-RTX5080\node-v24.24.0-win-x64\node.exe'
$config=Join-Path $env:LOCALAPPDATA 'OpenCode-RTX5080\eve-reading-config\opencode.json'
foreach($p in @($node,$config,(Join-Path $root 'Audit-BookSources.mjs'),(Join-Path $root 'Resume-EveReading.mjs'),(Join-Path $root 'deep-reading\verified-sources.json'))){if(-not(Test-Path -LiteralPath $p)){throw "必要なファイルがありません $p"}}
if($CheckOnly){Write-Output '起動準備の確認完了。Node実体、ローカル設定、資料リスト、工程スクリプトを確認しました。';return}
$runDir=Join-Path $root 'deep-reading\launcher'
New-Item -ItemType Directory -Path $runDir -Force|Out-Null
$lock=$null
try{
 try{$lock=[IO.File]::Open((Join-Path $runDir 'active.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}catch [IO.IOException]{
  if(($_.Exception.HResult -band 65535) -notin @(32,33)){throw}
  Write-Output '既に作業中です。追加起動はしていません。'
  $last=Get-ChildItem $runDir -Filter '*.log'|Sort-Object LastWriteTime -Descending|Select-Object -First 1
  if($last){Write-Output "詳細ログ $($last.FullName)"};return
 }
 $log=Join-Path $runDir ((Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[guid]::NewGuid().ToString('N').Substring(0,8)+'.log')
 function Write-EveProgress([string]$Message){$line=(Get-Date -Format 'HH:mm:ss')+' '+$Message;Write-Output $line;$line|Out-File -LiteralPath $log -Encoding Unicode -Append}
 function Invoke-EveStage([string]$Script,[string]$Label,[switch]$Quiet){
  Write-EveProgress $Label
  $detail=$log+'.'+$Script+'.txt'
  $saved=$ErrorActionPreference
  try{
   $ErrorActionPreference='Continue'
   & $node (Join-Path $root $Script) 2>&1|ForEach-Object{$_.ToString()}|Out-File -LiteralPath $detail -Encoding Unicode
   $code=$LASTEXITCODE
  }finally{$ErrorActionPreference=$saved}
  if($code -ne 0){Get-Content -LiteralPath $detail -Encoding Unicode -Tail 5|ForEach-Object{Write-EveProgress $_};throw "工程失敗。確定済みの記録は保持。詳細 $detail"}
  if(-not $Quiet){Get-Content -LiteralPath $detail -Encoding Unicode -Tail 5|ForEach-Object{Write-EveProgress $_}}
 }
 Write-EveProgress "作業開始。詳細ログ $log"
 Write-EveProgress 'PowerShellが保存と再開を制御し、読解・用途検討には既存のローカル推論サーバーを使います。'
 Invoke-EveStage 'Audit-BookSources.mjs' 'リンク台帳を照合します。調査済みは保持します。' -Quiet
 Invoke-EveStage 'Finalize-SourceAudit.mjs' 'アクセス条件を集計します。' -Quiet
 if(-not $AuditOnly){Invoke-EveStage 'Resume-EveReading.mjs' '判読済みの未処理単元を続きから処理します。'}
 Write-EveProgress '今回の処理が終了しました。未確認本文、全巻精読、モデル追加学習を完了扱いにしていません。'
}finally{if($null -ne $lock){$lock.Dispose()}}