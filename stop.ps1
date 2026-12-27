$pg=Join-Path $env:LOCALAPPDATA 'JulepinPG18'
Get-Process julepin -ErrorAction SilentlyContinue | Where-Object Path -eq "$PSScriptRoot\julepin.exe" | Stop-Process
if(Test-Path "$pg/data/postmaster.pid"){& "$pg/package/native/bin/pg_ctl.exe" stop -D "$pg/data" -m fast -w}
