$ErrorActionPreference = 'Stop'

# A port on the Windows exclusion list has no listener but still rejects bind.
function Get-JulepinLoopbackPort([int]$Preferred) {
    foreach ($candidate in @($Preferred, 0)) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $candidate)
        try {
            $listener.ExclusiveAddressUse = $true
            $listener.Start()
            return $listener.LocalEndpoint.Port
        } catch [Net.Sockets.SocketException] {
            if ($candidate -eq 0) { throw }
        } finally {
            $listener.Stop()
        }
    }
}

Push-Location -LiteralPath $PSScriptRoot
try {
    $bin = '.\package\native\bin'
    if (!(Test-Path -LiteralPath 'secret')) {
        if (Test-Path -LiteralPath 'data/PG_VERSION') {
            throw "Existing database found. Restore the original secret in $PSScriptRoot."
        }
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        [IO.File]::WriteAllText("$PSScriptRoot\secret", [Convert]::ToBase64String($bytes))
    }
    if (!(Test-Path -LiteralPath 'data/PG_VERSION')) {
        & "$bin\initdb.exe" -D data -U julepin --pwfile=secret -A scram-sha-256 --locale=C -E UTF8
        if ($LASTEXITCODE) { throw 'initdb failed' }
    }
    & "$bin\pg_ctl.exe" status -D data | Out-Null
    if ($LASTEXITCODE) {
        $dbPort = Get-JulepinLoopbackPort 55439
        & "$bin\pg_ctl.exe" start -w -D data -l postgres.log -o "-p $dbPort -h 127.0.0.1"
        if ($LASTEXITCODE) { throw "PostgreSQL failed to start. See $PSScriptRoot\postgres.log" }
    }
    # On a second launch use this cluster's running port, even if the original
    # preferred port has since become available.
    $dbPort = [int](Get-Content -LiteralPath 'data/postmaster.pid' -TotalCount 4)[3]
    if ($dbPort -lt 1 -or $dbPort -gt 65535) { throw 'Invalid database port.' }
    $env:JULEPIN_DSN = "host=127.0.0.1 port=$dbPort dbname=postgres user=julepin password=$(Get-Content -LiteralPath secret) sslmode=disable"
} finally {
    Pop-Location
}
