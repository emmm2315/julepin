$ErrorActionPreference = 'Stop'
$pg = Join-Path $env:LOCALAPPDATA 'JulepinPG18'
$exe = Join-Path $PSScriptRoot 'julepin.exe'
if (!(Test-Path -LiteralPath $pg)) { return }
$guard = [IO.File]::Open("$pg\launcher.lock", 'OpenOrCreate', 'ReadWrite', 'None')
try {
    $apps = Get-Process -Name julepin -ErrorAction SilentlyContinue
    $apps | Where-Object Path -eq $exe | Stop-Process -PassThru | Wait-Process -Timeout 10
    # Windows can briefly list an exited process while its handle is open.
    if ($apps | Where-Object { $_.Path -and $_.Path -ne $exe -and !$_.HasExited }) { return }
    if (Test-Path -LiteralPath "$pg\data\postmaster.pid") {
        & "$pg\package\native\bin\pg_ctl.exe" stop -D "$pg\data" -m fast -w
        if ($LASTEXITCODE) { throw "Could not stop the local database in $pg" }
    }
} finally {
    $guard.Dispose()
}
