[CmdletBinding()]
param(
    [string]$InstallDir = 'D:\QuantDinger',
    [switch]$SkipBrowser
)

$ErrorActionPreference = 'Stop'

function Assert-DockerReady {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Docker Desktop is not installed or docker.exe is not on PATH.'
    }
    docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        throw 'Docker Desktop is installed but its Linux engine is not running. Start Docker Desktop, then retry.'
    }
    docker compose version *> $null
    if ($LASTEXITCODE -ne 0) {
        throw 'Docker Compose v2 is required.'
    }
}

Assert-DockerReady

$composeFile = Join-Path $InstallDir 'docker-compose.yml'
if (-not (Test-Path -LiteralPath $composeFile)) {
    Write-Host "QuantDinger is not installed in $InstallDir. Starting the official Windows installer..." -ForegroundColor Yellow
    $installer = Join-Path $env:TEMP 'quantdinger-install.ps1'
    Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/OpenByteInc/QuantDinger/main/install.ps1' -OutFile $installer
    $previousInstallDir = $env:QUANTDINGER_INSTALL_DIR
    try {
        $env:QUANTDINGER_INSTALL_DIR = $InstallDir
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer
        if ($LASTEXITCODE -ne 0) {
            throw "QuantDinger installer failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        if ($null -eq $previousInstallDir) {
            Remove-Item Env:\QUANTDINGER_INSTALL_DIR -ErrorAction SilentlyContinue
        } else {
            $env:QUANTDINGER_INSTALL_DIR = $previousInstallDir
        }
        Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
    }
} else {
    Write-Host 'Starting the existing QuantDinger stack...' -ForegroundColor Cyan
    Push-Location $InstallDir
    try {
        docker compose -f docker-compose.yml up -d
        if ($LASTEXITCODE -ne 0) {
            throw 'QuantDinger could not be started. Check Docker Desktop and the service logs.'
        }
    }
    finally {
        Pop-Location
    }
}

if (-not $SkipBrowser) {
    Start-Process 'http://127.0.0.1:8888'
}
