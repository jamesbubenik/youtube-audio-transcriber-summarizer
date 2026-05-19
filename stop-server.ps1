$ErrorActionPreference = 'Stop'

$port = 3000
$listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue

if (-not $listeners) {
  Write-Host "No server is listening on port $port."
  exit 0
}

$processIds = $listeners |
  Select-Object -ExpandProperty OwningProcess -Unique |
  Where-Object { $_ -and $_ -ne 0 }

foreach ($processId in $processIds) {
  try {
    $process = Get-Process -Id $processId -ErrorAction Stop
    Write-Host "Stopping process $processId ($($process.ProcessName)) on port $port ..."
    Stop-Process -Id $processId -Force
  } catch {
    Write-Warning "Could not stop process ${processId}: $($_.Exception.Message)"
  }
}

Write-Host "Server stopped."
