$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

$port = 3000
$listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
  Select-Object -First 1

if ($listener) {
  Write-Host "Server already appears to be running on http://127.0.0.1:$port (PID $($listener.OwningProcess))."
  exit 0
}

Write-Host "Starting server at http://127.0.0.1:$port ..."
npm start
