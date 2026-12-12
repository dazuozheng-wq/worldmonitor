[CmdletBinding()]
param(
    [string]$ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
)

$ErrorActionPreference = 'Stop'
$envFile = Join-Path $ProjectDir '.env'

function Import-DotEnv([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) {
        throw "Missing $Path. Run scripts/setup-local-windows.ps1 first."
    }
    foreach ($line in Get-Content -LiteralPath $Path) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
        if ($trimmed -match '^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$') {
            $name = $Matches[1]
            $value = $Matches[2].Trim()
            if ($value.Length -ge 2 -and (
                ($value.StartsWith('"') -and $value.EndsWith('"')) -or
                ($value.StartsWith("'") -and $value.EndsWith("'"))
            )) {
                $value = $value.Substring(1, $value.Length - 2)
            } else {
                $value = ($value -replace '\s+#.*$', '').Trim()
            }
            [Environment]::SetEnvironmentVariable($name, $value, 'Process')
        }
    }
}

Import-DotEnv $envFile

if ([string]::IsNullOrWhiteSpace($env:REDIS_TOKEN)) {
    throw 'REDIS_TOKEN is missing in .env. Re-run scripts/setup-local-windows.ps1.'
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'Node.js 24 is required. Install Node.js 24 and reopen PowerShell.'
}

# Always target the local Docker Redis proxy. Do not accidentally write seed
# output to a cloud Upstash database if production credentials also exist.
$env:UPSTASH_REDIS_REST_URL = 'http://localhost:8079'
$env:UPSTASH_REDIS_REST_TOKEN = $env:REDIS_TOKEN

$compose = Get-Command docker -ErrorAction SilentlyContinue
if (-not $compose) { throw 'Docker Desktop is required.' }
Push-Location $ProjectDir
try {
    Write-Host 'Checking local containers...' -ForegroundColor Cyan
    & docker compose ps
    if ($LASTEXITCODE -ne 0) { throw 'Cannot query Docker Compose. Start Docker Desktop first.' }

    if ($env:HITHINK_FINANCE_ENABLED -eq 'true' -and -not [string]::IsNullOrWhiteSpace($env:HITHINK_FINANCE_API_KEY)) {
        Write-Host 'Hithink A-share API is enabled. The API key will be used only by the host-side collector.' -ForegroundColor Green
    } else {
        Write-Warning 'Hithink A-share sentiment is not enabled. Add HITHINK_FINANCE_API_KEY and set HITHINK_FINANCE_ENABLED=true in .env to collect limit-up/down, ladder and hot-stock data.'
    }
    if ([string]::IsNullOrWhiteSpace($env:TUSHARE_TOKEN)) {
        Write-Warning 'TUSHARE_TOKEN is not configured. Industry net-flow estimates will remain unavailable.'
    }

    $seeders = @(
        @{ Label = '全球股票与主要指数'; Path = 'scripts/seed-market-quotes.mjs' },
        @{ Label = '美股市场广度（S&P 500，不代表A股广度）'; Path = 'scripts/seed-market-breadth.mjs' },
        @{ Label = '全球大宗商品'; Path = 'scripts/seed-commodity-quotes.mjs' },
        @{ Label = '全球外汇'; Path = 'scripts/seed-fx-rates.mjs' },
        @{ Label = '全球市场扩展、ETF/加密资产及A股情绪'; Path = 'scripts/seed-bundle-market-backup.mjs' }
    )

    $results = @()
    foreach ($seeder in $seeders) {
        Write-Host ''
        Write-Host ">>> $($seeder.Label)" -ForegroundColor Cyan
        & node $seeder.Path
        $code = $LASTEXITCODE
        $results += [PSCustomObject]@{
            Label = $seeder.Label
            Script = $seeder.Path
            ExitCode = $code
        }
        if ($code -eq 0) {
            Write-Host "完成：$($seeder.Path)" -ForegroundColor Green
        } else {
            Write-Warning "该数据任务返回退出码 $code，继续执行其他数据任务。"
        }
    }

    Write-Host ''
    Write-Host '=== 本地数据任务汇总 ===' -ForegroundColor Cyan
    $results | Format-Table -AutoSize

    try {
        $sentiment = Invoke-RestMethod -Uri 'http://localhost:3000/api/market/v1/get-china-a-share-sentiment' -Method Get -TimeoutSec 15
        if ($sentiment.data) { $sentiment = $sentiment.data }
        Write-Host 'A股情绪接口读取结果：' -ForegroundColor Cyan
        [PSCustomObject]@{
            Available = $sentiment.available
            MarketDate = $sentiment.marketDate
            Index883957Available = $sentiment.index883957Available
            CapitalFlowAvailable = $sentiment.capitalFlowAvailable
        } | Format-List
    } catch {
        Write-Warning '暂时无法从本地 API 读取 A股情绪接口。先确认 worldmonitor 容器已启动，再检查 docker compose logs。'
    }

    $failed = @($results | Where-Object { $_.ExitCode -ne 0 })
    if ($failed.Count -eq $results.Count) {
        throw '所有数据任务均失败。请检查上方错误、网络和本地 Redis 容器。'
    }
    if ($failed.Count -gt 0) {
        Write-Warning "$($failed.Count) 个数据任务未完成；其他成功数据仍保留在本地 Redis。"
    } else {
        Write-Host '所选本地市场数据任务均已正常结束。' -ForegroundColor Green
    }
} finally {
    Pop-Location
}
