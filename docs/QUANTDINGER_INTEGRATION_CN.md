# QuantDinger 本地量化研究模块接入

## 目标

将 QuantDinger 作为 World Monitor 的独立本地量化研究服务接入，不把它的数据库、Redis、Kafka 或工作进程合并进 World Monitor。World Monitor 继续负责全球监测与告警；QuantDinger 负责量化研究、因子、策略回测和模拟交易。

## 本地拓扑

- World Monitor：现有 Windows + Docker Desktop 部署，默认浏览器入口 `http://localhost:3000`。
- QuantDinger：独立部署在 `D:\QuantDinger`，默认桌面 Web 入口 `http://127.0.0.1:8888`。
- QuantDinger API：默认只绑定本机回环地址 `127.0.0.1:5000`。
- QuantDinger PostgreSQL、Redis、任务 Redis 和 Kafka 使用自己的 Compose 网络与持久卷。
- World Monitor 市场面板提供 QuantDinger 快捷入口。通过 `VITE_QUANTDINGER_URL` 可调整入口地址；该变量是 Vite 构建时配置，修改后需要重新构建 World Monitor。

## 安装与启动

前置条件：Windows 10/11、Docker Desktop 已启动，并使用 Linux containers / WSL2 后端；Docker Compose v2 可用。

在 World Monitor 仓库根目录打开 PowerShell：

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
.\scripts\start-quantdinger.ps1
```

首次启动会调用 QuantDinger 官方 Windows 安装器，安装目录固定为 `D:\QuantDinger`，并交互式设置管理员账号、密码和端口。不要把管理员密码或本地 `.env` 内容发送到聊天或提交到 Git。

后续启动同一命令即可。停止服务：

```powershell
.\scripts\stop-quantdinger.ps1
```

停止脚本不会删除 Docker volumes，数据库和研究历史会保留。

## World Monitor 快捷入口

市场面板标题栏增加 QuantDinger 按钮，默认打开 `http://127.0.0.1:8888`。如端口变化，在 World Monitor 根目录的本地 `.env` 设置：

```dotenv
VITE_QUANTDINGER_URL=http://127.0.0.1:8888
```

然后重新构建并启动 World Monitor：

```powershell
docker compose up -d --build worldmonitor
```

## 数据接入边界

此阶段只完成两个本地系统的独立部署入口，不代表行情数据库已经打通。后续数据集成应通过明确的服务端 API / 数据适配器完成，不能让浏览器直接访问数据库或把 API 密钥编译进 Vite 前端。

A 股接入验收至少包括：

1. 沪深京股票代码和交易所后缀映射；
2. 日线、分钟线及原始/复权价格口径；
3. 交易日历、停牌、除权除息和缺失数据处理；
4. 历史成分股快照，避免幸存者偏差；
5. 883957 全A指数与同口径 RISECOUNT / FALLCOUNT 市场广度；
6. 数据时间戳、来源、覆盖率和异常值报告。

未完成以上核验前，不应将 QuantDinger 的默认行情源当作沪深京全A历史回测依据。先使用研究和模拟交易，不连接真实交易账户。

## 安全与资源

QuantDinger 是独立的多容器应用，包含数据库、缓存、任务队列和后台工作进程，会额外占用内存、磁盘和 CPU。其数据库、Redis、Kafka 与 API 端口应继续保持本机绑定或容器私网，不应直接暴露到公网。升级前先备份 `D:\QuantDinger\.env` 和数据库卷。
