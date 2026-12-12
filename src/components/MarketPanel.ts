import { Panel } from './Panel';
import { t } from '@/services/i18n';
import { sparklineSpanHtml } from './_sparkline-span';
import type { MarketData, CryptoData, TokenData } from '@/types';
import { formatCommodityPrice, formatPrice, formatQuotePrice, formatChange, getChangeClass, getHeatmapClass } from '@/utils';
import { escapeHtml, unsafeRawHtml } from '@/utils/sanitize';
import { miniSparkline } from '@/utils/sparkline';
import { COMMODITIES, SITE_VARIANT } from '@/config';
import { createWatchlistButton } from './watchlist-modal';
import { createQuantDingerButton } from '@/services/quantdinger-navigation';
import {
  renderChinaCorporateDisclosureSignals,
  type ChinaCorporateDisclosureSnapshot,
} from './market-disclosures';
import {
  composeMarketPanelContent,
  groupUnavailableSymbols,
  type UnavailableSymbolGroup,
} from './market-panel-content';
import type {
  GetChinaAshareSentimentResponse,
  MarketQuoteUnavailable,
  MarketQuoteUnavailableReason,
} from '@/generated/client/worldmonitor/market/v1/service_client';
import { PHYSICAL_DIVERGENCE_CONTRACT } from '../../shared/physical-divergence-contract.js';
import { openMarketChartModal } from './market-chart-modal';
import { semanticText } from '@/utils/theme-colors';
import { navigateToStockResearch } from '@/features/stock-research/stock-research-overlay';
import { normalizeStockResearchSymbol } from '@/features/stock-research/stock-research-route';
import {
  bindMarketChartActivation,
  getMarketChartRowAttributes,
} from './market-chart-interactions';
import {
  buildGlobalMarketOverviewSections,
  GLOBAL_MARKET_BENCHMARK_SYMBOL_SET,
} from '@/config/global-market-benchmarks';
import { summarizeGlobalMarketSnapshot, summarizeMarketAlignment } from '@/services/market-snapshot-quality';
import {
  describeChinaAshareEndpoint,
  formatChinaAshareTimestamp,
  getChinaAshareEndpointLabel,
  getChinaAshareEndpointStatusClass,
  getChinaAshareEndpointStatusLabel,
  summarizeChinaAshareEndpointCoverage,
} from '@/services/china-a-share-data-quality';
import '../styles/global-market-overview.css';

// Not in the `common` namespace on purpose: `common` ships whole inside the
// budgeted first-paint shell bundle, and this notice only ever renders after a
// market fetch has completed.
const UNAVAILABLE_REASON_KEYS: Record<MarketQuoteUnavailableReason, string> = {
  MARKET_QUOTE_UNAVAILABLE_REASON_UNSPECIFIED: 'components.markets.unavailable.notFound',
  MARKET_QUOTE_UNAVAILABLE_REASON_NOT_FOUND: 'components.markets.unavailable.notFound',
  MARKET_QUOTE_UNAVAILABLE_REASON_PROVIDER_ERROR: 'components.markets.unavailable.providerError',
  MARKET_QUOTE_UNAVAILABLE_REASON_PROVIDER_RATE_LIMITED: 'components.markets.unavailable.rateLimited',
  MARKET_QUOTE_UNAVAILABLE_REASON_PROVIDER_NOT_CONFIGURED: 'components.markets.unavailable.notConfigured',
  MARKET_QUOTE_UNAVAILABLE_REASON_REQUEST_LIMIT_EXCEEDED: 'components.markets.unavailable.requestLimit',
  MARKET_QUOTE_UNAVAILABLE_REASON_UPSTREAM_BUDGET_EXHAUSTED: 'components.markets.unavailable.budget',
  MARKET_QUOTE_UNAVAILABLE_REASON_SEED_UNAVAILABLE: 'components.markets.unavailable.seed',
};

function unavailableSymbolLine(group: UnavailableSymbolGroup): string {
  // An unrecognized reason (a server ahead of this bundle) still names the
  // symbols rather than dropping the line — silence is the bug being fixed.
  const reason = t(UNAVAILABLE_REASON_KEYS[group.reason] ?? 'components.markets.unavailable.notFound');
  const symbols = group.symbols.join(', ');
  return group.overflow > 0
    ? t('components.markets.unavailable.symbolsMore', { symbols, count: group.overflow, reason })
    : t('components.markets.unavailable.symbols', { symbols, reason });
}

export class MarketPanel extends Panel {
  private _markets: MarketData[] = [];
  private _marketsRateLimited = false;
  private _marketsUnavailable: readonly MarketQuoteUnavailable[] = [];
  private _disclosures: ChinaCorporateDisclosureSnapshot | null = null;
  private _chinaAshareSentiment: GetChinaAshareSentimentResponse | null = null;
  private _displaySymbols: Set<string> | null = null;
  private _asOf: string | null = null;

  constructor() {
    super({ id: 'markets', title: t('panels.markets'), infoTooltip: t('components.markets.infoTooltip') });
    this.header.appendChild(createWatchlistButton());
    this.header.appendChild(createQuantDingerButton());

    // Delegated once on the persistent content element (each render only swaps
    // innerHTML): click or Enter/Space on a plottable ticker opens its terminal chart.
    // Rows are marked role="button" purely on having a plottable series, so
    // every one of them must lead somewhere. The research route only accepts
    // /^[A-Z][A-Z0-9.-]{0,14}$/, which rejects the caret-prefixed indices
    // (^GSPC, ^DJI, ^IXIC …) and digit-leading Asian tickers (0700.HK,
    // 600519.SS …) that lead this panel — those keep the chart modal rather
    // than becoming announced-but-inert controls.
    bindMarketChartActivation(this.content, () => this._markets, (stock) => {
      if (normalizeStockResearchSymbol(stock.symbol)) navigateToStockResearch(stock.symbol, stock);
      else openMarketChartModal(stock);
    });
  }

  public renderMarkets(
    data: MarketData[],
    rateLimited?: boolean,
    unavailable?: readonly MarketQuoteUnavailable[],
    options?: { displaySymbols?: readonly string[]; asOf?: string },
  ): void {
    this._markets = data;
    this._marketsRateLimited = Boolean(rateLimited);
    this._marketsUnavailable = unavailable ?? [];
    this._displaySymbols = options?.displaySymbols ? new Set(options.displaySymbols) : null;
    this._asOf = options?.asOf ?? null;
    this._renderMarketsAndDisclosures();
  }

  public renderDisclosures(snapshot: ChinaCorporateDisclosureSnapshot | null | undefined): void {
    this._disclosures = snapshot ?? null;
    this._renderMarketsAndDisclosures();
  }

  public renderChinaAshareSentiment(snapshot: GetChinaAshareSentimentResponse | null | undefined): void {
    this._chinaAshareSentiment = snapshot ?? null;
    this._renderMarketsAndDisclosures();
  }

