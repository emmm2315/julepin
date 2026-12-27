param([switch]$NoBrowser)
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$pg=Join-Path $env:LOCALAPPDATA 'JulepinPG18'
if(!(Test-Path "$pg/package/native/bin/postgres.exe")){
 New-Item -ItemType Directory -Force $pg | Out-Null
 Copy-Item "$root/portable/package" "$pg/package" -Recurse
}
Copy-Item "$root/portable/db.ps1" "$pg/db.ps1" -Force
. "$pg/db.ps1"
Set-Location $root
$url='http://127.0.0.1:18681/host'
if(!(Get-Process julepin -ErrorAction SilentlyContinue | Where-Object Path -eq "$root\julepin.exe")){
 $app=Start-Process -FilePath "$root\julepin.exe" -WindowStyle Hidden -RedirectStandardError "$pg/server.log" -PassThru
}
for($attempt=0;$attempt -lt 15;$attempt++){
 if($app -and $app.HasExited){throw (Get-Content "$pg/server.log" -Tail 5 | Out-String)}
 try{
  Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:18681/api/v1/events' | Out-Null
  break
 }catch{
  if($attempt -eq 14){throw}
  Start-Sleep -Milliseconds 400
 }
}
if(!$NoBrowser){Start-Process $url}
Write-Host $url
