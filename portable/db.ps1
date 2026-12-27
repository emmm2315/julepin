$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$bin='.\package\native\bin'
if (!(Test-Path 'secret')) {
 $bytes=New-Object byte[] 32
 [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
 [IO.File]::WriteAllText("$PSScriptRoot\secret",[Convert]::ToBase64String($bytes))
}
if (!(Test-Path 'data/PG_VERSION')){
 & "$bin\initdb.exe" -D data -U julepin --pwfile=secret -A scram-sha-256 --locale=C -E UTF8
 if($LASTEXITCODE){throw 'initdb failed'}
}
& "$bin\pg_ctl.exe" status -D data | Out-Null
if($LASTEXITCODE){
 & "$bin\pg_ctl.exe" start -w -D data -l postgres.log -o "-p 55439 -h 127.0.0.1"
 if($LASTEXITCODE){throw 'postgres start failed'}
}
$env:JULEPIN_DSN="host=127.0.0.1 port=55439 dbname=postgres user=julepin password=$(Get-Content secret) sslmode=disable"

