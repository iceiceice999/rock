# Eve-865 Excel to CSV Converter
$excelPath = 'C:\Users\Administrator\Documents\ChatGPT\eve\Eve-865\Eve-865.xlsx'
$csvPath = 'C:\Users\Administrator\source\rock\data\Eve-865.csv'

# Office Interop を使った CSV 変換
$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$workbook = $excel.Workbooks.Open($excelPath)

# シート名を確認（1 行目）
$worksheet = $workbook.Worksheets(1)
$sheetName = $worksheet.Name

Write-Host "Sheet: $sheetName" -ForegroundColor Cyan
Write-Host "Rows: $($worksheet.UsedRange.Rows.Count)" -ForegroundColor Cyan
Write-Host "Cols: $($worksheet.UsedRange.Columns.Count)" -ForegroundColor Cyan

# 行と列の情報を表示
$rowCount = $worksheet.UsedRange.Rows.Count
$colCount = $worksheet.UsedRange.Columns.Count

Write-Host ""
Write-Host "Header (Row 1):" -ForegroundColor Yellow
$headerRow = $worksheet.Range('A1:E1').Value2
Write-Host "$headerRow"

Write-Host ""
Write-Host "Data (Row 2):" -ForegroundColor Yellow
$dataRow = $worksheet.Range('A2:E2').Value2
Write-Host "$dataRow"

# ヘッダー行（1 行目）を指定して CSV として出力
$range = $worksheet.Range('A1:E' + $rowCount)
$range.ExportToCsv($csvPath)

# 閉じる
$excel.Workbooks.Close()
$excel.Quit()

Write-Host ""
Write-Host "CSV exported to: $csvPath" -ForegroundColor Green
