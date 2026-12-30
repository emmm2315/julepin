param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$pg = Join-Path $env:LOCALAPPDATA 'JulepinPG18'
$exe = Join-Path $root 'julepin.exe'
if (!(Test-Path -LiteralPath $exe)) { throw "Build or extract the application first. Missing $exe" }
[IO.Directory]::CreateDirectory($pg) | Out-Null
$guard = [IO.File]::Open("$pg\launcher.lock", 'OpenOrCreate', 'ReadWrite', 'None')
try {
    if (!(Test-Path -LiteralPath "$pg\package\native\bin\postgres.exe")) {
        Copy-Item -LiteralPath "$root\portable\package" -Destination "$pg\package" -Recurse
    }
    Copy-Item -LiteralPath "$root\portable\db.ps1" -Destination "$pg\db.ps1" -Force
    . "$pg\db.ps1"

    $app = Get-Process -Name julepin -ErrorAction SilentlyContinue | Where-Object Path -eq $exe | Select-Object -First 1
    if ($app) {
        $port = (Get-NetTCPConnection -OwningProcess $app.Id -State Listen -LocalAddress '127.0.0.1' | Select-Object -First 1).LocalPort
        if (!$port) { throw 'The existing application has no local listener. Stop and restart it.' }
    } else {
        $port = Get-JulepinLoopbackPort 18681
        $env:JULEPIN_ADDR = "127.0.0.1:$port"
        $app = Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardError "$pg\server.log" -PassThru
    }
    $base = "http://127.0.0.1:$port"
    for ($attempt=0; $attempt -lt 15; $attempt++) {
        if ($app.HasExited) { throw "Application exited. See $pg\server.log" }
        try {
            $response = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "$base/api/v1/events"
            if ($response.StatusCode -eq 200 -and $response.Content.Trim() -eq '[]') { break }
        } catch {
            if ($attempt -eq 14) { throw }
        }
        Start-Sleep -Milliseconds 300
    }
    if ($attempt -ge 15 -or $app.HasExited) { throw "Application unavailable. See $pg\server.log" }
} finally {
    $guard.Dispose()
}
if (!$NoBrowser) { Start-Process "$base/host" }
Write-Host "$base/host"
