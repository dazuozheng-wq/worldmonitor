# Windows 本地部署与金融数据初始化

本文对应本仓库分支 \`feat/global-financial-intelligence-foundation\`，目标是在 Windows 11 上使用 Docker Desktop + 本地 Redis 运行 World Monitor fork。它不是 Railway 云部署步骤。

## 1. 本机前置条件

- Windows 10/11 64 位。
- Git for Windows。
- Docker Desktop，已启动 Linux containers / WSL2 backend，且 \`docker compose version\` 可用。
- Node.js 24（最低 22.19.0），npm 随 Node 安装。
- 建议预留至少 20 GB 磁盘空间；Docker 构建期间需要额外内存和网络下载空间。

先打开 PowerShell，确认：

\`\`\`powershell
git --version
node --version
npm --version
docker compose version
docker info
\`\`\`

## 2. 克隆正确分支（包含 Financial-API 子模块）

\`\`\`powershell
git clone --branch feat/global-financial-intelligence-foundation --single-branch --recurse-submodules https://github.com/dazuozheng-wq/worldmonitor.git D:\\全球金融市场智能监控与分析平台
cd D:\\全球金融市场智能监控与分析平台
\`\`\`

若目录已存在，不要重复克隆；先确认当前仓库为 \`dazuozheng-wq/worldmonitor\`，再运行：

\`\`\`powershell
git status
git switch feat/global-financial-intelligence-foundation
git pull --ff-only origin feat/global-financial-intelligence-foundation
git submodule update --init --recursive
\`\`\`

如果工作区有未提交修改，先备份，不要直接覆盖。

## 3. 一键安装、构建和启动

\`\`\`powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
.\\scripts\\setup-local-windows.ps1
\`\`\`

脚本会：
1. 检查 Git、Node.js 版本和 Docker Desktop 引擎；
2. 安装根目录依赖（\`npm ci\`）；
3. 从 \`.env.example\` 创建本地 \`.env\`，自动生成四个本地随机密钥；
4. 使用当前 fork/分支源码构建并启动 World Monitor、AIS relay 和本地 Redis；
5. 运行所选全球金融数据采集任务；
6. 打开 \`http://localhost:3000\`。

默认目录为 \`D:\\全球金融市场智能监控与分析平台\`。如需更换目录：

\`\`\`powershell
.\\scripts\\setup-local-windows.ps1 -InstallDir 'E:\\WorldMonitor'
\`\`\`

只部署、不立即采集数据：

\`\`\`powershell
.\\scripts\\setup-local-windows.ps1 -SkipSeed
\`\`\`

## 4. 配置金融数据密钥

所有密钥只保存在本机项目根目录的 \`.env\` 文件中。不要把密钥提交到 Git，也不要粘贴到聊天中。

重点配置：

| 变量 | 用途 | 是否必须 |
|---|---|---|
| \`FINNHUB_API_KEY\` | 辅助全球股票行情覆盖 | 可选 |
| \`HITHINK_FINANCE_API_KEY\` | A股涨跌停、炸板、连板梯队、热门股、异常监控和指数目录 | 需要使用同花顺数据时配置 |
| \`HITHINK_FINANCE_ENABLED=true\` | 显式启用 Hithink 采集 | 与上项同时设置 |
| \`TUSHARE_TOKEN\` | 同花顺行业盘后净额数据 | 可选 |

Hithink API Key 需要对应接口权限，具体额度和计费以账号页面及服务条款为准。公开文档没有给出可确认的统一免费额度。

保存 \`.env\` 后，执行：

\`\`\`powershell
docker compose up -d
.\\scripts\\seed-local-market-data.ps1
\`\`\`

Hithink API Key 只由本机运行的采集脚本读取，不传入浏览器，也不传入 World Monitor 主容器；主容器只接收启用状态。Tushare Token 同样由本机采集脚本使用。

## 5. 本地金融数据采集范围

\`scripts/seed-local-market-data.ps1\` 按顺序执行以下任务：

- 全球股票与主要指数行情（项目已配置的股票/指数目录及可用行情源）；
- S&P 500 市场广度（这是美股成分股广度，不是中国全A广度）；
- 大宗商品；
- 外汇；
- 全球市场扩展数据包：加密资产、ETF 数据、跨资产联动、黄金 ETF、沪深港通，以及在密钥和权限允许时的 A 股短线情绪与行业数据。

采集脚本会把结果写入本机 Docker Redis。脚本强制使用 \`http://localhost:8079\` 和本地 \`REDIS_TOKEN\`，避免误写入云端 Upstash。

## 6. 当前 A 股数据边界（必须如实区分）

- Hithink 外部 API 可提供的涨停、跌停、炸板、连板梯队、热门股和异常监控数据，取决于账号权限及当日接口状态。
- Tushare 的同花顺行业资金净额属于供应商定义的行业资金估算，不等于交易所确认的主力资金，也不能替代个股主力资金明细。
- 当前 \`seed-market-breadth.mjs\` 计算的是 S&P 500 广度，不是沪深京全A广度。
- 883957 的精确指数映射、沪深京完整股票池及同日上涨/下跌/平盘家数，仍须用真实授权数据核验；在此之前，全A冰点反转 V2 必须保持不可用，不能拿上证指数、沪深300或S&P 500广度代替。
- 尚未完成至少 10 个相同交易日的 883957 RISECOUNT/FALLCOUNT 对照，也未完成真实历史回测。因此不会宣称信号已通过实盘数据验证。

## 7. 检查、日志和停止

\`\`\`powershell
docker compose ps
docker compose logs --tail=200 worldmonitor
docker compose logs --tail=200 redis-rest
\`\`\`

停止本地服务（保留 Redis 数据）：

\`\`\`powershell
docker compose down
\`\`\`

重新启动：

\`\`\`powershell
docker compose up -d
\`\`\`

不要随意运行 \`docker compose down -v\`；\`-v\` 会删除本地 Redis 数据卷。

## 8. 完成标准

本地部署只有在以下项目都核验后才算完成：

1. Docker 中 World Monitor、AIS relay、Redis 和 Redis REST proxy 均正常运行；
2. 本机 \`http://localhost:3000\` 可打开；
3. 全球股票/指数、商品、外汇等数据任务有成功写入记录；
4. A股 Hithink 接口权限和统计日期通过实际请求验证；
5. 本地 API 能从 Redis 读回采集结果；
6. 883957 映射及全A广度通过同口径历史数据核验后，才允许启用冰点信号。

任何一个数据源不可用时，应显示“缺失/待核验”，不能用 0 或其他指数数据冒充。
