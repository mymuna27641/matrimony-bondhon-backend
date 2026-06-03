# BondhonApp dev environment launcher
# Run this once per session: .\start-dev.ps1

$redisProc = Get-Process redis-server -ErrorAction SilentlyContinue
if (-not $redisProc) {
    Write-Host "Starting Redis..." -ForegroundColor Yellow
    Start-Process -FilePath "C:\redis\redis-server.exe" -ArgumentList "C:\redis\redis.windows.conf" -WindowStyle Hidden
    Start-Sleep -Seconds 2
    $pong = & "C:\redis\redis-cli.exe" ping 2>&1
    if ($pong -eq "PONG") {
        Write-Host "Redis running (port 6379)" -ForegroundColor Green
    } else {
        Write-Host "Redis failed to start" -ForegroundColor Red; exit 1
    }
} else {
    Write-Host "Redis already running" -ForegroundColor Green
}

Write-Host "Starting BondhonApp API..." -ForegroundColor Yellow
npm run dev
