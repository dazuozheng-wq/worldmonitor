import { Panel } from './Panel';
import { getQuantDingerUrl } from '@/services/quantdinger-navigation';
import { openExternalUrl } from '@/services/external-navigation';
import { unsafeRawHtml } from '@/utils/sanitize';
import './quant-research-panel.css';

const TRADING_AGENTS_URL = 'https://github.com/TauricResearch/TradingAgents';

function renderResearchHub(): string {
  return `
    <section class="quant-research-hub">
      <header class="quant-research-hero">
        <div>
          <div class="quant-research-eyebrow">GLOBAL FINANCIAL INTELLIGENCE</div>
          <h3>全球市场研究 · 中国 A 股深度分析</h3>
          <p>把行情监控、市场广度、板块情绪、策略回测和 AI 研究放在同一工作流中。所有结论必须能追溯到数据源、统计范围和时间戳。</p>
        </div>
        <span class="quant-research-local-badge">本地优先 · 研究与模拟</span>
      </header>

      <div class="quant-research-kpis">
        <article><strong>26</strong><span>精选全球基准指数</span><small>覆盖美洲、欧洲、亚太、印度、中东</small></article>
        <article><strong>沪深京</strong><span>中国重点市场</span><small>全 A 口径必须先完成来源核验</small></article>
        <article><strong>日线优先</strong><span>策略研究周期</span><small>先验证历史数据，再评估信号</small></article>
      </div>

      <div class="quant-research-section-heading">
        <div><h3>研究与分析引擎</h3><p>各引擎独立运行，通过明确接口交换数据，不混用数据库或密钥。</p></div>
      </div>
      <div class="quant-research-grid">
        <article class="quant-research-card is-primary">
          <div class="quant-research-card-top"><span class="quant-research-icon">QD</span><span class="quant-research-state is-pending">本地部署待验收</span></div>
          <h4>QuantDinger · 量化研究引擎</h4>
          <p>策略研究、因子分析、历史回测、参数优化、过拟合检查和模拟交易。作为独立本地服务运行。</p>
          <div class="quant-research-endpoint"><span>本地入口</span><code>127.0.0.1:8888</code></div>
          <button type="button" class="quant-research-action" data-action="quantdinger">打开 QuantDinger</button>
          <small>服务未完成本机健康检查前，入口可能暂时无法访问。</small>
        </article>

        <article class="quant-research-card">
          <div class="quant-research-card-top"><span class="quant-research-icon">TA</span><span class="quant-research-state is-pending">接入准备中</span></div>
          <h4>TradingAgents · 多智能体分析</h4>
          <p>用于多角色市场研究、观点交叉验证和投资决策讨论。AI 输出只作研究辅助，必须附带行情与新闻证据。</p>
          <div class="quant-research-endpoint"><span>运行状态</span><b>尚未完成本地部署</b></div>
          <button type="button" class="quant-research-action is-secondary" data-action="tradingagents">查看开源项目</button>
          <small>当前仅登记官方源码入口，不代表已连接或正在运行。</small>
        </article>
      </div>

      <div class="quant-research-section-heading">
        <div><h3>中国 A 股指标实验室</h3><p>保留原有策略规则，迁移时不擅自放宽信号，不用不完整数据生成回测成绩。</p></div>
      </div>
      <div class="quant-research-indicator-grid">
        <article class="quant-research-indicator">
          <div><strong>883957 全 A 冰点反转 V2</strong><span class="quant-research-state is-gated">数据口径待核验</span></div>
          <p>3 日广度平滑、近 15 日极端冰点、广度金叉、指数转强、20 个交易日去重。规则引擎已独立保留，未验证全 A 同口径历史前不发信号。</p>
        </article>
        <article class="quant-research-indicator">
          <div><strong>TRIN 阿姆士 + 宽广度</strong><span class="quant-research-state is-pending">待接入</span></div>
          <p>需要同一市场范围的上涨/下跌家数与成交额。不得把两个不同指数的统计拼成沪深京全 A 数据。</p>
        </article>
        <article class="quant-research-indicator">
          <div><strong>B 位定位器</strong><span class="quant-research-state is-pending">待迁移验证</span></div>
          <p>主图显示，聚焦主力放量突破和上涨启动；保留信号宁少勿滥的过滤原则。</p>
        </article>
        <article class="quant-research-indicator">
          <div><strong>A 股订单流 V1.1</strong><span class="quant-research-state is-pending">数据能力待确认</span></div>
          <p>POC 区间、Delta、CVD、逐价位失衡和吸收识别。先确认可用的逐笔/分钟数据覆盖，再决定可验证范围。</p>
        </article>
      </div>

      <div class="quant-research-section-heading">
        <div><h3>数据质量与接入边界</h3><p>当前已建立数据通路和页面框架，但并非所有数据源都已完成实盘权限与历史验证。</p></div>
      </div>
      <div class="quant-research-data-grid">
        <article><strong>全球行情</strong><span>26 个精选指数进入默认报价批次；不是全球所有交易所的完整覆盖。</span></article>
        <article><strong>同花顺金融 API</strong><span>涨跌停、连板、热股和异动接口已接入代码；API Key、权限和实时数据仍需本机验证。</span></article>
        <article><strong>Tushare 行业资金</strong><span>moneyflow_ind_ths 属于供应商行业统计，不等于交易所确认的主力净流入；需配置并验证 Token。</span></article>
        <article><strong>883957 全 A 广度</strong><span>必须核对沪深京范围、成分排除规则、涨跌平家数与同日指数收盘；未核验前保持不可用。</span></article>
      </div>

      <footer class="quant-research-footer">
        <strong>回测验收标准</strong>
        <span>历史成分股 · 复权口径 · 停复牌 · 新股/退市 · 交易日历 · 手续费与滑点 · 数据时间戳 · 样本外验证</span>
        <small>没有真实历史数据和可复现测试，不展示胜率、收益率或最大回撤等虚构结果。</small>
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
      }
    });
  }
}
