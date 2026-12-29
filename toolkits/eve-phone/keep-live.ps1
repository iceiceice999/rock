# 学習と並べて、別の PowerShell の画面で動かす。5 分ごとに、お手本・学習の束・記録・進み具合を SSD の新しいフォルダへ写す。
# 学習の重み（state.pt・last・best）は、学習の台本が 50 歩ごとに SSD の Eve-backup へ写すので、ここでは触らない。
# 書き込みを邪魔しない開き方で読む。ファイルを消さない。通信しない。GPU を使わない。
& {
  $from = Join-Path $env:LOCALAPPDATA 'Eve420\eve-phone-runs'.Replace('\', [string][IO.Path]::DirectorySeparatorChar)
  $ssd = $env:EVE_LIVE_TO
  if (-not $ssd) { $ssd = @(foreach ($d in @(Get-Disk | Where-Object BusType -eq 'USB')) { foreach ($q in @($d | Get-Partition -ErrorAction SilentlyContinue)) { if ($q.DriveLetter -match '[A-Za-z]') { "$($q.DriveLetter):\" } } })[0] } # USB の物だけ。お店の PC のドライブは使わない。
  if (-not $ssd) { Write-Host 'SSD が見つかりません。SSD を挿してから、もう一度貼ってください。' -ForegroundColor Red; return }
  $to = Join-Path $ssd ('Eve-live-' + (Get-Date -Format 'yyyyMMdd-HHmmss')); New-Item -ItemType Directory -Force -Path $to | Out-Null
  function CopyShared([string]$a, [string]$b) {
    $dir = Split-Path $b -Parent; if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $in = New-Object IO.FileStream($a, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try { $out = [IO.File]::Create("$b.new"); try { $in.CopyTo($out); $out.Flush($true) } finally { $out.Close() } } finally { $in.Close() }
    Move-Item -LiteralPath "$b.new" -Destination $b -Force
  }
  Write-Host "5 分ごとに SSD へ写します: $to" -ForegroundColor Green
  Write-Host 'この画面は閉じずに、小さくしておいてください。止める時は、この画面だけを閉じます。'
  $seen = @{}
  while ($true) {
    $now = Get-Date -Format 'HH:mm:ss'; $copied = 0; $bad = 0; $log = $null
    if (Test-Path -LiteralPath $from) {
      $log = Get-ChildItem -LiteralPath $from -Filter 'one-paste-*.log' -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
      $list = @(Get-ChildItem -LiteralPath $from -File | Where-Object { $_.Name -match '^(bank3|extract3-bank|bank)\.jsonl$|^ban2\.txt$|3.*\.ok$' }) + @($log)
      foreach ($d in 'data3', 'extract3-data') { $p = Join-Path $from $d; if (Test-Path -LiteralPath $p) { $list += @(Get-ChildItem -LiteralPath $p -Filter '*.jsonl' -File) } }
      foreach ($f in $list) {
        if (-not $f) { continue }
        $f.Refresh(); $mark = "$($f.Length)-$($f.LastWriteTimeUtc.Ticks)"; if ($seen[$f.FullName] -eq $mark) { continue }
        try { CopyShared $f.FullName (Join-Path $to $f.FullName.Substring($from.Length + 1)); $seen[$f.FullName] = $mark; $copied++ } catch { $bad++ }
      }
      if ($log) { try { $tail = @(Get-Content -LiteralPath (Join-Path $to $log.Name) -Tail 25 -Encoding UTF8); [IO.File]::WriteAllText((Join-Path $to '進み具合.txt'), ("$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') の時点`r`n`r`n" + ($tail -join "`r`n")), (New-Object Text.UTF8Encoding($true))) } catch { $bad++ } }
    }
    $line = "[$now] $copied 個を写しました。"; if ($bad) { $line += " $bad 個は、次の回にもう一度写します。" }; if (-not $log) { $line += ' 学習の記録がまだ見つかりません。' }
    Write-Host $line
    if ($env:EVE_LIVE_ONCE) { return }
    Start-Sleep -Seconds 300
  }
}
