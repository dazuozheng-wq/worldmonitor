[CmdletBinding()]
param(
    [string]$InstallDir = 'D:\全球金融市场智能监控与分析平台',
    [string]$Branch = 'feat/global-financial-intelligence-foundation',
    [switch]$SkipSeed
)

$ErrorActionPreference = 'Stop'
$Repository = 'https://github.com/dazuozheng-wq/worldmonitor.git'

function Require-Command([string]$Name, [string]$InstallHint) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Missing prerequisite: $Name. $InstallHint"
    }
}

function Invoke-Git([string[]]$Arguments) {
    & git @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Git command failed: git $($Arguments -join ' ')"
    }
}

function New-RandomHex([int]$ByteCount = 32) {
    $bytes = New-Object byte[] $ByteCount
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}

function Get-EnvValue([string]$Path, [string]$Name) {
    if (-not (Test-Path -LiteralPath $Path)) { return '' }
    $pattern = '^\s*' + [regex]::Escape($Name) + '\s*='
    foreach ($line in Get-Content -LiteralPath $Path) {
        if ($line -match $pattern) {
            $value = ($line -split '=', 2)[1].Trim()
            if ($value.Length -ge 2 -and (
                ($value.StartsWith('"') -and $value.EndsWith('"')) -or
                ($value.StartsWith("'") -and $value.EndsWith("'"))
            )) {
                $value = $value.Substring(1, $value.Length - 2)
            }
            return $value
        }
    }
    return ''
}

function Set-EnvValue([string]$Path, [string]$Name, [string]$Value) {
    $lines = @()
    if (Test-Path -LiteralPath $Path) {
        $lines = @(Get-Content -LiteralPath $Path)
    }
    $pattern = '^\s*' + [regex]::Escape($Name) + '\s*='
    $found = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match $pattern) {
            $lines[$i] = "$Name=$Value"
            $found = $true
            break
        }
    }
    if (-not $found) { $lines += "$Name=$Value" }
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllLines($Path, [string[]]$lines, $encoding)
}

Write-Host '=== World Monitor Windows 本地部署 ===' -ForegroundColor Cyan
Require-Command 'git' 'Install Git for Windows, then reopen PowerShell.'
Require-Command 'node' 'Install Node.js 24 (minimum 22.19.0), then reopen PowerShell.'
Require-Command 'npm' 'Install Node.js 24, which includes npm.'
Require-Command 'docker' 'Install Docker Desktop and start its Linux container engine.'

$nodeText = (& node --version).Trim().TrimStart('v')
try { $nodeVersion = [version]$nodeText } catch { throw "Cannot parse Node.js version: $nodeText" }
if ($nodeVersion -lt [version]'22.19.0') {
    throw "Node.js $nodeText is too old. Install Node.js 24 (minimum 22.19.0)."
}
Write-Host "Node.js $nodeText detected." -ForegroundColor Green

& docker compose version *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker Compose v2 is unavailable. Update/start Docker Desktop.' }
& docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop is installed but its engine is not running. Start Docker Desktop and retry.' }

$parent = Split-Path -Parent $InstallDir
if (-not (Test-Path -LiteralPath $parent)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
}

if (-not (Test-Path -LiteralPath $InstallDir)) {
    Write-Host "Cloning $Branch into $InstallDir ..."
    & git clone --branch $Branch --single-branch --recurse-submodules $Repository $InstallDir
    if ($LASTEXITCODE -ne 0) { throw 'Git clone failed. Check network access and GitHub repository permissions.' }
} else {
    if (-not (Test-Path -LiteralPath (Join-Path $InstallDir '.git'))) {
        throw "The target folder exists but is not a Git repository: $InstallDir. Choose another -InstallDir or move that folder."
    }
    $origin = (& git -C $InstallDir remote get-url origin).Trim()
    if ($origin -notmatch 'github\.com[:/]dazuozheng-wq/worldmonitor(?:\.git)?$') {
        throw "The existing folder points to a different Git remote: $origin"
    }
    $dirty = @(& git -C $InstallDir status --porcelain)
    if ($dirty.Count -gt 0) {
        throw "The repository has local changes. Commit or back them up before updating: $InstallDir"
    }
    Invoke-Git @('-C', $InstallDir, 'fetch', 'origin')
    & git -C $InstallDir switch $Branch *> $null
    if ($LASTEXITCODE -ne 0) {
        Invoke-Git @('-C', $InstallDir, 'switch', '--track', '-c', $Branch, "origin/$Branch")
    }
    Invoke-Git @('-C', $InstallDir, 'pull', '--ff-only', 'origin', $Branch)
    Invoke-Git @('-C', $InstallDir, 'submodule', 'update', '--init', '--recursive')
}

Push-Location $InstallDir
try {
    Write-Host 'Installing Node dependencies (npm ci)...' -ForegroundColor Cyan
    & npm ci
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed. Review the npm output above.' }

    $envFile = Join-Path $InstallDir '.env'
    if (-not (Test-Path -LiteralPath $envFile)) {
        Copy-Item (Join-Path $InstallDir '.env.example') $envFile
    }

    foreach ($name in @('RELAY_SHARED_SECRET', 'REDIS_PASSWORD', 'REDIS_TOKEN', 'WM_SESSION_SECRET')) {
        if ([string]::IsNullOrWhiteSpace((Get-EnvValue $envFile $name))) {
            Set-EnvValue $envFile $name (New-RandomHex)
        }
    }
    if ([string]::IsNullOrWhiteSpace((Get-EnvValue $envFile 'WM_PORT'))) {
        Set-EnvValue $envFile 'WM_PORT' '3000'
    }
    if ([string]::IsNullOrWhiteSpace((Get-EnvValue $envFile 'HITHINK_FINANCE_ENABLED'))) {
        Set-EnvValue $envFile 'HITHINK_FINANCE_ENABLED' 'false'
    }

    Write-Host 'Building and starting the local Docker stack from this fork/branch...' -ForegroundColor Cyan
    & docker compose up -d --build
    if ($LASTEXITCODE -ne 0) { throw 'Docker build/start failed. Run: docker compose logs --tail=200' }

    & docker compose ps

    if (-not $SkipSeed) {
        Write-Host 'Starting the selected global-market data seeders...' -ForegroundColor Cyan
        & (Join-Path $InstallDir 'scripts\seed-local-market-data.ps1') -ProjectDir $InstallDir
    }

    Write-Host ''
    Write-Host 'Local deployment command completed.' -ForegroundColor Green
    Write-Host "Dashboard: http://localhost:$((Get-EnvValue $envFile 'WM_PORT'))"
    Write-Host "Project:   $InstallDir"
    Write-Host 'Secrets are stored in the local .env file and are not printed.'
    Start-Process "http://localhost:$((Get-EnvValue $envFile 'WM_PORT'))"
} finally {
    Pop-Location
}
