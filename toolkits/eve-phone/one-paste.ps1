# エヴァの小さいモデル（作業票 423）を、1回貼るだけで最後まで作る。
# 準備 → お手本作り → 学習 → 変換 → 採点 → 渡すフォルダ、まで質問なしで進む。
# 途中で切れても、同じ1行をもう一度貼れば、できた所の続きから始まる。
# Windows PowerShell 5.1 でも動く書き方だけを使う。保存は BOM なしの UTF-8（irm | iex で読むため）。
& {
Set-StrictMode -Off
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$PSNativeCommandUseErrorActionPreference = $false
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
$env:PYTHONUTF8 = '1'; $env:PYTHONIOENCODING = 'utf-8'; $env:PYTHONUNBUFFERED = '1'
$env:HF_HUB_DISABLE_TELEMETRY = '1'; $env:TOKENIZERS_PARALLELISM = 'false'; $env:UV_HTTP_TIMEOUT = '900'
$env:NODE_NO_WARNINGS = '1'; $env:TQDM_DISABLE = '1'; $env:USE_HUB_KERNELS = 'NO'; $env:HF_HUB_OFFLINE = '1'

$rev = '75ddd8ce74a33450d999f1899ed1fb865cabb330'
$bankMinutes = 25     # お手本作りに使う時間の上限
$trainMinutes = 40    # 学習に使う時間の上限
$S = @{ server = $null; root = $null; log = $null; mutex = $null; began = Get-Date; teacher = $null; drives = @(); keep = ''; live = ''; liveAt = [datetime]::MinValue; seen = @{} }

function P { $path = [string]$args[0]; for ($i = 1; $i -lt $args.Count; $i++) { $path = [IO.Path]::Combine($path, [string]$args[$i]) }; $path }
function Note([string]$text) { if ($S.log) { try { [IO.File]::AppendAllText($S.log, $text + "`n") } catch {} } }
function Say([string]$text, [string]$color = 'White') {
  $line = '[{0:N0}分] {1}' -f ((Get-Date) - $S.began).TotalMinutes, $text
  Write-Host $line -ForegroundColor $color; Note $line
}
function Stage([string]$text) { Write-Host ''; Say ('■ ' + $text) 'Cyan' }
function Tool([string]$name) {
  if ($env:SystemRoot) { $own = P $env:SystemRoot 'System32' $name; if (Test-Path -LiteralPath $own) { return $own } }
  $found = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($found) { return $found.Source }
  return $null
}
# 5 分ごとに、お手本・学習の束・記録・進み具合を SSD の新しいフォルダへ写す。同じ画面の中で動き、別の画面は要らない。
# 学習の重みは、train.py が 50 歩ごとに Eve-backup へ写す。書き込みを邪魔しない開き方で読み、失敗しても学習は止めない。
function LiveSave {
  if ($env:EVE_TASK -notmatch 'more$' -or -not $S.log -or ((Get-Date) - $S.liveAt).TotalSeconds -lt 300) { return }
  $S.liveAt = Get-Date
  try {
    $from = Split-Path $S.log -Parent
    if (-not $S.live) { $ssd = SafePlace; if (-not $ssd) { return }; $S.live = P (Split-Path $ssd -Parent) ('Eve-live-' + (Get-Date -Format 'yyyyMMdd-HHmmss')) }
    $list = @(Get-ChildItem -LiteralPath $from -File | Where-Object { $_.Name -match '^(bank3|extract[34]-bank|bank)\.jsonl$|^ban2\.txt$|[34].*\.ok$' }) + @(Get-Item -LiteralPath $S.log)
    foreach ($d in 'data3', 'extract3-data', 'extract4-data') { $dir = P $from $d; if (Test-Path -LiteralPath $dir) { $list += @(Get-ChildItem -LiteralPath $dir -Filter '*.jsonl' -File) } }
    $n = 0
    foreach ($f in $list) {
      $mark = "$($f.Length)-$($f.LastWriteTimeUtc.Ticks)"; if ($S.seen[$f.FullName] -eq $mark) { continue }
      try {
        $to = P $S.live $f.FullName.Substring($from.Length + 1); New-Item -ItemType Directory -Force -Path (Split-Path $to -Parent) | Out-Null
        $in = New-Object IO.FileStream($f.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
        try { $out = [IO.File]::Create("$to.new"); try { $in.CopyTo($out) } finally { $out.Close() } } finally { $in.Close() }
        Move-Item -LiteralPath "$to.new" -Destination $to -Force; $S.seen[$f.FullName] = $mark; $n++
      } catch {}
    }
    $tail = @(Get-Content -LiteralPath $S.log -Tail 25 -Encoding UTF8)
    [IO.File]::WriteAllText((P $S.live '進み具合.txt'), ("$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') の時点`r`n`r`n" + ($tail -join "`r`n")), (New-Object Text.UTF8Encoding($true)))
    Say "SSD に途中経過を写しました（$n 個）: $($S.live)" 'DarkGray'
  } catch { Note "LiveSave: $_" }
}
# 命令を動かし、画面と記録の両方へ流す。答えは、終わりの番号と文字。
function Exec([string]$exe, [string[]]$list, [switch]$Quiet) {
  $ErrorActionPreference = 'Continue'
  $text = New-Object System.Collections.ArrayList
  Note ('$ ' + $exe + ' ' + ($list -join ' '))
  $global:LASTEXITCODE = 1
  & $exe @list 2>&1 | ForEach-Object { $line = "$_"; if ($line -eq 'System.Management.Automation.RemoteException') { $line = '' }; [void]$text.Add($line); Note $line; if (-not $Quiet -and $line) { Write-Host ('   ' + $line) }; LiveSave }
  return New-Object psobject -Property @{ Code = $LASTEXITCODE; Text = ($text -join "`n") }
}
function Fetch([string]$url, [string]$dest, [long]$bytes = 0, [string]$sha = '') {
  if (Test-Path -LiteralPath $dest) {
    if ($bytes -eq 0 -or (Get-Item -LiteralPath $dest).Length -eq $bytes) { return }
    Remove-Item -LiteralPath $dest -Force
  }
  $dir = Split-Path $dest -Parent; $part = (Split-Path $dest -Leaf) + '.part'; $partPath = P $dir $part
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $curl = Tool 'curl.exe'
  if ($bytes -gt 100MB) { Say ('ダウンロード: {0}（{1:N1}GB）' -f (Split-Path $dest -Leaf), ($bytes / 1GB)) }
  if ($bytes -gt 100MB) {
    $have = 0; if (Test-Path -LiteralPath $partPath) { $have = (Get-Item -LiteralPath $partPath).Length }
    $room = $null; try { $room = (New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($dir))).AvailableFreeSpace } catch {}
    if ($null -ne $room -and $room -lt $bytes - $have + 2GB) { throw ('STOP: 空きが足りないので、ダウンロードしません（{0}。要る空き {1:N1}GB、今の空き {2:N1}GB）。先生のモデルが入った SSD を挿してから、もう一度貼ってください。' -f (Split-Path $dest -Leaf), (($bytes - $have + 2GB) / 1GB), ($room / 1GB)) }
  }
  $most = 8; if ($bytes -gt 100MB) { $most = 40 }
  for ($try = 1; $try -le $most; $try++) {
    if ($bytes -gt 0 -and (Test-Path -LiteralPath $partPath)) {
      $now = (Get-Item -LiteralPath $partPath).Length
      if ($now -gt $bytes) { Remove-Item -LiteralPath $partPath -Force } elseif ($now -eq $bytes) { break }
    }
    $code = 1
    if ($curl -and ($bytes -gt 100MB -or $try % 3 -ne 0)) {
      $ErrorActionPreference = 'Continue'
      Push-Location -LiteralPath $dir
      try {
        $global:LASTEXITCODE = 1
        if ($bytes -gt 100MB) { & $curl '-fL' '-#' '--connect-timeout' '30' '--speed-limit' '1000' '--speed-time' '60' '-C' '-' '-o' $part $url }
        else { & $curl '-fsSL' '--connect-timeout' '30' '--speed-limit' '100' '--speed-time' '60' '-o' $part $url }
        $code = $LASTEXITCODE
      } finally { Pop-Location; $ErrorActionPreference = 'Stop' }
    } else { try { Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $partPath; $code = 0 } catch { Note "$_" } }
    if ($code -eq 0 -and (Test-Path -LiteralPath $partPath) -and ($bytes -eq 0 -or (Get-Item -LiteralPath $partPath).Length -eq $bytes)) { break }
    if ($code -eq 23) { throw "STOP: ファイルに書き込めません。ドライブが満杯か、SSD が抜けています: $partPath" }
    Say ("つながりが切れました（{0} 回目、番号 {1}）。続きから取り直します。" -f $try, $code) 'Yellow'
    Start-Sleep -Seconds ([Math]::Min(30, 3 * $try))
  }
  if (-not (Test-Path -LiteralPath $partPath)) { throw "ダウンロードできませんでした: $url" }
  if ($bytes -gt 0 -and (Get-Item -LiteralPath $partPath).Length -ne $bytes) { throw "大きさが違います: $url" }
  if ($sha -and (Get-FileHash -LiteralPath $partPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sha) {
    Remove-Item -LiteralPath $partPath -Force; throw "中身が違います（取り直します）: $url"
  }
  Move-Item -LiteralPath $partPath -Destination $dest -Force
}
function Unpack([string]$zip, [string]$dir, [string[]]$only = @()) {
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $tar = Tool 'tar.exe'; $code = 1
  if ($tar) {
    $near = P $dir 'unpack.zip'; Copy-Item -LiteralPath $zip -Destination $near -Force
    Push-Location -LiteralPath $dir
    try { $r = Exec $tar (@('-xf', 'unpack.zip') + $only) -Quiet; $code = $r.Code } finally { Pop-Location; Remove-Item -LiteralPath $near -Force -ErrorAction SilentlyContinue }
  }
  if ($code -ne 0) { Expand-Archive -LiteralPath $zip -DestinationPath $dir -Force }
}
function Gpu {
  $smi = Tool 'nvidia-smi.exe'
  if (-not $smi) { throw 'STOP: NVIDIA の GPU が見つかりません。RTX 5080 の PC で貼ってください。' }
  $r = Exec $smi @('--query-gpu=name,driver_version,memory.total,memory.free', '--format=csv,noheader,nounits') -Quiet
  $cell = @(($r.Text -split "`n")[0] -split ',' | ForEach-Object { $_.Trim() })
  if ($r.Code -ne 0 -or $cell.Count -lt 4) { throw ('STOP: GPU の状態を読めません: ' + $r.Text) }
  return New-Object psobject -Property @{ Name = $cell[0]; Driver = $cell[1]; Total = [int]$cell[2]; Free = [int]$cell[3] }
}
function StopServer {
  if ($S.server) { try { if (-not $S.server.HasExited) { $S.server.Kill(); [void]$S.server.WaitForExit(20000) } } catch {}; $S.server = $null; Start-Sleep -Seconds 2 }
}
# 前から動いているエヴァの作業は、止めずに終わりを待つ。
function WaitOthers {
  for ($i = 0; ; $i++) {
    $busy = @()
    try { $busy = @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.CommandLine -and $_.Name -match '^(python|node)' -and $_.CommandLine -match 'eve-phone|Eve-Extract|Eve-Reformat|EveExtract' -and $_.CommandLine -match '(bank(-safe)?\.mjs|train(-safe)?\.py|run_5080\.py|gen\.mjs|eval\.mjs|adaptive|reformat|classif)' }) } catch { return }
    # 閉じた画面が残した作業は、もう誰も使わないので片付ける。
    $left = @($busy | Where-Object { $_.CommandLine -match 'eve-phone-runs' -and -not (Get-Process -Id $_.ParentProcessId -ErrorAction SilentlyContinue) })
    foreach ($p in $left) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($left.Count) { Start-Sleep -Seconds 3; continue }
    if (-not $busy.Count) { return }
    if ($i % 6 -eq 0) { Say 'Codex か、前の画面の作業が、まだ動いています。終わるのを待って、続きから始めます。待ちたくない時は、その黒い画面を閉じてください。' 'Yellow' }
    Start-Sleep -Seconds 10
  }
}
# 学習と先生は、GPU のメモリを取り合う。先に使っているチャット用の LLM を降ろす。
function FreeGpu {
  StopServer
  try { foreach ($m in @((Invoke-RestMethod 'http://127.0.0.1:11434/api/ps' -TimeoutSec 3).models)) { if ($m) { [void](Invoke-RestMethod 'http://127.0.0.1:11434/api/generate' -Method Post -ContentType 'application/json' -Body (ConvertTo-Json @{ model = $m.name; keep_alive = 0 }) -TimeoutSec 20) } } } catch {}
  try {
    foreach ($p in @(Get-CimInstance Win32_Process -Filter "Name='llama-server.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -match 'Inkling|Huihui|Eve420|eve-phone' })) {
      Say 'チャット用の LLM（llama-server）を閉じます。学習が GPU のメモリを使うためです。' 'Yellow'
      Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 3
    }
  } catch {}
}
function FreePort { $l = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0); $l.Start(); $n = $l.LocalEndpoint.Port; $l.Stop(); return $n }
# llama-server を、この台本の中だけで動かす。答えはポートの番号。動かなければ 0。
function StartServer([string]$exe, [string]$model, [string[]]$more) {
  StopServer
  $port = FreePort; $out = P $S.root "server-$port.log"
  $line = (@('-m', ('"' + $model + '"'), '--host', '127.0.0.1', '--port', "$port") + $more) -join ' '
  Note ('$ ' + $exe + ' ' + $line)
  $start = @{ FilePath = $exe; ArgumentList = $line; PassThru = $true; WorkingDirectory = (Split-Path $exe -Parent); RedirectStandardOutput = $out; RedirectStandardError = ($out + '.err') }
  if ($env:SystemRoot) { $start.WindowStyle = 'Hidden' }
  $S.server = Start-Process @start
  $limit = (Get-Date).AddMinutes(12)
  while ((Get-Date) -lt $limit) {
    if ($S.server.HasExited) { break }
    try { if ((Invoke-RestMethod "http://127.0.0.1:$port/health" -TimeoutSec 3).status -eq 'ok') { return $port } } catch {}
    Start-Sleep -Seconds 2
  }
  foreach ($f in @(($out + '.err'), $out)) { if (Test-Path -LiteralPath $f) { Note ((Get-Content -LiteralPath $f -Tail 25) -join "`n") } }
  StopServer; return 0
}
function UsbRoots {
  $found = @()
  try { foreach ($d in @(Get-Disk -ErrorAction Stop | Where-Object { $_.BusType -eq 'USB' })) { foreach ($q in @($d | Get-Partition -ErrorAction SilentlyContinue)) { if ($q.DriveLetter -match '[A-Za-z]') { $found += "$($q.DriveLetter):\" } } } } catch {}
  try { foreach ($d in @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2' -ErrorAction Stop)) { if ($d.Size) { $found += ($d.DeviceID + '\') } } } catch {}
  return @($found | Select-Object -Unique)
}
# 途中の成果を写しておく、別のドライブのフォルダ。無ければ空。
# 途中の成果を写す SSD。USB でつながった物だけを使う。お店の PC の内蔵や仮想のドライブ（再起動で消える）は、SSD とみなさない。
function SafePlace {
  $roots = @(UsbRoots); if ($env:EVE_SSD) { $roots = @($env:EVE_SSD) }
  foreach ($r in $roots) {
    if ($r -eq ($env:SystemDrive + '\')) { continue }
    try { $d = P $r 'Eve-backup'; New-Item -ItemType Directory -Force -Path $d | Out-Null; $t = P $d 'ok.txt'; [IO.File]::WriteAllText($t, 'ok'); if ([IO.File]::ReadAllText($t) -eq 'ok') { return $d } } catch { Note "SafePlace ${r}: $_" }
  }
  return $null
}
# 長い学習の前に、本物の SSD があるかを確かめる。無ければ、時間を使う前に止める。
function NeedSsd {
  $d = SafePlace
  if (-not $d) { throw 'STOP: USB の SSD が見つかりません。SSD を挿し、エクスプローラーで開ける事を確かめてから、もう一度貼ってください。学習は始めていません。' }
  $r = Split-Path $d -Parent; $name = ''; try { $name = (Get-Volume -DriveLetter $r.Substring(0, 1) -ErrorAction Stop).FileSystemLabel } catch {}
  Say "保存先の SSD: $r $name" 'Green'
}
$bankFiles = @('bank.jsonl', 'bank.ok', 'ban.txt', 'data')
# パソコンが変わったり、消えたりした時に、写しておいた成果を戻す。
function Restore([string]$root) {
  $places = @(Get-PSDrive -PSProvider FileSystem | ForEach-Object { P $_.Root 'Eve-backup' }) + @([Environment]::GetFolderPath('Desktop'))
  if ($env:USERPROFILE) { $places += (P $env:USERPROFILE 'Downloads') }
  foreach ($place in $places) {
    if (-not $place -or -not (Test-Path -LiteralPath $place)) { continue }
    try {
      if ((Test-Path -LiteralPath (P $place 'bank.ok')) -and (Test-Path -LiteralPath (P $place 'data' 'test.jsonl'))) {
        foreach ($f in $bankFiles) { if (Test-Path -LiteralPath (P $place $f)) { Copy-Item -LiteralPath (P $place $f) -Destination $root -Recurse -Force } }
        Say "写しておいたお手本を戻しました: $place" 'Green'; return
      }
      $zip = Get-ChildItem -LiteralPath $place -Filter 'Eve-backup*.zip' -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if ($zip) {
        Unpack $zip.FullName $root
        if (-not (Test-Path -LiteralPath (P $root 'data' 'test.jsonl'))) { Expand-Archive -LiteralPath $zip.FullName -DestinationPath $root -Force }
        Say "写しておいたお手本を戻しました: $($zip.FullName)" 'Green'; return
      }
    } catch { Say "戻せませんでした: $place $_" 'Yellow' }
  }
}
function CopyToUsb([string]$from) {
  $done = @()
  foreach ($usb in @(UsbRoots)) {
    try {
      $to = P $usb 'Eve-0.8B'; New-Item -ItemType Directory -Force -Path $to | Out-Null
      Copy-Item -Path (P $from '*') -Destination $to -Recurse -Force
      $a = P $from 'eve-phone-Q4_K_M.gguf'; $b = P $to 'eve-phone-Q4_K_M.gguf'
      if ((Get-FileHash -LiteralPath $a).Hash -ne (Get-FileHash -LiteralPath $b).Hash) { throw '写した物が、元と違います。' }
      $done += $to
    } catch { Say ("$usb へ写せませんでした: $_") 'Yellow' }
  }
  return @($done)
}
function PickRoot {
  $need = 24GB; if ($S.teacher) { $need = 15GB }; $list = @()
  if ($env:LOCALAPPDATA) { $list += (P $env:LOCALAPPDATA 'Eve420') }
  $ascii = $list.Count -and $list[0] -notmatch '[^\x20-\x7e]'
  $drives = @(Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Free -gt 0 } | Sort-Object Free -Descending)
  foreach ($d in $drives) { $list += (P $d.Root 'Eve420') }
  if (-not $ascii -and $list.Count -gt 1 -and -not (Test-Path -LiteralPath $list[0])) { $list = @($list[1..($list.Count - 1)]) + $list[0] }
  $seen = @()
  foreach ($path in $list) {
    $drive = $drives | Where-Object { $path.StartsWith($_.Root, [StringComparison]::OrdinalIgnoreCase) } | Sort-Object { $_.Root.Length } -Descending | Select-Object -First 1
    if (-not $drive) { continue }
    $used = 0
    if (Test-Path -LiteralPath $path) { $used = [long](Get-ChildItem -LiteralPath $path -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch '^Inkling' } | Measure-Object Length -Sum).Sum }
    $seen += ('{0} 空き {1:N0}GB' -f $drive.Root, ($drive.Free / 1GB))
    if ($drive.Free + $used -lt $need) { continue }
    try { New-Item -ItemType Directory -Force -Path (P $path 'eve-phone-runs') | Out-Null; [IO.File]::WriteAllText((P $path 'ok.txt'), 'ok'); return $path } catch { continue }
  }
  throw ('STOP: 空きが足りません。' + ($need / 1GB) + 'GB の空きが要ります。いま: ' + (($seen | Select-Object -Unique) -join '、'))
}
function FindFile([string]$name, [long]$bytes) {
  $deep = @($S.root) + @('Desktop', 'MyDocuments', 'UserProfile' | ForEach-Object { [Environment]::GetFolderPath($_) })
  if ($env:USERPROFILE) { $deep += (P $env:USERPROFILE 'Downloads') }
  $places = @($deep | ForEach-Object { , @($_, 3) }) + @(Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Free -gt 0 } | ForEach-Object { , @($_.Root, 2) })
  foreach ($pair in $places) {
    $place = $pair[0]
    if (-not $place -or -not (Test-Path -LiteralPath $place)) { continue }
    $hit = Get-ChildItem -LiteralPath $place -Recurse -Depth $pair[1] -Filter $name -File -ErrorAction SilentlyContinue | Where-Object { $_.Length -eq $bytes } | Select-Object -First 1
    if ($hit) { return $hit.FullName }
  }
  return $null
}
function CountLines([string]$path) { if (Test-Path -LiteralPath $path) { $n = 0; foreach ($l in [IO.File]::ReadLines($path)) { if ($l.Trim()) { $n++ } }; return $n }; return 0 }

function Llama([string]$kind) {
  $root = $S.root; $release = 'https://github.com/ggml-org/llama.cpp/releases/download/b12939/'
  $dir = P $root ('llama-' + $kind)
  $exe = Get-ChildItem -LiteralPath $dir -Recurse -Filter 'llama-server.exe' -File -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $exe -or -not (Test-Path -LiteralPath (P $dir 'ready.txt'))) {
    if ($kind -eq 'cuda') { $name = 'llama-b12939-bin-win-cuda-12.4-x64.zip'; $bytes = 375371797 } else { $name = 'llama-b12939-bin-win-vulkan-x64.zip'; $bytes = 38115951 }
    Fetch ($release + $name) (P $root $name) $bytes; Unpack (P $root $name) $dir
    $exe = Get-ChildItem -LiteralPath $dir -Recurse -Filter 'llama-server.exe' -File | Select-Object -First 1
    if (-not $exe) { throw "llama-server.exe が見つかりません: $name" }
    if ($kind -eq 'cuda') { $name = 'cudart-llama-bin-win-cuda-12.4-x64.zip'; Fetch ($release + $name) (P $root $name) 391443627; Unpack (P $root $name) $exe.DirectoryName }
    [IO.File]::WriteAllText((P $dir 'ready.txt'), 'ok')
  }
  return $exe.FullName
}

# PC を調べ、台本・道具・土台をそろえる。どの仕事でも同じ。
function Setup {
  Stage '準備 1/4 PC を調べます'
  $gpu = Gpu
  Say ("GPU: {0}（メモリ {1:N0}GB、ドライバー {2}）" -f $gpu.Name, ($gpu.Total / 1024), $gpu.Driver)
  if ($gpu.Total -lt 7500) { throw 'STOP: GPU のメモリが 8GB より小さいので、学習できません。' }
  if (-not $S.root) {
    $S.teacher = FindFile 'Huihui-Qwen3.5-9B-abliterated.Q8_0.gguf' 9527502208
    $S.root = P (PickRoot) 'eve-phone-runs'
  }
  $root = $S.root
  if (-not $S.log) { $S.log = P $root ('one-paste-{0:HHmmss}.log' -f (Get-Date)) }
  Say "作業の場所: $root"
  WaitOthers

  Stage '準備 2/4 台本と道具を用意します'
  $kit = P $root 'kit' $rev.Substring(0, 10)
  $raw = "https://raw.githubusercontent.com/iceiceice999/rock/$rev"
  foreach ($file in @('lib/eve-phone.ts', 'lib/eve-extract.ts', 'data/eve-design-trial/goals.json') + @('train.py', 'bank.mjs', 'gen.mjs', 'eval.mjs', 'make-ban.mjs', 'hand.json', 'hand2.json', 'extract-bank.mjs', 'import-bank.mjs', 'extract-kinds.mjs', 'extract-gen.mjs', 'extract-eval.mjs', 'extract-hand.json', 'helper.py' | ForEach-Object { 'toolkits/eve-phone/' + $_ })) {
    Fetch "$raw/$file" (P $kit ($file -split '/')[0] (($file -split '/', 2)[1]))
  }
  $tool = P $kit 'toolkits' 'eve-phone'; $helper = P $tool 'helper.py'
  $node = P $root 'node-v24.24.0-win-x64' 'node.exe'
  if (-not (Test-Path -LiteralPath $node)) {
    $zip = P $root 'node.zip'
    Fetch 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip' $zip 0 '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
    Unpack $zip $root @('node-v24.24.0-win-x64/node.exe')
  }

  Stage '準備 3/4 学習の道具（PyTorch）を入れます'
  $uv = P $root 'uv' 'uv.exe'
  if (-not (Test-Path -LiteralPath $uv)) {
    Fetch 'https://github.com/astral-sh/uv/releases/download/0.14.0/uv-x86_64-pc-windows-msvc.zip' (P $root 'uv.zip') 0 '4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f'
    Unpack (P $root 'uv.zip') (P $root 'uv')
    if (-not (Test-Path -LiteralPath $uv)) { $uv = (Get-ChildItem -LiteralPath (P $root 'uv') -Recurse -Filter 'uv.exe' -File | Select-Object -First 1).FullName }
  }
  $env:UV_CACHE_DIR = P $root 'uv-cache'; $env:UV_PYTHON_INSTALL_DIR = P $root 'uv-python'
  $builds = @(@('py', '2.16.0', 'cu132'), @('py-cu130', '2.14.1', 'cu130'), @('py-cu128', '2.11.0', 'cu128'))
  if ([int]($gpu.Driver -split '\.')[0] -lt 580) { Say 'ドライバーが少し古いので、それに合う PyTorch を使います。'; $builds = @($builds[2], $builds[1], $builds[0]) }
  $python = $null
  Say '初めての時は、ここで約 3GB 取ります。数分、画面が動かなくても、止まっていません。'
  foreach ($build in $builds) {
    $exe = P $root $build[0] 'Scripts' 'python.exe'
    if (Test-Path -LiteralPath $exe) { $r = Exec $exe @('-B', $helper, 'gpu') -Quiet; if ($r.Text -match 'GPU_OK') { $python = $exe; break } }
    for ($try = 1; $try -le 3; $try++) {
      if ($try -gt 1 -or -not (Test-Path -LiteralPath $exe)) { [void](Exec $uv @('venv', '--clear', '--python', '3.12', (P $root $build[0]))) }
      $r = Exec $uv @('pip', 'install', '--python', $exe, ('torch==' + $build[1]), '--index-url', ('https://download.pytorch.org/whl/' + $build[2]))
      if ($r.Code -eq 0) { $r = Exec $uv @('pip', 'install', '--python', $exe, 'transformers==5.27.1', 'peft==0.22.0', 'accelerate==1.16.0', 'safetensors==0.8.0', 'sentencepiece==0.2.3', 'gguf==0.19.0', 'numpy==2.6.0') }
      if ($r.Code -eq 0) { break }
      Say 'インストールが途中で切れました。もう一度入れます。' 'Yellow'; Start-Sleep -Seconds 10
    }
    $r = Exec $exe @('-B', $helper, 'gpu')
    if ($r.Text -match 'GPU_OK') { $python = $exe; break }
    Say ("PyTorch {0} では GPU が動きませんでした。次の版を試します。" -f $build[2]) 'Yellow'
  }
  if (-not $python) { throw 'PyTorch から GPU を使えませんでした。' }

  Stage '準備 4/4 土台のモデルを取ります'
  $base = P $root 'base'
  $hf = 'https://huggingface.co/huihui-ai/Huihui-Qwen3.5-0.8B-abliterated/resolve/4813135658fe51b2e535b8e77927d2f23909ce42/'
  foreach ($f in @(@('config.json', 2907), @('chat_template.jinja', 7755), @('merges.txt', 3353259), @('model.safetensors.index.json', 50900), @('preprocessor_config.json', 390), @('tokenizer.json', 12807982), @('tokenizer_config.json', 16709), @('vocab.json', 6722759))) { Fetch ($hf + $f[0]) (P $base $f[0]) $f[1] }
  $weights = 'model.safetensors-00001-of-00001.safetensors'
  Fetch ($hf + $weights) (P $base $weights) 1746942600 '37b0b6be0bf8e4d4ac025e229872d894d43d2b0cb946cfe237b1e60f154013ea'

  return New-Object psobject -Property @{ Root = $root; Tool = $tool; Helper = $helper; Node = $node; Python = $python; Base = $base; Gpu = $gpu }
}
# 土台に足す部品（LoRA）を 1 つ学習する。止まっても続きから。最大 $most 歩、$limit 分に収まる歩数にする。
# GPU のメモリが空くのを待つ。ほかの物が使っている時は、何が使っているかを出す。10 分待っても空かなければ、そのまま進む。
function WaitGpu {
  for ($i = 0; $i -lt 60; $i++) {
    $smi = Tool 'nvidia-smi.exe'; if (-not $smi) { return }
    $cell = @(((& $smi '--query-gpu=memory.used,memory.total,temperature.gpu' '--format=csv,noheader,nounits' 2>$null | Select-Object -First 1) -split ',') | ForEach-Object { $_.Trim() })
    if ($cell.Count -lt 3 -or $cell[0] -notmatch '^\d+$' -or $cell[1] -notmatch '^\d+$') { return }
    $free = [int]$cell[1] - [int]$cell[0]; $line = "GPU の空き $free MB / 全部で $($cell[1]) MB、温度 $($cell[2]) 度"
    if ($free -ge [int]$cell[1] * 0.65) { Say $line; return }
    if ($i % 6 -eq 0) {
      Say "$line。ほかの物が GPU を使っているので、空くのを待ちます。Codex の作業なら止めてください。" 'Yellow'
      $busy = @(); try { $busy = @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.Name -match '^(python|node|llama|ollama|LM Studio)' }) } catch {}
      try { foreach ($p in $busy) { $cmd = "$($p.CommandLine)"; Say ('   ' + $p.ProcessId + ' ' + $p.Name + ' ' + $cmd.Substring(0, [Math]::Min(140, $cmd.Length))) } } catch {}
      if (-not $busy.Count -and $i -ge 6) { Say '使っているのは画面のアプリだけのようなので、このまま進みます。' 'Yellow'; return }
    }
    Start-Sleep -Seconds 10
  }
}
# 学習を動かす。GPU の計算が失敗した時や固まった時は、GPU が空くのを待って、最後の保存から続ける。
function RunTrain([string]$python, [string[]]$list) {
  $r = $null
  for ($again = 1; $again -le 4; $again++) {
    WaitGpu
    $r = Exec $python $list
    if ($r.Code -eq 0 -or $r.Text -match 'out of memory|changed since this run|--lr を半分') { return $r }
    Say "学習が途中で止まりました（$again 回目）。GPU を空けて、最後の保存から続けます。" 'Yellow'; Start-Sleep -Seconds 20; FreeGpu
  }
  return $r
}
function Learn($c, [string]$name, [string]$data, [int]$most, [int]$limit, [string]$safe) {
  $root = $c.Root; $python = $c.Python; $base = $c.Base; $tool = $c.Tool
  $run = $null; $train = P $tool 'train.py'; $below = 99
  foreach ($try in @(@($name, '8', '0.0002'), @(($name + '-new'), '8', '0.0002'), @(($name + '-slow'), '8', '0.0001'), @(($name + '-b4'), '4', '0.0001'), @(($name + '-b2'), '2', '0.0001'))) {
    if ([int]$try[1] -ge $below) { continue }
    $out = P $root $try[0]
    $batch = $try[1]; $lr = $try[2]
    if (Test-Path -LiteralPath (P $out 'trained.ok')) { $run = $out; Say '学習はもう終わっています。'; break }
    $mirror = $null; if ($safe) { $mirror = P $safe $try[0] }
    $whole = (Test-Path -LiteralPath (P $out 'state.pt')) -and (Test-Path -LiteralPath (P $out 'last'))
    if (-not $whole -and $mirror -and (Test-Path -LiteralPath (P $mirror 'state.pt')) -and (Test-Path -LiteralPath (P $mirror 'last'))) {
      if (Test-Path -LiteralPath $out) { Move-Item -LiteralPath $out -Destination ($out + (Get-Date -Format '-HHmmss')) }
      Copy-Item -LiteralPath $mirror -Destination $out -Recurse -Force; Say '写しておいた学習の途中から続けます。' 'Green'
    }
    if ((Test-Path -LiteralPath (P $out 'state.pt')) -ne (Test-Path -LiteralPath (P $out 'last'))) { Say '途中で壊れた学習の記録があるので、新しく始めます。' 'Yellow'; continue }
    FreeGpu
    $common = @('-B', $train, '--base', $base, '--data', $data, '--out', $out, '--batch', $batch, '--lr', $lr, '--require-gpu')
    if ($mirror) { $common += @('--mirror', $mirror) }
    $stepsFile = P $out 'steps.txt'; $r = $null
    if (-not (Test-Path -LiteralPath $stepsFile)) {
      $steps = $most
      if (-not (Test-Path -LiteralPath (P $out 'state.pt'))) {
        Say '最初に 20 歩だけ動かして、速さを測ります。'
        $r = @(RunTrain $python ($common + @('--steps', '20', '--save', '20')))[-1]
        if ($r.Code -eq 0) {
          $speed = @([regex]::Matches($r.Text, '([0-9.]+)s/step'))
          if ($speed.Count) {
            $sec = [double]::Parse($speed[$speed.Count - 1].Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture)
            if ($sec -gt 0) { $steps = [int][Math]::Max(300, [Math]::Min($most, [Math]::Floor($limit * 60 / $sec / 100) * 100)) }
            Say ('1 歩 {0:N2} 秒。{1} 歩で、学習はおよそ {2:N0} 分です。' -f $sec, $steps, ($steps * $sec / 60)) 'Green'
          }
        }
      }
      if (-not $r -or $r.Code -eq 0) { [IO.File]::WriteAllText($stepsFile, "$steps") }
    }
    if (Test-Path -LiteralPath $stepsFile) {
      $steps = [int]([IO.File]::ReadAllText($stepsFile).Trim())
      $r = @(RunTrain $python ($common + @('--steps', "$steps", '--save', '50')))[-1]
    }
    if ($r.Code -eq 0) { [IO.File]::WriteAllText((P $out 'trained.ok'), 'ok'); $run = $out; break }
    if ($r.Text -match 'out of memory') { Say 'GPU のメモリが足りません。一度に覚える量を減らして、やり直します。' 'Yellow'; continue }
    if ($r.Text -match '--lr を半分') { Say '学習の数字が壊れました。ゆっくり覚える設定で、やり直します。' 'Yellow'; continue }
    if ($r.Text -match 'changed since this run') { Say '前の学習とお手本が違うので、新しく始めます。' 'Yellow'; continue }
    if ($r.Text -match 'CUDA error|CUBLAS|cuDNN|GPU が答えません') { Say 'GPU の計算が続けて失敗しました。一度に覚える量を減らして、やり直します。' 'Yellow'; $below = [int]$batch; continue }
    throw '学習が止まりました。'
  }
  if (-not $run) { throw '学習を終えられませんでした。' }
  return New-Object psobject -Property @{ Run = $run; Batch = $batch; Rate = $lr }
}

function Main {
  $c = @(Setup)[-1]; $root = $c.Root; $tool = $c.Tool; $helper = $c.Helper; $node = $c.Node; $python = $c.Python; $base = $c.Base; $gpu = $c.Gpu

  Stage '本番 1/4 無検閲の先生に、お手本を書かせます'
  $data = P $root 'data'; $bank = P $root 'bank.jsonl'; $strip = '--experimental-strip-types'
  if (-not (Test-Path -LiteralPath (P $root 'bank.ok'))) { Restore $root }
  $ready = (CountLines (P $data 'train.jsonl')) -ge 2000 -and (CountLines (P $data 'valid.jsonl')) -ge 50 -and (CountLines (P $data 'test.jsonl')) -ge 100
  if ($ready) { Say 'お手本はもうできています。' }
  else {
    if (-not (Test-Path -LiteralPath (P $root 'bank.ok'))) {
      FreeGpu
      $teachers = @(
        @('Huihui-Qwen3.5-9B-abliterated.Q8_0.gguf', 9527502208, '9df7ce00f4df74344dd788ade97c412ef9850e58b44ff337e56fbf07be24a97f', 'https://huggingface.co/mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF/resolve/419ca34f424adbd9276c09e0271cb6b718e8da1d/'),
        @('Inkling-2-Mini-Uncensored-AD-IQ3_S.gguf', 13340510176, '23a8e6792481b6f1d0ebad51399e9ee2a2c2be8525b09ed1ae6737811159f892', 'https://huggingface.co/AtomicChat/Inkling-2-Mini-Uncensored-GGUF/resolve/84855a7747bf49911a06f27a81c275270bfaa2cb/'))
      if ($gpu.Total -lt 15000) { $teachers = @(, $teachers[0]) }
      $written = $false
      foreach ($t in $teachers) {
        $model = $null; if ($S.teacher -and $S.teacher.EndsWith($t[0])) { $model = $S.teacher } else { $model = FindFile $t[0] $t[1] }
        if ($model) { Say "もうある先生を使います: $model" } else { $model = P $root $t[0]; Fetch ($t[3] + $t[0]) $model $t[1] $t[2] }
        foreach ($way in @(@('cuda', '-ngl 99'), @('cuda', ''), @('vulkan', ''))) {
          Say '先生を起動しています。最初は数分かかる事があります。'
          $more = @('--jinja', '-c', '8192', '-np', '3', '-kvu', '--reasoning-budget', '0'); if ($way[1]) { $more += ($way[1] -split ' ') }
          $port = StartServer (Llama $way[0]) $model $more
          if (-not $port) { Say 'この動かし方では起動しませんでした。別の動かし方にします。' 'Yellow'; continue }
          $r = Exec $node @($strip, (P $tool 'bank.mjs'), "--port=$port", '--per=100', '--per-ja=50', '--parallel=3', "--minutes=$bankMinutes", '--least=40', "--out=$bank")
          StopServer
          if ($r.Code -eq 3) {
            Say 'お手本が少し足りないので、足します。'
            $port = StartServer (Llama $way[0]) $model $more
            if ($port) { $r = Exec $node @($strip, (P $tool 'bank.mjs'), "--port=$port", '--langs=en,zh', '--per=60', '--parallel=3', '--minutes=15', '--least=25', "--out=$bank"); StopServer }
          }
          if ($r.Code -eq 2) { Say '先生の返事が使えませんでした。別の動かし方にします。' 'Yellow'; continue }
          if ($r.Code -eq 0) { $written = $true }
          break
        }
        if ($written) { break }
        Say 'この先生では、お手本がそろいませんでした。控えの先生に替えます。' 'Yellow'
      }
      if (-not $written) { throw 'お手本がそろいませんでした。' }
      [IO.File]::WriteAllText((P $root 'bank.ok'), 'ok')
    }
    $ban = P $root 'ban.txt'
    $r = Exec $node @($strip, (P $tool 'make-ban.mjs'), "--out=$ban"); if ($r.Code -ne 0) { throw '試験の問いの一覧を作れませんでした。' }
    $made = $false
    foreach ($n in @(@(12000, 200, 600), @(6000, 100, 300), @(3000, 50, 100))) {
      $r = Exec $node @($strip, (P $tool 'gen.mjs'), "--bank=$bank", "--out=$data", "--train=$($n[0])", "--valid=$($n[1])", "--test=$($n[2])", "--ban=$ban")
      if ($r.Code -eq 0) { $made = $true; break }
    }
    if (-not $made) { Remove-Item -LiteralPath (P $root 'bank.ok') -Force -ErrorAction SilentlyContinue; throw '学習の束を作れませんでした。お手本を足して、やり直します。' }
  }

  $safe = SafePlace
  if ($safe) {
    try { foreach ($f in $bankFiles) { if (Test-Path -LiteralPath (P $root $f)) { Copy-Item -LiteralPath (P $root $f) -Destination $safe -Recurse -Force } }; Say "お手本を、別のドライブにも写しました: $safe" 'Green' }
    catch { Say "別のドライブへ写せませんでした: $_" 'Yellow' }
  } else { Say '別のドライブがないので、途中の成果はこの PC だけに残ります。' 'Yellow' }

  Stage '本番 2/4 学習します'
  $done = @(Learn $c 'phone-0.8b' $data 1500 $trainMinutes $safe)[-1]; $run = $done.Run; $batch = $done.Batch; $lr = $done.Rate; $train = P $tool 'train.py'

  Stage '本番 3/4 携帯で動く形に変えます'
  $q4 = P $run 'eve-phone-Q4_K_M.gguf'
  if (-not (Test-Path -LiteralPath (P $run 'q4.ok'))) {
    FreeGpu
    $r = Exec $python @('-B', $train, '--base', $base, '--data', $data, '--out', $run, '--batch', $batch, '--lr', $lr, '--merge')
    if ($r.Code -ne 0) { throw '育てた分を土台に足せませんでした。' }
    $src = P $root 'llama.cpp-b12939'
    if (-not (Test-Path -LiteralPath (P $src 'conversion'))) {
      Fetch 'https://github.com/ggml-org/llama.cpp/archive/refs/tags/b12939.zip' (P $root 'llama-src.zip')
      Unpack (P $root 'llama-src.zip') $root @('llama.cpp-b12939/convert_hf_to_gguf.py', 'llama.cpp-b12939/conversion', 'llama.cpp-b12939/gguf-py')
    }
    $f16 = P $run 'eve-phone-f16.gguf'
    $r = Exec $python @('-B', (P $src 'convert_hf_to_gguf.py'), (P $run 'merged'), '--outtype', 'f16', '--outfile', $f16) -Quiet
    if ($r.Code -ne 0) { throw 'GGUF に変換できませんでした。' }
    $quant = P (Split-Path (Llama 'cuda') -Parent) 'llama-quantize.exe'
    $r = Exec $quant @($f16, $q4, 'Q4_K_M') -Quiet
    if ($r.Code -ne 0) { throw '小さくできませんでした。' }
    [IO.File]::WriteAllText((P $run 'q4.ok'), 'ok'); Remove-Item -LiteralPath $f16 -Force -ErrorAction SilentlyContinue
  }

  Stage '本番 4/4 採点して、渡すフォルダにまとめます'
  $desk = [Environment]::GetFolderPath('Desktop'); if (-not $desk) { $desk = $root }
  $give = P $desk 'Eve-0.8B'; New-Item -ItemType Directory -Force -Path $give | Out-Null
  Copy-Item -LiteralPath $q4 -Destination (P $give 'eve-phone-Q4_K_M.gguf') -Force
  $hash = (Get-FileHash -LiteralPath $q4 -Algorithm SHA256).Hash.ToLowerInvariant()
  [IO.File]::WriteAllText((P $give 'eve-phone-Q4_K_M.gguf.sha256'), "$hash  eve-phone-Q4_K_M.gguf`n")
  $r = Exec $python @('-B', $helper, 'pack', $run, $give); if ($r.Code -ne 0) { Say '小さい控えは作れませんでした。本体はできています。' 'Yellow' }
  $port = 0
  foreach ($kind in @('cuda', 'vulkan')) { $port = StartServer (Llama $kind) $q4 @('-c', '4096', '-np', '1'); if ($port) { break } }
  if ($port) {
    [void](Exec $node @($strip, (P $tool 'eval.mjs'), "--port=$port", ('--data=' + (P $tool 'hand.json')), ('--out=' + (P $give 'hand-result.json'))) -Quiet)
    [void](Exec $node @($strip, (P $tool 'eval.mjs'), "--port=$port", ('--data=' + (P $data 'test.jsonl')), ('--out=' + (P $give 'test-result.json'))) -Quiet)
    StopServer
  }
  [void](Exec $python @('-B', $helper, 'report', $give))
  Copy-Item -LiteralPath $S.log -Destination (P $give 'log.txt') -Force -ErrorAction SilentlyContinue
  return $give
}

# 学習した部品を、今のエヴァ（公開の土台 + 部品）と同じ形のファイルにする。
function ToLora($c, [string]$run, [string]$dest) {
  $src = P $c.Root 'llama.cpp-b12939'
  if (-not (Test-Path -LiteralPath (P $src 'convert_lora_to_gguf.py'))) {
    Fetch 'https://github.com/ggml-org/llama.cpp/archive/refs/tags/b12939.zip' (P $c.Root 'llama-src.zip')
    Unpack (P $c.Root 'llama-src.zip') $c.Root @('llama.cpp-b12939/convert_hf_to_gguf.py', 'llama.cpp-b12939/convert_lora_to_gguf.py', 'llama.cpp-b12939/conversion', 'llama.cpp-b12939/gguf-py')
  }
  $r = Exec $c.Python @('-B', (P $src 'convert_lora_to_gguf.py'), (P $run 'best'), '--base', $c.Base, '--outtype', 'f16', '--outfile', $dest) -Quiet
  if ($r.Code -ne 0 -or -not (Test-Path -LiteralPath $dest)) { throw '部品をファイルに変換できませんでした。' }
}
# 公開の土台に部品を足して動かし、採点する。部品なしの時は $lora を空にする。
function Score($c, [string]$lora, [object[]]$tests) {
  $more = @('-c', '4096', '-np', '1'); if ($lora) { $more += @('--lora', ('"' + $lora + '"')) }
  $port = 0; foreach ($kind in @('cuda', 'vulkan')) { $port = StartServer (Llama $kind) (P $c.Root 'base-Q4_K_M.gguf') $more; if ($port) { break } }
  if (-not $port) { Say '採点の用意ができませんでした。部品はできています。' 'Yellow'; return }
  try { foreach ($t in $tests) { $list = @('--experimental-strip-types', (P $c.Tool $t[0]), "--port=$port", "--data=$($t[1])", "--out=$($t[2])"); if ($t.Count -gt 3) { $list += $t[3] }; [void](Exec $c.Node $list -Quiet) } } finally { StopServer }
}
# できた物を、SSD の新しいフォルダへ写す。前からある物は変えない。
function KeepParts([string]$from) {
  if (-not $S.keep) { $S.keep = 'Eve-parts-{0:MMdd-HHmmss}' -f (Get-Date) }
  foreach ($usb in @(UsbRoots)) {
    try { $to = P $usb $S.keep; New-Item -ItemType Directory -Force -Path $to | Out-Null; Copy-Item -Path (P $from '*') -Destination $to -Recurse -Force; Say "SSD にも写しました: $to" 'Green' } catch { Say ("$usb へ写せませんでした: $_") 'Yellow' }
  }
}
# 無検閲の先生を起動して、仕事をさせる。動かし方を 3 通り試す。
function WithTeacher($c, [scriptblock]$work, [int]$slots = 4) {
  $root = $c.Root; $name = 'Huihui-Qwen3.5-9B-abliterated.Q8_0.gguf'; $model = $S.teacher
  FreeGpu
  if (-not $model) { $model = P $root $name; Fetch ('https://huggingface.co/mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF/resolve/419ca34f424adbd9276c09e0271cb6b718e8da1d/' + $name) $model 9527502208 '9df7ce00f4df74344dd788ade97c412ef9850e58b44ff337e56fbf07be24a97f' }
  foreach ($way in @(@('cuda', '-ngl 99'), @('cuda', ''), @('vulkan', ''))) {
    Say '先生を起動しています。'
    $more = @('--jinja', '-c', "$(3072 * $slots)", '-np', "$slots", '-kvu', '--reasoning-budget', '0'); if ($way[1]) { $more += ($way[1] -split ' ') }
    $port = StartServer (Llama $way[0]) $model $more
    if (-not $port) { continue }
    try { $good = @(& $work $port)[-1] } finally { StopServer }
    if ($good) { return $true }
  }
  return $false
}
# ② 設計の直し。
function DesignPart($c, [string]$give, [string]$safe, [string]$bank) {
  $root = $c.Root; $tool = $c.Tool; $node = $c.Node; $strip = '--experimental-strip-types'
  $data2 = P $root 'data3'; $lora2 = P $give 'eve-design-lora-v2.gguf'; $old = P $root 'eve-design-lora-v1.gguf'
  Stage '本番 1/4 ② 設計の弱い所を直します'
  if (-not (Test-Path -LiteralPath (P $root 'design3.ok'))) {
    if (-not (Test-Path -LiteralPath (P $root 'data3.ok'))) {
      $ja = 0; foreach ($l in [IO.File]::ReadLines($bank)) { if ($l.Contains('"lang":"ja"')) { $ja++ } }
      if ($ja -lt 1200) {
        [void](WithTeacher $c { param($port)
          [void](Exec $node @($strip, (P $tool 'bank.mjs'), "--port=$port", '--langs=ja', '--per=100', '--parallel=4', '--minutes=6', "--out=$bank"))
          [void](Exec $node @($strip, (P $tool 'bank.mjs'), "--port=$port", '--focus=1', '--per=60', '--parallel=4', '--minutes=6', "--out=$bank"))
          $true })
      }
      $ban = P $root 'ban2.txt'
      $r = Exec $node @($strip, (P $tool 'make-ban.mjs'), "--out=$ban"); if ($r.Code -ne 0) { throw '試験の問いの一覧を作れませんでした。' }
      $r = Exec $node @($strip, (P $tool 'gen.mjs'), "--bank=$bank", "--out=$data2", '--train=10000', '--valid=200', '--test=400', '--langs=en,zh,ja', "--ban=$ban"); if ($r.Code -ne 0) { throw '設計の学習の束を作れませんでした。' }
      [IO.File]::WriteAllText((P $root 'data3.ok'), 'ok')
    }
    if ($safe) { try { Copy-Item -LiteralPath $bank -Destination $safe -Force } catch {} }
    $done = @(Learn $c 'design-v3' $data2 1200 25 $safe)[-1]
    ToLora $c $done.Run $lora2
    [IO.File]::WriteAllText((P $root 'design3.ok'), 'ok')
  }
  if (-not (Test-Path -LiteralPath (P $root 'design3-score.ok'))) {
    Stage '本番 2/4 ② を、前の物と比べます'
    $h1 = P $tool 'hand.json'; $h2 = P $tool 'hand2.json'
    $first = P $root 'phone-0.8b'; if (-not (Test-Path -LiteralPath (P $first 'best')) -and $safe) { $first = P $safe 'phone-0.8b' }
    if (Test-Path -LiteralPath (P $first 'best')) { try { if (-not (Test-Path -LiteralPath $old)) { ToLora $c $first $old }; Score $c $old @(@('eval.mjs', $h1, (P $give 'design-hand-v1.json')), @('eval.mjs', $h2, (P $give 'design-hand2-v1.json'))) } catch { Say "前の物は測れませんでした: $_" 'Yellow' } }
    Score $c $lora2 @(@('eval.mjs', $h1, (P $give 'design-hand-v2.json')), @('eval.mjs', $h2, (P $give 'design-hand2-v2.json')), @('eval.mjs', (P $data2 'test.jsonl'), (P $give 'design-test-v2.json')))
    Finish $c $give; [IO.File]::WriteAllText((P $root 'design3-score.ok'), 'ok')
  }
}
# ⑤ 抜き出し。
function ExtractPart($c, [string]$give, [string]$safe, [string]$memos) {
  $root = $c.Root; $tool = $c.Tool; $node = $c.Node; $strip = '--experimental-strip-types'
  $data = P $root 'extract3-data'; $lora = P $give 'eve-extract-lora.gguf'; $hand = P $tool 'extract-hand.json'
  if (-not (Test-Path -LiteralPath (P $root 'extract3.ok'))) {
    if (-not (Test-Path -LiteralPath (P $root 'extract3-data.ok'))) {
      Stage '本番 3/4 ⑤ 抜き出しのお手本を増やします'
      if (-not (Test-Path -LiteralPath (P $root 'extract3-bank.ok'))) {
        # 目標に届かなくても、使える本数があれば先へ進む。
        [void](WithTeacher $c { param($port) $a = Exec $node @($strip, (P $tool 'extract-bank.mjs'), "--port=$port", "--out=$memos", '--texts=500', '--minutes=25', '--least=80'); ($a.Code -eq 0) -or ((CountLines $memos) -ge 80) })
        if ((CountLines $memos) -lt 80) { throw '抜き出しのお手本がそろいませんでした。' }
        [IO.File]::WriteAllText((P $root 'extract3-bank.ok'), 'ok')
      }
      if ($safe) { try { Copy-Item -LiteralPath $memos -Destination $safe -Force } catch {} }
      $r = Exec $node @($strip, (P $tool 'extract-gen.mjs'), "--bank=$memos", "--out=$data")
      if ($r.Code -ne 0) { Remove-Item -LiteralPath (P $root 'extract3-bank.ok') -Force -ErrorAction SilentlyContinue; throw '抜き出しの学習の束を作れませんでした。' }
      [IO.File]::WriteAllText((P $root 'extract3-data.ok'), 'ok')
    }
    Stage '本番 4/4 ⑤ 抜き出しを学習します'
    FreeGpu
    if (-not (Test-Path -LiteralPath (P $give 'extract-hand-before.json'))) {
      Say '学習する前の点数を測ります（出力の例を 2 つ見せた、何も足していない土台）。'
      Score $c '' @(@('extract-eval.mjs', $hand, (P $give 'extract-hand-before.json'), '--examples=1'), @('extract-eval.mjs', (P $data 'test.jsonl'), (P $give 'extract-test-before.json'), '--examples=1'))
    }
    # 900 歩まで続ける。続ける前に、これまでで一番良い部品を、別の名前で SSD に残す。
    $here = P $root 'extract3-0.8b'; $kept = $here; if (-not (Test-Path -LiteralPath (P $here 'best')) -and $safe) { $kept = P $safe 'extract3-0.8b' }
    if ($safe -and (Test-Path -LiteralPath (P $kept 'best'))) { try { $to = P (Split-Path $safe -Parent) ('Eve-keep-' + (Get-Date -Format 'yyyyMMdd-HHmmss')); New-Item -ItemType Directory -Force -Path $to | Out-Null; Copy-Item -LiteralPath (P $kept 'best') -Destination (P $to 'extract3-best') -Recurse; Say "これまでの一番良い部品を残しました: $to" } catch { Say "一番良い部品を写せませんでした: $_" 'Yellow' } }
    if ((Test-Path -LiteralPath (P $here 'steps.txt')) -and -not (Test-Path -LiteralPath (P $here 'trained.ok'))) { [IO.File]::WriteAllText((P $here 'steps.txt'), '900') }
    $done = @(Learn $c 'extract3-0.8b' $data 900 20 $safe)[-1]
    ToLora $c $done.Run $lora
    [IO.File]::WriteAllText((P $root 'extract3.ok'), 'ok')
  }
  if (-not (Test-Path -LiteralPath (P $root 'extract3-score.ok'))) {
    Score $c $lora @(@('extract-eval.mjs', $hand, (P $give 'extract-hand-after.json')), @('extract-eval.mjs', (P $data 'test.jsonl'), (P $give 'extract-test-after.json')))
    Finish $c $give; [IO.File]::WriteAllText((P $root 'extract3-score.ok'), 'ok')
  }
}
# 結果をまとめて、SSD へ写す。
function Finish($c, [string]$give, [string]$how = 'parts') {
  foreach ($f in @(Get-ChildItem -LiteralPath $give -Filter '*.gguf')) { [IO.File]::WriteAllText(($f.FullName + '.sha256'), ((Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLowerInvariant() + '  ' + $f.Name + "`n")) }
  [void](Exec $c.Python @('-B', $c.Helper, $how, $give))
  Copy-Item -LiteralPath $S.log -Destination (P $give 'log.txt') -Force -ErrorAction SilentlyContinue
  KeepParts $give; $S.liveAt = [datetime]::MinValue; LiveSave
}
# PC の中身が消えていたら、SSD に写しておいた物を戻す。今ある物は上書きしない。SSD の方は読むだけ。
function RestoreLive([string]$root, [string]$give) {
  if (Test-Path -LiteralPath (P $root 'extract3-data' 'train.jsonl')) { return }
  $roots = @(Get-PSDrive -PSProvider FileSystem | ForEach-Object { $_.Root }); if ($env:EVE_LIVE_FROM) { $roots = @($env:EVE_LIVE_FROM) }
  $live = @(foreach ($d in $roots) { Get-ChildItem -LiteralPath $d -Directory -Filter 'Eve-live-*' -ErrorAction SilentlyContinue | Where-Object { (Test-Path -LiteralPath (P $_.FullName 'extract3-data' 'train.jsonl')) -and (Test-Path -LiteralPath (P $_.FullName 'extract3-data' 'valid.jsonl')) -and (Test-Path -LiteralPath (P $_.FullName 'extract3-data' 'test.jsonl')) } }) | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $live) { return }
  foreach ($f in @(Get-ChildItem -LiteralPath $live.FullName -Recurse -File | Where-Object { $_.Name -match '\.(jsonl|ok)$|^ban2\.txt$' })) {
    $to = P $root $f.FullName.Substring($live.FullName.Length + 1); if (Test-Path -LiteralPath $to) { continue }
    New-Item -ItemType Directory -Force -Path (Split-Path $to -Parent) | Out-Null; Copy-Item -LiteralPath $f.FullName -Destination $to
  }
  # 束がそろっていれば、印が写る前に止まっていても、作り直さない。
  foreach ($n in 'import3.ok', 'extract3-bank.ok', 'extract3-data.ok') { if (-not (Test-Path -LiteralPath (P $root $n))) { [IO.File]::WriteAllText((P $root $n), 'ok') } }
  $parts = @(foreach ($d in $roots) { Get-ChildItem -LiteralPath $d -Directory -Filter 'Eve-parts-*' -ErrorAction SilentlyContinue | Where-Object { Test-Path -LiteralPath (P $_.FullName 'eve-design-lora-v2.gguf') } }) | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($parts) {
    foreach ($f in @(Get-ChildItem -LiteralPath $parts.FullName -File)) { $to = P $give $f.Name; if (-not (Test-Path -LiteralPath $to)) { Copy-Item -LiteralPath $f.FullName -Destination $to } }
    foreach ($n in 'design3.ok', 'design3-score.ok') { [IO.File]::WriteAllText((P $root $n), 'ok') }
  }
  Say "SSD から戻しました: $($live.FullName)" 'Green'
}
# 同じ土台（0.8B 無検閲）に足す部品を 2 つ作る。片方が失敗しても、もう片方は最後まで進める。前の物は消さない。
function MainMore {
  NeedSsd
  $c = @(Setup)[-1]; $root = $c.Root
  $desk = [Environment]::GetFolderPath('Desktop'); if (-not $desk) { $desk = $root }
  $give = P $desk 'Eve-parts-2'; New-Item -ItemType Directory -Force -Path $give | Out-Null
  Fetch 'https://huggingface.co/mradermacher/Huihui-Qwen3.5-0.8B-abliterated-GGUF/resolve/a8afb4737641a05ee0d02b0cef43ac3b6404db28/Huihui-Qwen3.5-0.8B-abliterated.Q4_K_M.gguf' (P $root 'base-Q4_K_M.gguf') 527503840 '411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0'
  $safe = SafePlace; $memos = P $root 'extract3-bank.jsonl'; $bank = P $root 'bank3.jsonl'
  RestoreLive $root $give
  if (-not (Test-Path -LiteralPath (P $root 'import3.ok'))) {
    if (-not (Test-Path -LiteralPath (P $root 'bank.jsonl'))) { Restore $root }
    [void](Exec $c.Node @('--experimental-strip-types', (P $c.Tool 'import-bank.mjs'), ('--from=' + (Split-Path $root -Parent)), "--bank=$bank", "--extract=$memos"))
    if ((CountLines $bank) -lt 200) { throw 'STOP: 前に作ったお手本が見つかりません。SSD を挿してから、もう一度貼ってください。' }
    [IO.File]::WriteAllText((P $root 'import3.ok'), 'ok')
  }
  $bad = @()
  try { DesignPart $c $give $safe $bank } catch { StopServer; $bad += "② $($_.Exception.Message)"; Say "② で止まりました。先に⑤へ進みます: $($_.Exception.Message)" 'Yellow'; Note ($_.ScriptStackTrace) }
  try { ExtractPart $c $give $safe $memos } catch { StopServer; $bad += "⑤ $($_.Exception.Message)"; Note ($_.ScriptStackTrace) }
  if ($bad.Count) { Finish $c $give; throw ($bad -join ' / ') }
  return $give
}

# ⑤ だけを、お手本と種類を増やして学習し直す。前の⑤・お手本・束は変えない。同じ試験で前と比べる。
function MainExtractMore {
  NeedSsd
  $c = @(Setup)[-1]; $root = $c.Root; $tool = $c.Tool; $node = $c.Node; $strip = '--experimental-strip-types'
  $desk = [Environment]::GetFolderPath('Desktop'); if (-not $desk) { $desk = $root }
  $give = P $desk 'Eve-parts-3'; $before = P $desk 'Eve-parts-2'; foreach ($d in $give, $before) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
  Fetch 'https://huggingface.co/mradermacher/Huihui-Qwen3.5-0.8B-abliterated-GGUF/resolve/a8afb4737641a05ee0d02b0cef43ac3b6404db28/Huihui-Qwen3.5-0.8B-abliterated.Q4_K_M.gguf' (P $root 'base-Q4_K_M.gguf') 527503840 '411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0'
  RestoreLive $root $before
  $safe = SafePlace; $old3 = P $root 'extract3-data'; $memos = P $root 'extract4-bank.jsonl'; $data = P $root 'extract4-data'; $hand = P $tool 'extract-hand.json'
  if (-not (Test-Path -LiteralPath (P $old3 'test.jsonl'))) { throw 'STOP: 前の⑤のお手本が見つかりません。SSD を挿してから、もう一度貼ってください。' }
  if (-not (Test-Path -LiteralPath $memos)) { Copy-Item -LiteralPath (P $root 'extract3-bank.jsonl') -Destination $memos }
  $min = 60; if ($env:EVE_MINUTES -match '^\d+$') { $min = [Math]::Max(1, [int]$env:EVE_MINUTES) }
  if (-not (Test-Path -LiteralPath (P $root 'extract4-data.ok'))) {
    Stage "1/3 ⑤ のお手本を増やします（最長 $min 分）"
    $had = CountLines $memos
    if (-not (Test-Path -LiteralPath (P $root 'extract4-bank.ok'))) {
      [void](WithTeacher $c { param($port) $a = Exec $node @($strip, (P $tool 'extract-bank.mjs'), "--port=$port", "--out=$memos", '--texts=2200', "--minutes=$min", '--least=700', '--parallel=8'); ($a.Code -eq 0) -or ((CountLines $memos) -ge 700) } 8)
      if ((CountLines $memos) -lt 700) { throw "お手本が $had 本から $(CountLines $memos) 本にしか増えませんでした。" }
      [IO.File]::WriteAllText((P $root 'extract4-bank.ok'), 'ok')
    }
    if ($safe) { try { Copy-Item -LiteralPath $memos -Destination $safe -Force } catch {} }
    $r = Exec $node @($strip, (P $tool 'extract-gen.mjs'), "--bank=$memos", "--out=$data", "--keep=$old3", '--train=16000'); if ($r.Code -ne 0) { throw '抜き出しの学習の束を作れませんでした。' }
    [IO.File]::WriteAllText((P $root 'extract4-data.ok'), 'ok')
  }
  $test = P $data 'test.jsonl'; $first = P $before 'eve-extract-lora.gguf'; $lora = P $give 'eve-extract-lora-v2.gguf'
  if (-not (Test-Path -LiteralPath $first)) { $first = P $root 'eve-extract-lora-v1.gguf'; $run = P $root 'extract3-0.8b'; if (-not (Test-Path -LiteralPath (P $run 'best')) -and $safe) { $run = P $safe 'extract3-0.8b' }; if (-not (Test-Path -LiteralPath $first)) { ToLora $c $run $first } }
  Stage '2/3 ⑤ を学習します'
  FreeGpu
  if (-not (Test-Path -LiteralPath (P $give 'extract-test-before.json'))) { Say '前の⑤を、同じ試験で測ります。'; Score $c $first @(@('extract-eval.mjs', $hand, (P $give 'extract-hand-before.json')), @('extract-eval.mjs', $test, (P $give 'extract-test-before.json'))) }
  $done = @(Learn $c 'extract4-0.8b' $data 2000 40 $safe)[-1]
  ToLora $c $done.Run $lora
  Stage '3/3 新しい⑤を採点します'
  Score $c $lora @(@('extract-eval.mjs', $hand, (P $give 'extract-hand-after.json')), @('extract-eval.mjs', $test, (P $give 'extract-test-after.json')))
  Finish $c $give 'again'
  return $give
}

# --- ここから動く ---
$S.mutex = New-Object System.Threading.Mutex($false, 'EveOnePaste')
$mine = $false
try { $mine = $S.mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $mine = $true }
if (-not $mine) { Write-Host 'もう1つの画面で動いています。そちらを待ってください。' -ForegroundColor Yellow; return }
try {
  # 画面を押すと止まる設定を切り、PC が眠らないようにする。
  try {
    if (-not ('EveWin' -as [type])) { Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class EveWin{[DllImport("kernel32.dll")]public static extern IntPtr GetStdHandle(int n);[DllImport("kernel32.dll")]public static extern bool GetConsoleMode(IntPtr h,out uint m);[DllImport("kernel32.dll")]public static extern bool SetConsoleMode(IntPtr h,uint m);[DllImport("kernel32.dll")]public static extern uint SetThreadExecutionState(uint f);public static void On(){uint m;IntPtr h=GetStdHandle(-10);if(GetConsoleMode(h,out m))SetConsoleMode(h,(m&~0x40u)|0x80u);SetThreadExecutionState(0x80000003u);}}' }
    [EveWin]::On()
  } catch {}
  Write-Host 'エヴァの小さいモデルを、最後まで自動で作ります。質問は出ません。この画面は閉じないでください。' -ForegroundColor Green
  $give = $null; $S.drives = @(Get-PSDrive -PSProvider FileSystem | ForEach-Object { $_.Root })
  for ($round = 1; $round -le 4 -and -not $give; $round++) {
    try { if ($env:EVE_TASK -eq 'more') { $give = @(MainMore)[-1] } elseif ($env:EVE_TASK -eq 'extract-more') { $give = @(MainExtractMore)[-1] } else { $give = @(Main)[-1] } } catch {
      StopServer
      Say ("止まった理由: $($_.Exception.Message)") 'Red'; Note ($_.ScriptStackTrace)
      if ("$($_.Exception.Message)" -match 'STOP:' -or $round -eq 4) {
        Write-Host ''; Write-Host '自動では直せませんでした。この画面を写真に撮って、Claude に送ってください。できた所は残っています。' -ForegroundColor Red
        if ($S.log) { Write-Host "記録: $($S.log)"; Get-Content -LiteralPath $S.log -Tail 15 -Encoding UTF8 | ForEach-Object { Write-Host ('   ' + $_) } }
        return
      }
      Say '20 秒待って、できた所の続きからやり直します。' 'Yellow'; Start-Sleep -Seconds 20
    }
  }
  Write-Host ''; Say 'できました。' 'Green'
  Write-Host "持ち帰るフォルダ: $give" -ForegroundColor Green
  try { if ($env:SystemRoot) { Start-Process explorer.exe -ArgumentList ('"' + $give + '"') } } catch {}
  if ($env:EVE_TASK -match 'more$') { Write-Host "$(Split-Path $give -Leaf) フォルダの 結果.txt を、Claude に見せてください。" -ForegroundColor Green; $env:EVE_TASK = ''; return }
  $copied = @(CopyToUsb $give)
  if ($copied.Count) { Say ('SSD にも写しました: ' + ($copied -join '、')) 'Green' }
  else {
    Write-Host 'SSD か USB メモリを挿すと、自動で写します（60 分待ちます。要らない時は、この画面を閉じてください）。' -ForegroundColor Yellow
    $limit = (Get-Date).AddMinutes(60)
    while ((Get-Date) -lt $limit) { Start-Sleep -Seconds 5; if (@(UsbRoots).Count) { Start-Sleep -Seconds 5; $copied = @(CopyToUsb $give); if ($copied.Count) { Say ('写しました: ' + ($copied -join '、')) 'Green'; break } } }
  }
  Write-Host 'PC を再起動すると消えるお店があります。写し終わるまで、電源を切らないでください。' -ForegroundColor Yellow
} finally { StopServer; try { $S.mutex.ReleaseMutex() } catch {}; $S.mutex.Dispose() }
}
