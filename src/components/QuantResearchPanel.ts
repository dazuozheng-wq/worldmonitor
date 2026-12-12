import { Panel } from './Panel';
import { getQuantDingerUrl } from '@/services/quantdinger-navigation';
import { openExternalUrl } from '@/services/external-navigation';
import { GLOBAL_MARKET_BENCHMARKS } from '@/config/global-market-benchmarks';
import { unsafeRawHtml } from '@/utils/sanitize';
import './quant-research-panel.css';

const TRADING_AGENTS_URL = 'https://github.com/TauricResearch/TradingAgents';
const FINANCIAL_API_URL = 'https://github.com/Hithink-Tech-Org/Financial-API';

type ResearchState = 'connected' | 'configured' | 'pending' | 'gated';

function stateLabel(state: ResearchState): string {
  const labels: Record<ResearchState, string> = {
    connected: '代码已接入',
    configured: '需要本机配置',
    pending: '待部署验收',
    gated: '数据核验门槛',
  };
  return labels[state];
}

function stateClass(state: ResearchState): string {
  return `quant-research-state is-${state}`;
}

function renderResearchHub(): string {
  const benchmarkCount = GLOBAL_MARKET_BENCHMARKS.length;
  const sourceRows = [
    {
      name: '全球主要指数行情',
      state: 'connected' as const,
      detail: `${benchmarkCount} 个精选基准已纳入报价清单；不代表覆盖全球全部交易所。`,
      evidence: '现有 MarketService 报价链 · 批次时间与缺失报价在行情面板显示',
    },
    {
      name: '同花顺金融 API',
      state: 'configured' as const,
      detail: '涨跌停、炸板、连板、热股、异动及指数目录已有服务端采集代码。',
      evidence: '需要 HITHINK_FINANCE_API_KEY、接口权限和真实请求验收',
    },
    {
      name: '行业 / 概念板块轮动',
      state: 'gated' as const,
      detail: '行业与概念指数目录已有采集基础，但板块行情快照、涨跌排名和持续主线识别尚未完成。',
      evidence: '需按同一交易日批量取指数行情，校验样本覆盖后再展示领涨 / 领跌榜',
    },
    {
      name: 'Tushare 行业资金统计',
      state: 'configured' as const,
      detail: '行业净额为供应商统计值，不是交易所确认的主力资金净流入。',
      evidence: '需要 TUSHARE_TOKEN；缺失或失败时显示不可用，不补零',
    },
    {
      name: '883957 沪深京全 A 广度',
      state: 'gated' as const,
      detail: '全市场分页聚合器与测试已存在，但尚未启用定时采集，也未证明其证券范围等同 883957。',
      evidence: '须核验 883957 精确代码、同日涨跌平家数，并与同花顺至少 10 个交易日交叉核对',
    },
    {
      name: 'A 股历史日线',
      state: 'gated' as const,
      detail: '官方全市场 Parquet 日线与复权事件下载路线已识别；当前尚未完成下载、入库和回测。',
      evidence: '需验证复权因子、停复牌、新股、退市股、历史成分和数据授权',
    },
  ];

  return `
    <section class="quant-research-hub">
      <header class="quant-research-hero">
        <div class="quant-research-hero-copy">
          <div class="quant-research-eyebrow">GLOBAL FINANCIAL INTELLIGENCE</div>
          <h3>全球金融监控 · 量化研究工作台</h3>
          <p>全球市场为主框架，中国沪深京 A 股为重点研究市场。行情事实、供应商估算、指标计算与 AI 解读分层展示，任何数据缺口都明确标记。</p>
        </div>
        <div class="quant-research-hero-tags">
          <span class="quant-research-local-badge">本地优先</span>
          <span class="quant-research-local-badge">先研究 · 后模拟</span>
        </div>
      </header>

      <div class="quant-research-kpis" aria-label="研究范围">
        <article class="quant-research-kpi">
          <span class="quant-research-kpi-value">${benchmarkCount}</span>
          <span class="quant-research-kpi-label">精选全球基准</span>
          <small>来自现有报价目录</small>
        </article>
        <article class="quant-research-kpi">
          <span class="quant-research-kpi-value">沪深京</span>
          <span class="quant-research-kpi-label">中国重点市场</span>
          <small>全 A 广度仍须同口径验证</small>
        </article>
        <article class="quant-research-kpi">
          <span class="quant-research-kpi-value">日线</span>
          <span class="quant-research-kpi-label">优先研究周期</span>
          <small>先保证历史数据质量</small>
        </article>
      </div>

      <section class="quant-research-section">
        <div class="quant-research-section-heading">
          <div><span class="quant-research-section-index">01 / ENGINES</span><h3>研究引擎</h3><p>各引擎独立部署，避免重复数据库、密钥混用和服务相互影响。</p></div>
        </div>
        <div class="quant-research-grid">
          <article class="quant-research-card is-primary">
            <div class="quant-research-card-top">
              <span class="quant-research-icon">QD</span>
              <span class="${stateClass('pending')}">${stateLabel('pending')}</span>
            </div>
            <h4>QuantDinger</h4>
            <p>量化策略、因子研究、历史回测、参数优化与模拟交易。作为独立本地服务运行。</p>
            <div class="quant-research-endpoint"><span>默认本地入口</span><code>127.0.0.1:8888</code></div>
            <button type="button" class="quant-research-action" data-action="quantdinger">打开量化研究</button>
            <small>按钮只打开本地服务；服务是否启动须在本机完成健康检查。</small>
          </article>

          <article class="quant-research-card">
            <div class="quant-research-card-top">
              <span class="quant-research-icon">TA</span>
              <span class="${stateClass('pending')}">${stateLabel('pending')}</span>
            </div>
            <h4>TradingAgents</h4>
            <p>多智能体研究、不同分析角色的观点交叉检查和研究报告。输出必须引用可核验行情与新闻。</p>
            <div class="quant-research-endpoint"><span>当前状态</span><b>源码已登记 · 本地部署待验收</b></div>
            <button type="button" class="quant-research-action is-secondary" data-action="tradingagents">查看项目源码</button>
            <small>不把 AI 观点当作行情事实，也不自动执行交易。</small>
          </article>
        </div>
      </section>

      <section class="quant-research-section">
        <div class="quant-research-section-heading">
          <div><span class="quant-research-section-index">02 / DATA QUALITY</span><h3>数据源与质量状态</h3><p>以下状态表示代码/验收阶段，不代表已经获得实时数据或完成历史验证。</p></div>
          <button type="button" class="quant-research-text-action" data-action="financial-api">查看金融 API 文档 ↗</button>
        </div>
        <div class="quant-research-source-list">
          ${sourceRows.map((row) => `
            <article class="quant-research-source-row">
              <div class="quant-research-source-main">
                <strong>${row.name}</strong>
                <span class="${stateClass(row.state)}">${stateLabel(row.state)}</span>
              </div>
              <p>${row.detail}</p>
              <small>${row.evidence}</small>
            </article>
          `).join('')}
        </div>
      </section>

      <section class="quant-research-section">
        <div class="quant-research-section-heading">
          <div><span class="quant-research-section-index">03 / A-SHARE LAB</span><h3>中国 A 股指标实验室</h3><p>保留既定规则，信号宁少勿滥；数据不合格时不输出交易信号。</p></div>
        </div>
        <div class="quant-research-indicator-grid">
          <article class="quant-research-indicator">
            <div class="quant-research-indicator-heading"><strong>883957 全 A 冰点反转 V2</strong><span class="${stateClass('gated')}">${stateLabel('gated')}</span></div>
            <p>3 日广度平滑、近 15 日极端冰点、广度上穿、指数转强及 20 个交易日去重。规则引擎独立保留，不放宽触发条件。</p>
            <small>当前缺口：全 A 同口径历史广度与精确指数历史尚未完成交叉验证。</small>
          </article>
          <article class="quant-research-indicator">
            <div class="quant-research-indicator-heading"><strong>TRIN 阿姆士 + 宽广度</strong><span class="${stateClass('gated')}">${stateLabel('gated')}</span></div>
            <p>需要同一沪深京市场范围的上涨/下跌家数及对应成交额，统一单位和交易日。</p>
            <small>禁止把不同指数统计拼成全 A TRIN。</small>
          </article>
          <article class="quant-research-indicator">
            <div class="quant-research-indicator-heading"><strong>B 位定位器 V2.1</strong><span class="${stateClass('pending')}">${stateLabel('pending')}</span></div>
            <p>主图显示，聚焦放量突破与上涨启动；保留多条件确认和严格过滤。</p>
            <small>迁移后需在同一复权口径下做样本内外测试。</small>
          </article>
          <article class="quant-research-indicator">
            <div class="quant-research-indicator-heading"><strong>A 股订单流 V1.1</strong><span class="${stateClass('gated')}">${stateLabel('gated')}</span></div>
            <p>POC 区间、Delta、CVD、逐价位买卖失衡和吸收识别。</p>
            <small>逐笔/分钟数据覆盖与主动买卖方向定义未验收前，不宣称为真实订单流。</small>
          </article>
        </div>
      </section>

      <footer class="quant-research-footer">
        <div><strong>回测质量门槛</strong><span>历史成分 · 复权因子 · 停复牌 · 新股/退市 · 交易日历 · 手续费滑点 · 样本外验证</span></div>
        <p>未完成真实数据核验和可复现回测前，不展示虚构的胜率、收益率、最大回撤或资金流入结论。</p>
      </footer>
    </section>
  `;
}

export class QuantResearchPanel extends Panel {
  constructor() {
    super({
      id: 'quant-research',
      title: '量化研究中心',
      infoTooltip: '全球市场与中国 A 股量化研究入口。数据状态、指标规则和回测结果均需可追溯。',
    });

    this.setSafeContent(
      unsafeRawHtml(renderResearchHub(), 'Quantitative research hub static product content'),
      () => this.reportDataPainted(),
    );

    this.content.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest<HTMLButtonElement>('[data-action]');
      if (!button) return;

      if (button.dataset.action === 'quantdinger') {
        void openExternalUrl(getQuantDingerUrl(), undefined, { sameTabFallback: false });
      } else if (button.dataset.action === 'tradingagents') {
        void openExternalUrl(TRADING_AGENTS_URL, undefined, { sameTabFallback: false });
      } else if (button.dataset.action === 'financial-api') {
        void openExternalUrl(FINANCIAL_API_URL, undefined, { sameTabFallback: false });
      }
    });
  }
}
