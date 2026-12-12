[CmdletBinding()]
param(
    [string]$InstallDir = 'D:\QuantDinger'
)

$ErrorActionPreference = 'Stop'
$composeFile = Join-Path $InstallDir 'docker-compose.yml'
if (-not (Test-Path -LiteralPath $composeFile)) {
    Write-Host "QuantDinger is not installed at $InstallDir." -ForegroundColor Yellow
    exit 0
}

Push-Location $InstallDir
try {
    # Deliberately do not pass --volumes: preserve the database and research history.
    docker compose -f docker-compose.yml down
    if ($LASTEXITCODE -ne 0) {
        throw 'QuantDinger could not be stopped cleanly.'
    }
    Write-Host 'QuantDinger stopped. Database and persistent volumes were kept.' -ForegroundColor Green
}
finally {
    Pop-Location
}