  private _renderChinaAshareSentiment(): string {
    const snapshot = this._chinaAshareSentiment;
    if (!snapshot) return '';

    const title = t('components.chinaAshareSentiment.title', { defaultValue: '中国 A 股短线情绪' });
    if (!snapshot.available) {
      return `
        <section class="china-a-share-sentiment china-a-share-sentiment-unavailable">
          <div class="china-a-share-sentiment-header">
            <div>
              <div class="china-a-share-sentiment-title">${escapeHtml(title)}</div>
              <div class="china-a-share-sentiment-subtitle">Hithink Finance API</div>
            </div>
            <span class="china-a-share-sentiment-status is-pending">待连接</span>
          </div>
          <div class="china-a-share-sentiment-empty">尚未取得同花顺金融 API 的有效数据。配置服务器端 API Key 并启用采集后，这里会显示涨跌停、连板梯队、热股和异动监控。</div>
        </section>
      `;
    }

    const number = (value?: number): string => (
      typeof value === 'number' && Number.isFinite(value)
        ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(value)
        : '—'
    );
    const percent = (value?: number): string => (
      typeof value === 'number' && Number.isFinite(value)
        ? `${(value * 100).toFixed(1)}%`
        : '—'
    );
    const marketDate = snapshot.marketDate || '交易日待核验';
    const endpointSummary = summarizeChinaAshareEndpointCoverage(
      snapshot.endpointStates,
      snapshot.totalEndpointCount,
    );
    const coverage = `${endpointSummary.covered}/${endpointSummary.total} 接口可用`;
    const hasEndpointGaps = snapshot.partial
      || endpointSummary.partial > 0
      || endpointSummary.unavailable > 0
      || endpointSummary.unknown > 0;
    const stateLabel = hasEndpointGaps ? '部分可用' : '接口正常';
    const indexStatus = snapshot.index883957Available
      ? `${snapshot.index883957Code} ${snapshot.index883957Price?.toFixed(3) ?? '—'} ${typeof snapshot.index883957ChangePct === 'number' && Number.isFinite(snapshot.index883957ChangePct) ? formatChange(snapshot.index883957ChangePct) : '—'}（指数行情已返回，全 A 广度口径仍待核验）`
      : snapshot.index883957Status === 'not-found'
        ? '883957 未在官方指数目录中找到'
        : snapshot.index883957Status === 'snapshot-unavailable'
          ? '883957 行情暂不可用'
          : '883957 映射待核验';
    const endpointRows = snapshot.endpointStates.map((entry) => `
      <li class="china-a-share-endpoint-row">
        <div class="china-a-share-endpoint-heading">
          <strong>${escapeHtml(getChinaAshareEndpointLabel(entry.id))}</strong>
          <span class="china-a-share-endpoint-status ${getChinaAshareEndpointStatusClass(entry.state)}">${getChinaAshareEndpointStatusLabel(entry.state)}</span>
        </div>
        <div class="china-a-share-endpoint-meta">
          <span>${escapeHtml(describeChinaAshareEndpoint(entry))}</span>
          <time>${escapeHtml(formatChinaAshareTimestamp(entry.sourceTimestamp))}</time>
        </div>
      </li>
    `).join('');
    const flows = snapshot.capitalFlowAvailable ? snapshot.industryFlows ?? [] : [];
    const leaders = flows.filter((row) => row.netAmountYi > 0 && row.changePct > 0).slice(0, 3);
    const candidates = leaders.map((row) => row.industry).join('、');
    const flowRows = [...flows.filter((f) => f.netAmountYi > 0).slice(0, 3),
      ...flows.filter((f) => f.netAmountYi < 0).slice(-3).reverse()].map((row) =>
      `<li><span>${escapeHtml(row.industry)}</span><strong>${row.netAmountYi > 0 ? '+' : ''}${row.netAmountYi.toFixed(2)} 亿</strong><small>${row.changePct > 0 ? '+' : ''}${row.changePct.toFixed(2)}%</small></li>`).join('');
    const ice = snapshot.icePoint;
    const iceStatus = !ice ? '待数据核验'
      : ice.status !== 'ready' ? '历史样本积累中'
        : ice.signal ? '触发反转信号'
          : ice.suppressedByCooldown ? '20 日过滤中' : '条件未全部满足';
    const iceStatusClass = ice?.signal ? 'is-triggered'
      : !ice || ice.status !== 'ready' ? 'is-pending' : 'is-idle';
    const iceConditions = [
      { label: '极端冰点', passed: ice?.extremeIcePoint },
      { label: '广度金叉', passed: ice?.breadthReversal },
      { label: '指数转强', passed: ice?.indexStrength },
    ].map((item) => `
      <span class="china-a-share-ice-condition ${item.passed === undefined ? 'is-unknown' : item.passed ? 'is-met' : 'is-not-met'}">
        ${escapeHtml(item.label)} · ${item.passed === undefined ? '待核验' : item.passed ? '满足' : '未满足'}
      </span>
    `).join('');
    const iceExplanation = !ice
      ? '尚未取得同一交易日、同一沪深京范围的合格广度与 883957 收盘历史，因此不计算、不生成信号。'
      : '严格沿用 V2：3 日平滑、近 15 日极端冰点、广度上穿信号线、指数站上上行 MA5，并执行 20 个交易日去重。';
    const metric = (label: string, value: string, hint = '') => `
      <div class="china-a-share-metric">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(value)}</strong>
        ${hint ? `<small>${escapeHtml(hint)}</small>` : ''}
      </div>
    `;
    const reasons = snapshot.limitUpReasons.slice(0, 6).map((item) => `
      <li><span>${escapeHtml(item.reason)}</span><strong>${number(item.count)}</strong></li>
    `).join('');
    const hotStocks = snapshot.hotStocks.slice(0, 6).map((item) => `
      <li>
        <span><b>${item.rank ? `#${number(item.rank)} ` : ''}${escapeHtml(item.name || item.thscode)}</b><small>${escapeHtml(item.thscode)}</small></span>
        <em class="${item.rankTrend === 'up' ? 'is-up' : item.rankTrend === 'down' ? 'is-down' : ''}">${escapeHtml(item.rankTrend || '—')}</em>
      </li>
    `).join('');
    const exact = snapshot.exactBoards.filter((row) => row.boardNum != null && row.stockCount != null)
      .sort((a, b) => b.boardNum! - a.boardNum!);
    const ladder = exact.length ? exact.map((row) =>
      `<li><span>${number(row.boardNum)} 板</span><strong>${number(row.stockCount)} 家</strong></li>`).join('')
      : snapshot.ladderLevels.map((item) => `
      <li><span>${escapeHtml(item.label)}</span><strong>${number(item.count)}</strong></li>
    `).join('');
    const topLimitUps = snapshot.limitUpStocks.slice(0, 5).map((item) => `
      <li>
        <span><b>${escapeHtml(item.name || item.thscode)}</b><small>${escapeHtml(item.continueDayText || item.thscode)}</small></span>
        <em>${escapeHtml(item.limitUpReason || '原因未提供')}</em>
      </li>
    `).join('');
    const boardLabels = new Map([['one', '首板'], ['two', '二板'], ['three', '三板'], ['four', '四板'], ['five_plus', '五板及以上']]);
    const boardStats = snapshot.pageBoards.slice(0, 5).map((item) => `
      <li><span>${escapeHtml(boardLabels.get(item.boardLevel) ?? item.boardLevel)}</span><strong>${number(item.stockCount)}</strong><small>${percent(item.promotionRate)}</small></li>
    `).join('');
    const endpointAvailable = (id: string): boolean => {
      const state = snapshot.endpointStates.find((item) => item.id === id)?.state;
      return state === 'available' || state === 'partial';
    };
    const reasonNote = !endpointAvailable('limitUpPool')
      ? '涨停池数据暂不可用。'
      : snapshot.endpointStates.find((item) => item.id === 'limitUpPool')?.truncated
        ? `涨停原因仅基于已获取的 ${number(snapshot.limitUpSampleCount)} 条样本，列表还有后续页。`
        : `涨停原因样本 ${number(snapshot.limitUpSampleCount)} 条。`;
    const abnormalCount = endpointAvailable('abnormalMonitorList')
      ? number(snapshot.abnormalStocks.length)
      : '—';
    const industryIndexCount = endpointAvailable('industryIndexCatalog')
      ? number(snapshot.industryIndexCount)
      : '—';
    const conceptIndexCount = endpointAvailable('conceptIndexCatalog')
      ? number(snapshot.conceptIndexCount)
      : '—';

    return `
      <section class="china-a-share-sentiment">
        <div class="china-a-share-sentiment-header">
          <div>
            <div class="china-a-share-sentiment-title">${escapeHtml(title)}</div>
            <div class="china-a-share-sentiment-subtitle">${escapeHtml(marketDate)} · ${escapeHtml(snapshot.sourceName || 'Hithink Finance API')} · ${escapeHtml(coverage)}</div>
          </div>
          <span class="china-a-share-sentiment-status ${hasEndpointGaps ? 'is-partial' : 'is-ready'}">${stateLabel}</span>
        </div>
        <details class="china-a-share-data-quality">
          <summary>
            <span>数据源与质量检查</span>
            <span>正常 ${endpointSummary.available} · 部分 ${endpointSummary.partial} · 不可用 ${endpointSummary.unavailable + endpointSummary.unknown}</span>
          </summary>
          <ul class="china-a-share-endpoint-list">
            ${endpointRows || '<li class="is-empty">暂无接口状态明细</li>'}
          </ul>
        </details>
        <div class="china-a-share-metrics">
          ${metric('涨停池', number(snapshot.limitUpPoolTotal))}
          ${metric('跌停池', number(snapshot.limitDownPoolTotal))}
          ${metric('炸板池', number(snapshot.limitBreakPoolTotal))}
          ${metric('统计口径封板', number(snapshot.sealedStockCount))}
          ${metric('封板率', percent(snapshot.sealRate), `打开 ${number(snapshot.openStockCount)} · 触板 ${number(snapshot.touchedLimitUpStockCount)}`)}
        </div>
        <section class="china-a-share-ice-signal" aria-label="883957 冰点反转 V2 状态">
          <div class="china-a-share-ice-header">
            <div>
              <strong>883957 冰点反转 V2</strong>
              <small>只在同日、同口径数据通过核验后计算</small>
            </div>
            <span class="china-a-share-ice-status ${iceStatusClass}">${escapeHtml(iceStatus)}</span>
          </div>
          <div class="china-a-share-ice-conditions">${iceConditions}</div>
          <p>${escapeHtml(iceExplanation)}</p>
        </section>
        <div class="china-a-share-sentiment-grid">
          <div class="china-a-share-sentiment-block">
            <h4>行业资金统计 · Tushare</h4>
            <ul>${flowRows || '<li class="is-empty">暂无可用的行业资金数据</li>'}</ul>
            <p>${flows.length ? escapeHtml('观察方向 · ' + (candidates || '暂无同时上涨的正净额行业')) : escapeHtml(snapshot.capitalFlowNote || 'Tushare 行业资金数据尚未取得。')}</p>
            <p>供应商统计口径，不等同于交易所逐笔确认净流入；Hithink 外部 API 未开放主力资金端点。</p>
          </div>
          <div class="china-a-share-sentiment-block">
            <h4>涨停题材 · 每股每项计一次</h4>
            <ul>${reasons || '<li class="is-empty">暂无原因数据</li>'}</ul>
            <p>${escapeHtml(reasonNote)}</p>
          </div>
          <div class="china-a-share-sentiment-block">
            <h4>热股榜</h4>
            <ul>${hotStocks || '<li class="is-empty">暂无热股数据</li>'}</ul>
          </div>
          <div class="china-a-share-sentiment-block">
            <h4>连板梯队 · ${exact.length ? '按实际板数' : '展示样本'}</h4>
            <ul>${ladder || '<li class="is-empty">暂无连板数据</li>'}</ul>
            <p>${exact.length ? '按同花顺涨停统计分组' : '天梯列表有展示上限，仅供参考。'}</p>
          </div>
          <div class="china-a-share-sentiment-block">
            <h4>涨停股票样本</h4>
            <ul>${topLimitUps || '<li class="is-empty">暂无涨停股票</li>'}</ul>
          </div>
          <div class="china-a-share-sentiment-block">
            <h4>晋级率统计</h4>
            <ul>${boardStats || '<li class="is-empty">暂无晋级率数据</li>'}</ul>
          </div>
        </div>
        <div class="china-a-share-sentiment-footer">
          <span>883957：${escapeHtml(indexStatus)}</span>
          <span>异动监控：${abnormalCount} 条</span>
          <span>板块目录：行业 ${industryIndexCount} · 概念 ${conceptIndexCount}</span>
          <span>来源时间（北京时间）：${escapeHtml(formatChinaAshareTimestamp(snapshot.sourceTimestamp))}</span>
          <span>采集时间（北京时间）：${escapeHtml(formatChinaAshareTimestamp(snapshot.updatedAt))}</span>
        </div>
        <div class="china-a-share-sentiment-note">涨停原因、热股和异动榜均按各自接口的返回范围展示；存在分页或截断时，不代表全市场完整排名。</div>
      </section>
    `;
  }

  private _renderGlobalMarketOverview(): string {
    const sections = buildGlobalMarketOverviewSections(this._markets);
    const snapshot = summarizeGlobalMarketSnapshot(sections, this._asOf);
    const coverageLabel = snapshot.missingCount > 0
      ? t('components.globalMarket.quoteCoverageWithMissing', {
        defaultValue: 'Quotes {{available}}/{{total}} · {{missing}} unavailable',
        available: snapshot.availableCount,
        total: snapshot.totalCount,
        missing: snapshot.missingCount,
      })
      : t('components.globalMarket.quoteCoverage', {
        defaultValue: 'Quotes {{available}}/{{total}}',
        available: snapshot.availableCount,
        total: snapshot.totalCount,
      });
    const ageLabel = snapshot.ageMs === null
      ? t('components.globalMarket.snapshotTimeUnavailable', { defaultValue: 'Batch time unavailable' })
      : snapshot.ageMs < 60_000
        ? t('components.panelFreshness.time.justNow', { defaultValue: 'just now' })
        : snapshot.ageMs < 3_600_000
          ? t('components.panelFreshness.time.compactMinutes', {
            defaultValue: '{{count}}m',
            count: Math.floor(snapshot.ageMs / 60_000),
          })
          : snapshot.ageMs < 86_400_000
            ? t('components.panelFreshness.time.compactHours', {
              defaultValue: '{{count}}h',
              count: Math.floor(snapshot.ageMs / 3_600_000),
            })
            : t('components.panelFreshness.time.compactDays', {
              defaultValue: '{{count}}d',
              count: Math.floor(snapshot.ageMs / 86_400_000),
            });
    const updatedLabel = snapshot.ageMs === null
      ? ageLabel
      : snapshot.ageMs < 60_000
        ? t('components.globalMarket.snapshotJustUpdated', { defaultValue: 'Batch updated just now' })
        : t('components.globalMarket.snapshotUpdated', {
          defaultValue: 'Batch updated {{age}} ago',
          age: ageLabel,
        });
    const exactSnapshotTime = snapshot.asOfMs === null
      ? ''
      : new Date(snapshot.asOfMs).toLocaleString();
    const sectionsHtml = sections.map((section) => {
      const rows = section.benchmarks.map((benchmark) => {
        const quote = benchmark.quote;
        const hasChange = typeof quote?.change === 'number' && Number.isFinite(quote.change);
        const rowAttrs = quote && benchmark.quoteIndex !== null
          ? getMarketChartRowAttributes(
            quote as MarketData,
            benchmark.quoteIndex,
            t('components.markets.chart.title', { symbol: benchmark.display }),
          )
          : ' class="market-item global-market-benchmark-unavailable" aria-disabled="true"';
        const price = quote?.price != null
          ? formatQuotePrice(benchmark.symbol, quote.price)
          : '—';
        const change = hasChange ? formatChange(quote!.change!) : '—';
        const changeClass = hasChange ? getChangeClass(quote!.change!) : '';
        const sparkline = quote && hasChange ? miniSparkline(quote.sparkline, quote.change!) : '';
        return `
          <div${rowAttrs}>
            <div class="market-info">
              <span class="market-name">${escapeHtml(benchmark.name)}</span>
              <span class="market-symbol">${escapeHtml(benchmark.display)}</span>
            </div>
            <div class="market-data">
              ${sparkline}
              <span class="market-price">${escapeHtml(price)}</span>
              <span class="market-change ${changeClass}">${escapeHtml(change)}</span>
            </div>
          </div>
        `;
      }).join('');
      return `
        <section class="global-market-region" aria-label="${escapeHtml(section.label)}">
          <div class="global-market-region-title">${escapeHtml(section.label)}</div>
          ${rows}
        </section>
      `;
    }).join('');

    return `
      <section class="global-market-overview" aria-label="Global market benchmarks">
        <div class="global-market-overview-heading">
          <span class="global-market-overview-title">Global benchmarks</span>
          <div class="global-market-overview-status">
            <span class="global-market-overview-coverage">${escapeHtml(coverageLabel)}</span>
            <span class="global-market-overview-updated"${exactSnapshotTime ? ` title="${escapeHtml(exactSnapshotTime)}"` : ''}>${escapeHtml(updatedLabel)}</span>
          </div>
        </div>
        <div class="global-market-overview-note">${escapeHtml(summarizeMarketAlignment(sections))}</div>
        <div class="global-market-overview-grid">${sectionsHtml}</div>
        <div class="global-market-overview-note">Selected major indices only; quote coverage is not full-market breadth. The snapshot timestamp is a batch refresh marker, not each index's last trade time; prices may remain unchanged while an exchange is closed.</div>
      </section>
    `;
  }

  private _renderMarketsAndDisclosures(): void {
    const disclosureHtml = renderChinaCorporateDisclosureSignals(this._disclosures);
    const visibleMarkets = this._markets.filter((stock) =>
      !GLOBAL_MARKET_BENCHMARK_SYMBOL_SET.has(stock.symbol)
      && (this._displaySymbols === null || this._displaySymbols.has(stock.symbol)),
    );
    const benchmarkHtml = this._markets.length > 0 ? this._renderGlobalMarketOverview() : '';
    const chinaAshareHtml = this._renderChinaAshareSentiment();
    const watchlistHeading = visibleMarkets.length > 0
      ? '<div class="global-market-watchlist-heading">Tracked instruments</div>'
      : '';
    const marketsHtml = benchmarkHtml + chinaAshareHtml + watchlistHeading + visibleMarkets
      .map((stock) => {
        const idx = this._markets.indexOf(stock);
        const attrs = getMarketChartRowAttributes(
          stock,
          idx,
          t('components.markets.chart.title', { symbol: stock.display }),
        );
        return `
      <div${attrs}>
        <div class="market-info">
          <span class="market-name">${escapeHtml(stock.name)}</span>
          <span class="market-symbol">${escapeHtml(stock.display)}</span>
        </div>
        <div class="market-data">
          ${miniSparkline(stock.sparkline, stock.change)}
          <span class="market-price">${escapeHtml(formatQuotePrice(stock.symbol, stock.price))}</span>
          <span class="market-change ${getChangeClass(stock.change!)}">${formatChange(stock.change!)}</span>
        </div>
      </div>
    `;
      })
      .join('');
    const content = composeMarketPanelContent({
      hasMarkets: this._markets.length > 0 || this._chinaAshareSentiment !== null,
      marketsHtml,
      disclosureHtml,
      unavailableMessage: this._marketsRateLimited
        ? t('common.rateLimitedMarket')
        : t('common.failedMarketData'),
      unavailableSymbolLines: groupUnavailableSymbols(this._marketsUnavailable).map(unavailableSymbolLine),
    });
    if (content.kind === 'retry') {
      this.showRetrying(content.message);
      return;
    }
    this.setSafeContent(unsafeRawHtml(
      content.html,
      'legacy Panel.setContent() migration',
    ), this._markets.length > 0 || this._chinaAshareSentiment?.available ? () => this.reportDataPainted() : undefined);
  }
}

export interface SectorValuation {
  trailingPE: number | null;
  forwardPE: number | null;
  beta: number | null;
  ytdReturn: number | null;
  threeYearReturn: number | null;
  fiveYearReturn: number | null;
}

type HeatmapTab = 'performance' | 'valuations';

export class HeatmapPanel extends Panel {
  private _tab: HeatmapTab = 'performance';
  private _heatmapData: Array<{ symbol?: string; name: string; change: number | null }> = [];
  private _sectorBars: Array<{ symbol: string; name: string; change1d: number }> = [];
  private _valuations: Record<string, SectorValuation> = {};
  private _staleValuationSymbols: Set<string> = new Set();

  constructor() {
    super({ id: 'heatmap', title: t('panels.heatmap'), infoTooltip: t('components.heatmap.infoTooltip') });
    this.content.addEventListener('click', (e) => {
      const tab = this.tabFromEvent(e);
      if (tab) this.selectTab(tab);
    });
    this.content.addEventListener('keydown', (e) => {
      if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
      const tab = this.tabFromEvent(e);
      if (!tab) return;
      e.preventDefault();
      this.selectTab(tab);
    });
  }

  private tabFromEvent(e: Event): HeatmapTab | null {
    const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab;
    return tab === 'performance' || tab === 'valuations' ? tab : null;
  }

  private selectTab(tab: HeatmapTab): void {
    this._tab = tab;
    this._render('user');
  }

  public renderHeatmap(
    data: Array<{ symbol?: string; name: string; change: number | null }>,
    sectorBars?: Array<{ symbol: string; name: string; change1d: number }>,
  ): void {
    this._heatmapData = data;
    this._sectorBars = sectorBars ?? [];
    this._render();
  }

  public updateValuations(
    valuations: Record<string, SectorValuation> | undefined,
    staleSymbols?: string[],
  ): void {
    // undefined = caller has no valuations to push (e.g. fresh fetch returned
    // a payload without the field). Leave prior state intact so returning
    // users don't see the Valuations tab vanish mid-session.
    if (valuations === undefined) return;
    this._staleValuationSymbols = new Set((staleSymbols ?? []).map((s) => s.toUpperCase()));
    if (Object.keys(valuations).length === 0) {
      this._valuations = {};
      if (this._tab === 'valuations') this._tab = 'performance';
      this._render();
      return;
    }
    // A record replayed from the seeder's last-good snapshot can arrive with
    // null-valued keys omitted. `SectorValuation` declares them `number | null`,
    // and every formatter guards with `=== null`, so a MISSING key would slip
    // through and reach `undefined.toFixed()`. Coerce to the declared shape.
    const normalized: Record<string, SectorValuation> = {};
    for (const [symbol, value] of Object.entries(valuations)) {
      normalized[symbol] = {
        trailingPE: value?.trailingPE ?? null,
        forwardPE: value?.forwardPE ?? null,
        beta: value?.beta ?? null,
        ytdReturn: value?.ytdReturn ?? null,
        threeYearReturn: value?.threeYearReturn ?? null,
        fiveYearReturn: value?.fiveYearReturn ?? null,
      };
    }
    this._valuations = normalized;
    this._render();
  }

  private _buildTabBar(): string {
    const hasValuations = Object.keys(this._valuations).length > 0;
    if (!hasValuations) return '';
    return `<div class="panel-tabs" style="margin-bottom:8px">
      <button class="panel-tab${this._tab === 'performance' ? ' active' : ''}" data-tab="performance">Performance</button>
      <button class="panel-tab${this._tab === 'valuations' ? ' active' : ''}" data-tab="valuations">Valuations</button>
    </div>`;
  }

  private _render(origin: 'user' | 'data' = 'data'): void {
    if (this._heatmapData.length === 0) {
      this.showRetrying(t('common.failedSectorData'));
      return;
    }

    const tabBar = this._buildTabBar();
    const body =
      this._tab === 'valuations' && Object.keys(this._valuations).length > 0
        ? this._renderValuations()
        : this._renderPerformance();
    const html = unsafeRawHtml(tabBar + body, 'legacy Panel.setContent() migration');
    if (origin === 'user') {
      this.setSafeContentImmediate(html, () => this.restoreSelectedTabFocus());
      return;
    }
    this.setSafeContent(html);
  }

  private restoreSelectedTabFocus(): void {
    this.content.querySelector<HTMLButtonElement>(`.panel-tab[data-tab="${this._tab}"]`)?.focus();
  }

  private _renderPerformance(): string {
    const data = this._heatmapData;
    const tileHtml =
      '<div class="heatmap">' +
      data
        .map((sector) => {
          const change = sector.change ?? 0;
          const tickerHtml = sector.symbol
            ? `<div class="sector-ticker">${escapeHtml(sector.symbol)}</div>`
            : '';
          return `
        <div class="heatmap-cell ${getHeatmapClass(change)}">
          ${tickerHtml}
          <div class="sector-change ${getChangeClass(change)}">${formatChange(change)}</div>
          <div class="sector-name">${escapeHtml(sector.name)}</div>
        </div>
      `;
        })
        .join('') +
      '</div>';

    if (this._sectorBars.length === 0) return tileHtml;

    const sorted = [...this._sectorBars]
      .filter((s) => Number.isFinite(s.change1d))
      .sort((a, b) => b.change1d - a.change1d);
    if (sorted.length === 0) return tileHtml;

    const maxAbs = Math.max(...sorted.map((s) => Math.abs(s.change1d)), 3);
    const barChartHtml =
      '<div class="heatmap-bar-chart">' +
      sorted
        .map((s) => {
          const pct = Math.min((Math.abs(s.change1d) / maxAbs) * 100, 100).toFixed(1);
          const isPos = s.change1d >= 0;
          const color = isPos ? 'var(--green)' : 'var(--red)';
          const sign = isPos ? '+' : '';
          return `<div class="heatmap-bar-row">
  <span class="heatmap-bar-label">${escapeHtml(s.symbol)}</span>
  <div class="heatmap-bar-track"><div class="heatmap-bar-fill" style="width:${pct}%;background:${color}"></div></div>
  <span class="heatmap-bar-value ${isPos ? 'positive' : 'negative'}">${sign}${s.change1d.toFixed(2)}%</span>
</div>`;
        })
        .join('') +
      '</div>';

    return tileHtml + barChartHtml;
  }

  private _renderValuations(): string {
    const entries = Object.entries(this._valuations)
      .map(([symbol, v]) => ({ symbol, ...v }))
      .filter((e) => e.forwardPE !== null || e.trailingPE !== null);

    if (entries.length === 0) {
      return '<div style="padding:8px;color:var(--text-dim);font-size:calc(var(--fs-body) * var(--wm-panel-effective-scale, 1))">No valuation data available</div>';
    }

    const sorted = [...entries].sort((a, b) => (a.forwardPE ?? a.trailingPE ?? 999) - (b.forwardPE ?? b.trailingPE ?? 999));
    const peValues = sorted.map((e) => e.forwardPE ?? e.trailingPE ?? 0).filter((v) => v > 0);
    const median = (peValues.length > 0 ? peValues[Math.floor(peValues.length / 2)] : undefined) ?? 20;
    const maxPE = Math.max(...peValues, 30);

    const nameMap = new Map(this._heatmapData.map((s) => [s.symbol, s.name]));
    const fmtPE = (v: number | null) => v !== null ? v.toFixed(1) : '--';
    const fmtPct = (v: number | null) => {
      if (v === null) return '--';
      const pct = v * 100;
      return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
    };
    const fmtBeta = (v: number | null) => v !== null ? v.toFixed(2) : '--';

    const peColor = (v: number | null): string => {
      if (v === null) return 'var(--text-dim)';
      if (v < median * 0.8) return 'var(--green)';
      if (v > median * 1.2) return 'var(--red)';
      return 'var(--yellow)';
    };

    const barChart =
      '<div class="heatmap-bar-chart" style="margin-bottom:12px">' +
      sorted
        .map((e) => {
          const pe = e.forwardPE ?? e.trailingPE ?? 0;
          const pct = Math.min((pe / maxPE) * 100, 100).toFixed(1);
          const color = peColor(pe > 0 ? pe : null);
          const label = nameMap.get(e.symbol) ?? e.symbol;
          return `<div class="heatmap-bar-row">
  <span class="heatmap-bar-label" title="${escapeHtml(e.symbol)}">${escapeHtml(label)}</span>
  <div class="heatmap-bar-track"><div class="heatmap-bar-fill" style="width:${pct}%;background:${color}"></div></div>
  <span class="heatmap-bar-value" style="color:${semanticText(color)}">${pe > 0 ? pe.toFixed(1) + 'x' : '--'}</span>
</div>`;
        })
        .join('') +
      '</div>';

    const tableRows = sorted
      .map((e) => {
        const name = nameMap.get(e.symbol) ?? e.symbol;
        // A stale row carries real numbers replayed from the seeder's last-good
        // snapshot, so it must not read as current data.
        const isStale = this._staleValuationSymbols.has(e.symbol.toUpperCase());
        const staleMark = isStale
          ? ` <span title="Last known value; not refreshed this cycle" style="color:var(--text-dim);font-size:calc(var(--fs-2xs) * var(--wm-panel-effective-scale, 1))">(stale)</span>`
          : '';
        return `<tr${isStale ? ' style="opacity:0.65"' : ''}>
  <td style="white-space:nowrap">${escapeHtml(name)}${staleMark}</td>
  <td style="text-align:right;color:${semanticText(peColor(e.trailingPE))}">${fmtPE(e.trailingPE)}</td>
  <td style="text-align:right;color:${semanticText(peColor(e.forwardPE))}">${fmtPE(e.forwardPE)}</td>
  <td style="text-align:right">${fmtBeta(e.beta)}</td>
  <td style="text-align:right;color:${semanticText(e.ytdReturn === null ? 'var(--text-dim)' : e.ytdReturn >= 0 ? 'var(--green)' : 'var(--red)')}">${fmtPct(e.ytdReturn)}</td>
</tr>`;
      })
      .join('');

    const table = `<div style="overflow-x:auto">
<table class="wm-table">
  <thead><tr>
    <th scope="col">Sector</th>
    <th scope="col" style="text-align:right">Trail P/E</th>
    <th scope="col" style="text-align:right">Fwd P/E</th>
    <th scope="col" style="text-align:right">Beta</th>
    <th scope="col" style="text-align:right">Year to date</th>
  </tr></thead>
  <tbody>${tableRows}</tbody>
</table></div>`;

    return barChart + table;
  }
}

interface EcbFxRateItem {
  currency: string;
  rate: number;
  change1d?: number | null;
}

export type CommoditiesTab = 'commodities' | 'physical' | 'fx' | 'xau';

export interface CommoditiesTabSelectionResult {
  ok: boolean;
  status: 'applied' | 'skipped' | 'denied' | 'invalid';
  effectiveTab: CommoditiesTab;
  reason?: 'unknown_tab' | 'tab_unavailable';
}

// Use the generated types directly — never hand-roll a subset, which silently
// drifts when the proto gains fields.
import type {
  GetPhysicalDivergenceIndexResponse,
  GetPhysicalPremiumsResponse,
  PhysicalDivergenceReading,
  PhysicalDivergenceState,
  PhysicalPremiumRegime,
  PhysicalPremiumTrend,
  PhysicalPremium,
} from '@/generated/client/worldmonitor/market/v1/service_client';

function physicalDivergenceStateCopy(
  state: PhysicalDivergenceState,
  historyPoints: number,
  reason = '',
): string {
  switch (state) {
    case 'PHYSICAL_DIVERGENCE_STATE_OK':
      return '';
    case 'PHYSICAL_DIVERGENCE_STATE_INSUFFICIENT_HISTORY':
      return t('components.commodities.divergence.states.insufficientHistory', {
        count: historyPoints,
        required: PHYSICAL_DIVERGENCE_CONTRACT.history.minimumPoints,
      });
    case 'PHYSICAL_DIVERGENCE_STATE_STALE_INPUT':
      if (reason === PHYSICAL_DIVERGENCE_CONTRACT.reasons.physicalPrintStale) {
        return `${t('components.commodities.physical')}: ${t('popups.expired')}`;
      }
      if (reason === PHYSICAL_DIVERGENCE_CONTRACT.reasons.paperSnapshotStale) {
        return `${t('components.commodities.paper')}: ${t('popups.expired')}`;
      }
      if (reason === PHYSICAL_DIVERGENCE_CONTRACT.reasons.fxSnapshotStale) {
        return `FX: ${t('popups.expired')}`;
      }
      return t('components.commodities.divergence.states.staleInput');
    case 'PHYSICAL_DIVERGENCE_STATE_MISSING_INPUT':
      return t('components.commodities.divergence.states.missingInput');
    case 'PHYSICAL_DIVERGENCE_STATE_UNSPECIFIED':
      throw new Error('Physical divergence state is unspecified');
    default: {
      const exhaustive: never = state;
      throw new Error(`Unknown physical divergence state: ${String(exhaustive)}`);
    }
  }
}

function physicalRegimeLabel(regime: PhysicalPremiumRegime): string {
  switch (regime) {
    case 'PHYSICAL_PREMIUM_REGIME_NORMAL':
      return t('components.commodities.divergence.regimes.normal');
    case 'PHYSICAL_PREMIUM_REGIME_ELEVATED':
      return t('components.commodities.divergence.regimes.elevated');
    case 'PHYSICAL_PREMIUM_REGIME_STRESSED':
      return t('components.commodities.divergence.regimes.stressed');
    case 'PHYSICAL_PREMIUM_REGIME_EXTREME':
      return t('components.commodities.divergence.regimes.extreme');
    case 'PHYSICAL_PREMIUM_REGIME_UNSPECIFIED':
      throw new Error('Ok physical divergence reading has no regime');
    default: {
      const exhaustive: never = regime;
      throw new Error(`Unknown physical premium regime: ${String(exhaustive)}`);
    }
  }
}

function physicalRegimeColor(regime: PhysicalPremiumRegime): string {
  switch (regime) {
    case 'PHYSICAL_PREMIUM_REGIME_NORMAL': return 'var(--green)';
    case 'PHYSICAL_PREMIUM_REGIME_ELEVATED': return 'var(--yellow)';
    case 'PHYSICAL_PREMIUM_REGIME_STRESSED': return 'var(--semantic-high)';
    case 'PHYSICAL_PREMIUM_REGIME_EXTREME': return 'var(--red)';
    case 'PHYSICAL_PREMIUM_REGIME_UNSPECIFIED':
      throw new Error('Ok physical divergence reading has no regime color');
    default: {
      const exhaustive: never = regime;
      throw new Error(`Unknown physical premium regime colour ${String(exhaustive)}`);
    }
  }
}

function physicalTrendArrow(trend: PhysicalPremiumTrend): string {
  switch (trend) {
    case 'PHYSICAL_PREMIUM_TREND_WIDENING': return '↑';
    case 'PHYSICAL_PREMIUM_TREND_STABLE': return '→';
    case 'PHYSICAL_PREMIUM_TREND_NARROWING': return '↓';
    case 'PHYSICAL_PREMIUM_TREND_UNSPECIFIED':
      throw new Error('Ok physical divergence reading has no trend');
    default: {
      const exhaustive: never = trend;
      throw new Error(`Unknown physical premium trend: ${String(exhaustive)}`);
    }
  }
}

// CCYUSD=X (e.g. EURUSD): USD is quote, rate = USD/FC → XAU_FC = XAU_USD / rate
// USDCCY=X (e.g. USDJPY, USDCHF): USD is base, rate = FC/USD → XAU_FC = XAU_USD * rate
const XAU_CURRENCY_CONFIG: Array<{ symbol: string; label: string; flag: string; multiply: boolean }> = [
  { symbol: 'EURUSD=X',  label: 'EUR', flag: '🇪🇺', multiply: false },
  { symbol: 'GBPUSD=X',  label: 'GBP', flag: '🇬🇧', multiply: false },
  { symbol: 'USDJPY=X',  label: 'JPY', flag: '🇯🇵', multiply: true  },
  { symbol: 'USDCNY=X',  label: 'CNY', flag: '🇨🇳', multiply: true  },
  { symbol: 'USDINR=X',  label: 'INR', flag: '🇮🇳', multiply: true  },
  { symbol: 'AUDUSD=X',  label: 'AUD', flag: '🇦🇺', multiply: false },
  { symbol: 'USDCHF=X',  label: 'CHF', flag: '🇨🇭', multiply: true  },
  { symbol: 'USDCAD=X',  label: 'CAD', flag: '🇨🇦', multiply: true  },
  { symbol: 'USDTRY=X',  label: 'TRY', flag: '🇹🇷', multiply: true  },
];

const COMMODITY_QUOTE_CURRENCY = new Map(COMMODITIES.map((c) => [c.symbol, c.currency]));

type CommodityCard = Pick<MarketData, 'display' | 'price' | 'change' | 'sparkline' | 'sparklineIntervalSeconds' | 'sparklineStartAt'> & { symbol?: string };

export class CommoditiesPanel extends Panel {
  private _tab: CommoditiesTab = 'commodities';
  private _commodityData: CommodityCard[] = [];
  private _fxRates: EcbFxRateItem[] = [];
  private _physicalPremiums: PhysicalPremium[] = [];
  private _physicalPremiumFxAsOf = '';
  private _physicalDivergence: GetPhysicalDivergenceIndexResponse | null = null;
  private _physicalDivergenceUnavailable = false;
  private _physicalComparisonAttempted = false;

  constructor() {
    super({ id: 'commodities', title: t('panels.commodities'), infoTooltip: t('components.commodities.infoTooltip') });

    this.content.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
      const tab = btn?.dataset.tab;
      if (tab) this.selectTab(tab);
    });
  }

  public getActiveTab(): CommoditiesTab {
    return this._tab;
  }

  public shouldRefreshPhysicalComparison(): boolean {
    return !this._physicalComparisonAttempted
      || this._tab === 'physical'
      || this._physicalPremiums.length === 0
      || this._physicalDivergenceUnavailable;
  }

  public selectTab(tab: string): CommoditiesTabSelectionResult {
    if (!['commodities', 'physical', 'fx', 'xau'].includes(tab)) {
      return { ok: false, status: 'invalid', effectiveTab: this._tab, reason: 'unknown_tab' };
    }
    const next = tab as CommoditiesTab;
    const available = next === 'commodities'
      || (next === 'physical' && this._physicalPremiums.length > 0)
      || (next === 'fx' && this._fxRates.length > 0)
      || (
        next === 'xau'
        && SITE_VARIANT === 'commodity'
        && this._commodityData.some((entry) => entry.symbol === 'GC=F' && entry.price !== null)
      );
    if (!available) {
      return { ok: false, status: 'denied', effectiveTab: this._tab, reason: 'tab_unavailable' };
    }
    if (this._tab === next) return { ok: true, status: 'skipped', effectiveTab: this._tab };
    this._tab = next;
    this._render();
    return { ok: true, status: 'applied', effectiveTab: this._tab };
  }

  public renderCommodities(data: CommodityCard[]): void {
    this._commodityData = data;
    this._render();
  }

  public updateFxRates(rates: EcbFxRateItem[]): void {
    this._fxRates = rates;
    this._render();
  }

  public updatePhysicalPremiums(response: GetPhysicalPremiumsResponse): void {
    this._physicalComparisonAttempted = true;
    this._physicalPremiums = response.premiums;
    this._physicalPremiumFxAsOf = response.fx?.asOf ?? '';
    this._render();
  }

  public updatePhysicalDivergence(response: GetPhysicalDivergenceIndexResponse): void {
    this._physicalComparisonAttempted = true;
    this._physicalDivergence = response;
    this._physicalDivergenceUnavailable = false;
    this._render();
  }

  public showPhysicalDivergenceUnavailable(): void {
    this._physicalComparisonAttempted = true;
    this._physicalDivergence = null;
    this._physicalDivergenceUnavailable = true;
    this._render();
  }

  public clearPhysicalPremiums(): void {
    this._physicalPremiums = [];
    this._physicalPremiumFxAsOf = '';
    this._physicalDivergence = null;
    this._physicalDivergenceUnavailable = false;
    this._physicalComparisonAttempted = false;
    if (this._tab === 'physical') this._tab = 'commodities';
    this._render();
  }

  /**
   * Rendering rebuilds the tab bar, and a rebuilt bar starts scrolled to the
   * left. Scroll the selected tab back into view, clear of the bar's 24px
   * edge fade.
   */
  private readonly revealActiveTab = (): void => {
    const bar = this.content.querySelector<HTMLElement>(':scope > .panel-tabs');
    const active = bar?.querySelector<HTMLElement>('.panel-tab.active');
    if (!bar || !active || bar.scrollWidth <= bar.clientWidth) return;
    const barBox = bar.getBoundingClientRect();
    const tabBox = active.getBoundingClientRect();
    if (tabBox.left < barBox.left) bar.scrollLeft += tabBox.left - barBox.left;
    else if (tabBox.right > barBox.right - 24) bar.scrollLeft += tabBox.right - (barBox.right - 24);
  };

  private _buildTabBar(hasPhysical: boolean, hasFx: boolean, hasXau: boolean): string {
    const firstTabLabel = t('components.commodities.commodities');
    const tabs: string[] = [
      `<button class="panel-tab${this._tab === 'commodities' ? ' active' : ''}" data-tab="commodities">${firstTabLabel}</button>`,
    ];
    if (hasPhysical) tabs.push(`<button class="panel-tab${this._tab === 'physical' ? ' active' : ''}" data-tab="physical">${t('components.commodities.physicalPremiums')}</button>`);
    if (hasFx) tabs.push(`<button class="panel-tab${this._tab === 'fx' ? ' active' : ''}" data-tab="fx">EUR FX</button>`);
    if (hasXau) tabs.push(`<button class="panel-tab${this._tab === 'xau' ? ' active' : ''}" data-tab="xau">XAU/FX</button>`);
    return tabs.length > 1 ? `<div class="panel-tabs" style="margin-bottom:8px">${tabs.join('')}</div>` : '';
  }

  private _renderPhysicalPremiums(): string {
    const rows = this._physicalPremiums.map((premium) => {
      if (!premium.physical || !premium.paper) return '';
      const metalKey = premium.metal === 'gold' ? 'gold' : 'silver';
      const metal = t(`components.commodities.metals.${metalKey}`);
      const unit = premium.physical.unit === 'kilogram' ? 'kg' : 'g';
      const physicalPrice = premium.physical.price.toLocaleString(undefined, { maximumFractionDigits: 2 });
      const paperPrice = premium.paper.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const premiumUsd = `${premium.premiumUsdPerOz >= 0 ? '+' : '-'}$${Math.abs(premium.premiumUsdPerOz).toFixed(2)}`;
      const premiumPct = `${premium.premiumPct >= 0 ? '+' : ''}${premium.premiumPct.toFixed(2)}%`;
      const divergence = this._physicalDivergence?.readings.find((reading) => reading.metal === premium.metal);
      const cohortMatches = divergence
        ? this._physicalDivergenceCohortMatches(divergence, premium)
        : false;
      const divergenceStatus = this._physicalDivergenceUnavailable
        ? ''
        : divergence && cohortMatches
        ? this._renderPhysicalDivergenceReading(divergence)
        : this._renderPhysicalDivergenceState('PHYSICAL_DIVERGENCE_STATE_MISSING_INPUT', 0);
      return `<div class="commodity-item physical-premium-item">
        <div class="commodity-name">${escapeHtml(metal)}</div>
        <div class="physical-premium-leg"><span class="physical-premium-label">${escapeHtml(t('components.commodities.physical'))}:</span> <span class="physical-premium-value">CNY ${escapeHtml(physicalPrice)}/${unit}</span></div>
        <div class="physical-premium-leg"><span class="physical-premium-label">${escapeHtml(t('components.commodities.paper'))}:</span> <span class="physical-premium-value">$${escapeHtml(paperPrice)}/oz</span></div>
        <div class="physical-premium-leg"><span class="physical-premium-label">${escapeHtml(t('components.commodities.premium'))}:</span> <span class="physical-premium-value ${getChangeClass(premium.premiumPct)}">${escapeHtml(premiumUsd)}/oz (${escapeHtml(premiumPct)})</span></div>
        ${divergenceStatus}
        <div style="margin-top:4px;font-size:calc(var(--fs-2xs) * var(--wm-panel-effective-scale, 1));color:var(--text-dim)" title="${escapeHtml(premium.physical.source)}">${escapeHtml(premium.physical.source)}<br>${escapeHtml(t('components.commodities.asOf', { date: premium.physical.asOf }))}</div>
      </div>`;
    });
    const composite = this._renderPhysicalDivergenceComposite();
    return `${composite}<div class="commodities-grid physical-premium-grid">${rows.join('')}</div>`;
  }

  private _renderPhysicalDivergenceReading(reading: PhysicalDivergenceReading): string {
    if (reading.state !== 'PHYSICAL_DIVERGENCE_STATE_OK') {
      return this._renderPhysicalDivergenceState(reading.state, reading.historyPoints, reading.reason);
    }
    const label = physicalRegimeLabel(reading.regime);
    const color = physicalRegimeColor(reading.regime);
    const arrow5d = physicalTrendArrow(reading.trend5d);
    const arrow20d = physicalTrendArrow(reading.trend20d);
    return `<div class="physical-divergence-state" style="display:flex;align-items:center;gap:6px;margin-top:4px;font-size:calc(var(--fs-xs) * var(--wm-panel-effective-scale, 1))">
      <span style="border:1px solid ${color};color:${semanticText(color)};border-radius:var(--radius-sm);padding:1px 6px">${escapeHtml(label)}</span>
      <span title="${escapeHtml(t('components.commodities.divergence.fiveDayTrend'))}">${escapeHtml(arrow5d)} 5d</span>
      <span title="${escapeHtml(t('components.commodities.divergence.twentyDayTrend'))}">${escapeHtml(arrow20d)} 20d</span>
    </div>`;
  }

  private _renderPhysicalDivergenceState(
    state: PhysicalDivergenceState,
    historyPoints: number,
    reason = '',
  ): string {
    return `<div class="physical-divergence-state" style="margin-top:4px;font-size:calc(var(--fs-xs) * var(--wm-panel-effective-scale, 1));color:var(--text-dim)">${escapeHtml(physicalDivergenceStateCopy(state, historyPoints, reason))}</div>`;
  }

  private _renderPhysicalDivergenceComposite(): string {
    if (this._physicalDivergenceUnavailable) {
      return `<div class="physical-divergence-transport-error" style="margin-bottom:8px;font-size:calc(var(--fs-xs) * var(--wm-panel-effective-scale, 1));color:var(--text-dim)">${escapeHtml(t('common.failedMarketData'))}</div>`;
    }
    const composite = this._physicalDivergence?.composite;
    if (!composite) return '';
    let label: string;
    const cohortsMatch = this._physicalPremiums.every((premium) => {
      const reading = this._physicalDivergence?.readings.find((candidate) => candidate.metal === premium.metal);
      return reading ? this._physicalDivergenceCohortMatches(reading, premium) : false;
    });
    if (!cohortsMatch) {
      label = physicalDivergenceStateCopy('PHYSICAL_DIVERGENCE_STATE_MISSING_INPUT', 0);
    } else if (composite.state === 'PHYSICAL_DIVERGENCE_STATE_OK') {
      if (composite.index == null) throw new Error('Ok physical divergence composite has no index');
      label = t('components.commodities.divergence.compositeValue', { value: composite.index.toFixed(1) });
    } else {
      const nonOkMember = this._physicalDivergence?.readings.find((reading) => reading.state === composite.state)
        ?? this._physicalDivergence?.readings.find((reading) => reading.state !== 'PHYSICAL_DIVERGENCE_STATE_OK');
      label = physicalDivergenceStateCopy(
        composite.state,
        nonOkMember?.historyPoints ?? 0,
        nonOkMember?.reason ?? composite.reason,
      );
    }
    return `<div class="physical-divergence-composite" style="margin-bottom:8px;font-size:calc(var(--fs-xs) * var(--wm-panel-effective-scale, 1));color:var(--text-dim)">${escapeHtml(label)}</div>`;
  }

  private _physicalDivergenceCohortMatches(
    reading: PhysicalDivergenceReading,
    premium: PhysicalPremium,
  ): boolean {
    return reading.physicalAsOf === premium.physical?.asOf
      && reading.paperAsOf === Date.parse(premium.paper?.asOf ?? '')
      && reading.provenance?.fxAsOf === Date.parse(this._physicalPremiumFxAsOf);
  }

  private _renderXau(): string {
    const gcf = this._commodityData.find(d => d.symbol === 'GC=F' && d.price !== null);
    if (!gcf?.price) return `<div style="padding:8px;color:var(--text-dim);font-size:calc(var(--fs-body) * var(--wm-panel-effective-scale, 1))">Gold price unavailable</div>`;

    const goldUsd = gcf.price;
    const fxMap = new Map(this._commodityData.filter(d => d.symbol?.endsWith('=X')).map(d => [d.symbol!, d]));

    const rows = XAU_CURRENCY_CONFIG.map(cfg => {
      const fx = fxMap.get(cfg.symbol);
      if (!fx?.price || !Number.isFinite(fx.price)) return null;
      const xauPrice = cfg.multiply ? goldUsd * fx.price : goldUsd / fx.price;
      if (!Number.isFinite(xauPrice) || xauPrice <= 0) return null;
      const formatted = Math.round(xauPrice).toLocaleString();
      return `<div class="commodity-item">
        <div class="commodity-name">${escapeHtml(cfg.flag)} XAU/${escapeHtml(cfg.label)}</div>
        <div class="commodity-price" style="font-size:calc(var(--fs-sm) * var(--wm-panel-effective-scale, 1))">${escapeHtml(formatted)}</div>
      </div>`;
    }).filter(Boolean);

    if (rows.length === 0) {
      const placeholders = XAU_CURRENCY_CONFIG.map(cfg =>
        `<div class="commodity-item">
          <div class="commodity-name">${escapeHtml(cfg.flag)} XAU/${escapeHtml(cfg.label)}</div>
          <div class="commodity-price" style="font-size:calc(var(--fs-sm) * var(--wm-panel-effective-scale, 1))">--</div>
        </div>`
      ).join('');
      return `<div class="commodities-grid">${placeholders}</div><div style="margin-top:6px;font-size:calc(var(--fs-2xs) * var(--wm-panel-effective-scale, 1));color:var(--text-dim)">FX rates unavailable</div>`;
    }
    return `<div class="commodities-grid">${rows.join('')}</div><div style="margin-top:6px;font-size:calc(var(--fs-2xs) * var(--wm-panel-effective-scale, 1));color:var(--text-dim)">Computed from GC=F + Yahoo FX</div>`;
  }

  private _render(): void {
    const hasPhysical = this._physicalPremiums.length > 0;
    const hasFx = this._fxRates.length > 0;
    const hasXau = SITE_VARIANT === 'commodity' && this._commodityData.some(d => d.symbol === 'GC=F' && d.price !== null);
    if (this._tab === 'xau' && !hasXau) this._tab = 'commodities';
    if (this._tab === 'physical' && !hasPhysical) this._tab = 'commodities';
    const tabBar = this._buildTabBar(hasPhysical, hasFx, hasXau);

    if (this._tab === 'physical' && hasPhysical) {
      this.setSafeContent(unsafeRawHtml(tabBar + this._renderPhysicalPremiums(), 'legacy Panel.setContent() migration'), this.revealActiveTab);
      return;
    }

    if (this._tab === 'fx' && hasFx) {
      const items = this._fxRates.map(r => {
        const change = r.change1d ?? null;
        // Zero is signless and neutral, matching the FX panel (#6199). The
        // seeder writes 0 both for "unchanged" and for "no prior observation"
        // (scripts/seed-ecb-fx-rates.mjs), so a green "+0.0000" claims a gain
        // that may not even be a measurement. These two surfaces render the
        // same seeded field and must not disagree about it.
        const changeStr = change !== null ? `${change > 0 ? '+' : ''}${change.toFixed(4)}` : '';
        const changeClass = change === null || change === 0 ? '' : change > 0 ? 'change-positive' : 'change-negative';
        return `<div class="commodity-item">
          <div class="commodity-name">EUR/${escapeHtml(r.currency)}</div>
          <div class="commodity-price">${escapeHtml(r.rate.toFixed(4))}</div>
          ${changeStr ? `<div class="commodity-change ${escapeHtml(changeClass)}">${escapeHtml(changeStr)}</div>` : ''}
        </div>`;
      }).join('');
      this.setSafeContent(unsafeRawHtml(tabBar + `<div class="commodities-grid">${items}</div><div style="margin-top:6px;font-size:calc(var(--fs-2xs) * var(--wm-panel-effective-scale, 1));color:var(--text-dim)">Source: ECB</div>`, 'legacy Panel.setContent() migration'), this.revealActiveTab);
      return;
    }

    if (this._tab === 'xau' && hasXau) {
      this.setSafeContent(unsafeRawHtml(tabBar + this._renderXau(), 'legacy Panel.setContent() migration'), this.revealActiveTab);
      return;
    }

    // Metals/Commodities tab — exclude FX and spot gold symbols from the display grid.
    // Require a finite numeric price: the feed sometimes omits `price` (undefined),
    // and `d.price !== null` lets undefined through to the price formatter
    // (WORLDMONITOR-SH). A finite-price guard also keeps the adjacent `c.change!`
    // row meaningful (a record with no price carries no usable change either).
    const validData = this._commodityData.filter(
      (d) => typeof d.price === 'number' && Number.isFinite(d.price) && !d.symbol?.endsWith('=X'),
    );
    if (validData.length === 0) {
      if (!hasFx && !hasPhysical) {
        this.showRetrying(t('common.failedCommodities'));
        return;
      }
      this.setSafeContent(unsafeRawHtml(tabBar + `<div style="padding:8px;color:var(--text-dim);font-size:calc(var(--fs-body) * var(--wm-panel-effective-scale, 1))">${t('common.failedCommodities')}</div>`, 'legacy Panel.setContent() migration'), this.revealActiveTab);
      return;
    }

    const grid = '<div class="commodities-grid">' +
      validData.map(c => {
        const chart = miniSparkline(c.sparkline, c.change, 60, 18);
        return `
        <div class="commodity-item">
          <div class="commodity-name">${escapeHtml(c.display)}</div>
          ${chart ? chart + sparklineSpanHtml(c) : '<div class="commodity-spark-empty" aria-hidden="true"></div>'}
          <div class="commodity-price">${escapeHtml(formatCommodityPrice(c.price, c.symbol ? COMMODITY_QUOTE_CURRENCY.get(c.symbol) : undefined))}</div>
          <div class="commodity-change ${getChangeClass(c.change!)}">${formatChange(c.change!)}</div>
        </div>
      `;
      }).join('') + '</div>';

    this.setSafeContent(unsafeRawHtml(tabBar + grid, 'legacy Panel.setContent() migration'), this.revealActiveTab);
  }
}

export class CryptoPanel extends Panel {
  constructor() {
    super({ id: 'crypto', title: t('panels.crypto'), infoTooltip: t('components.crypto.infoTooltip') });
  }

  public renderCrypto(data: CryptoData[]): void {
    if (data.length === 0) {
      this.showRetrying(t('common.failedCryptoData'));
      return;
    }

    const html = data
      .map(
        (coin) => `
      <div class="market-item">
        <div class="market-info">
          <span class="market-name">${escapeHtml(coin.name)}</span>
          <span class="market-symbol">${escapeHtml(coin.symbol)}</span>
        </div>
        <div class="market-data">
          ${miniSparkline(coin.sparkline, coin.change)}
          <span class="market-price">${escapeHtml(Number.isFinite(coin.price) && Math.abs(coin.price) >= 1 ? `$${coin.price.toLocaleString()}` : formatPrice(coin.price))}</span>
          <span class="market-change ${getChangeClass(coin.change)}">${formatChange(coin.change)}</span>
        </div>
      </div>
    `
      )
      .join('');

    this.setSafeContent(unsafeRawHtml(html, 'legacy Panel.setContent() migration'));
  }
}

export class CryptoHeatmapPanel extends Panel {
  constructor() {
    super({ id: 'crypto-heatmap', title: 'Crypto Sectors' });
  }

  public renderSectors(data: Array<{ id: string; name: string; change: number }>): void {
    if (data.length === 0) {
      this.showRetrying(t('common.failedSectorData'));
      return;
    }

    const html =
      `<div class="heatmap-period">${escapeHtml(t('components.stablecoins.chg24h'))}</div>` +
      '<div class="heatmap">' +
      data
        .map((sector) => {
          const change = sector.change ?? 0;
          return `
        <div class="heatmap-cell ${getHeatmapClass(change)}">
          <div class="sector-name">${escapeHtml(sector.name)}</div>
          <div class="sector-change ${getChangeClass(change)}">${formatChange(change)}</div>
        </div>
      `;
        })
        .join('') +
      '</div>';

    this.setSafeContent(unsafeRawHtml(html, 'legacy Panel.setContent() migration'));
  }
}

export class TokenListPanel extends Panel {
  public renderTokens(data: TokenData[]): void {
    if (data.length === 0) {
      this.showRetrying(t('common.failedCryptoData'));
      return;
    }

    const rows = data
      .map(
        (tok) => `
      <div class="market-item">
        <div class="market-info">
          <span class="market-name">${escapeHtml(tok.name)}</span>
          <span class="market-symbol">${escapeHtml(tok.symbol)}</span>
        </div>
        <div class="market-data">
          <span class="market-price">${escapeHtml(Number.isFinite(tok.price) && Math.abs(tok.price) >= 1 ? `$${tok.price.toLocaleString(undefined, { maximumFractionDigits: tok.price < 1 ? 6 : 2 })}` : formatPrice(tok.price))}</span>
          <span class="market-change ${getChangeClass(tok.change24h)}">${formatChange(tok.change24h)}</span>
          <span class="market-change market-change--7d ${getChangeClass(tok.change7d)}">${formatChange(tok.change7d)}W</span>
        </div>
      </div>
    `
      )
      .join('');

    this.setSafeContent(unsafeRawHtml(rows, 'legacy Panel.setContent() migration'));
  }
}

export class DefiTokensPanel extends TokenListPanel {
  constructor() {
    super({ id: 'defi-tokens', title: 'DeFi Tokens', infoTooltip: t('components.defiTokens.infoTooltip') });
  }
}

export class AiTokensPanel extends TokenListPanel {
  constructor() {
    super({ id: 'ai-tokens', title: 'AI Tokens', infoTooltip: t('components.aiTokens.infoTooltip') });
  }
}

export class OtherTokensPanel extends TokenListPanel {
  constructor() {
    super({ id: 'other-tokens', title: 'Alt Tokens', infoTooltip: t('components.altTokens.infoTooltip') });
  }
}
