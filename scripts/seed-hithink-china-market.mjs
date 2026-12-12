#!/usr/bin/env node
import { fetchIndustryFlows } from './_tushare-industry-flows.mjs';

import {
  allSettledWithConcurrency,
  loadEnvFile,
  runSeed,
  withRetry,
} from './_seed-utils.mjs';
import {
  fetchHithinkApi,
  isHithinkFinanceConfigured,
} from './_hithink-finance-api.mjs';
import {
  buildHithinkChinaMarketSnapshot,
  resolveHithink883957IndexCode,
  shanghaiTradeDateToEpochMs,
} from './_hithink-china-market-normalizer.mjs';

loadEnvFile(import.meta.url);

const ENABLED = String(process.env.HITHINK_FINANCE_ENABLED ?? '').trim().toLowerCase() === 'true';
const CANONICAL_KEY = 'market:china-a-share:hithink:v1';
const CACHE_TTL_SECONDS = 6 * 60 * 60;
const API_TIMEOUT_MS = 12_000;

if (!ENABLED || !isHithinkFinanceConfigured()) {
  if (process.argv.includes('--probe')) throw new Error('Hithink probe needs HITHINK_FINANCE_ENABLED=true and HITHINK_FINANCE_API_KEY');
  console.log('SKIP: set HITHINK_FINANCE_ENABLED=true and HITHINK_FINANCE_API_KEY to enable Hithink data collection.');
  process.exit(0);
}

const ENDPOINTS = [
  {
    id: 'limitUpPool',
    path: '/api/a-share/special-data/limit-up-pool',
    params: { page: 1, size: 200, sort_field: 'continue_day_cnt', sort_dir: 'desc' },
  },
  {
    id: 'limitDownPool',
    path: '/api/a-share/special-data/limit-down-pool',
    params: { page: 1, size: 200, sort_field: 'last_limit_time', sort_dir: 'desc' },
  },
  {
    id: 'limitBreakPool',
    path: '/api/a-share/special-data/limit-break-pool',
    params: { page: 1, size: 200, sort_field: 'open_times', sort_dir: 'desc' },
  },
  {
    id: 'limitUpLadder',
    path: '/api/a-share/special-data/limit-up-ladder',
    params: {},
  },
  {
    id: 'limitUpStatistics',
    path: '/api/a-share/special-data/limit-up-statistics',
    params: {},
  },
  {
    id: 'hotStockList',
    path: '/api/a-share/special-data/hot-stock-list',
    params: { period: 'day', limit: 30 },
  },
  {
    id: 'abnormalMonitorList',
    path: '/api/a-share/special-data/abnormal-monitor-list',
    params: { state: 'current', page: 1, size: 30 },
  },
  {
    id: 'specialIndexCatalog',
    path: '/api/a-share-index/catalog/ths-index-list',
    params: { tag: 'tszs' },
  },
  {
    id: 'industryIndexCatalog',
    path: '/api/a-share-index/catalog/ths-index-list',
    params: { tag: 'industry' },
  },
  {
    id: 'conceptIndexCatalog',
    path: '/api/a-share-index/catalog/ths-index-list',
    params: { tag: 'cn_concept' },
  },
];

async function requestEndpoint(endpoint, extraParams = {}) {
  const response = await withRetry(
    () => fetchHithinkApi(
      endpoint.path,
      { ...endpoint.params, ...extraParams },
      { timeoutMs: API_TIMEOUT_MS },
    ),
    2,
    600,
  );
  return {
    ok: true,
    data: response.data,
    requestId: response.requestId,
  };
}

function failedEndpoint(error) {
  return {
    ok: false,
    errorCode: error?.businessCode ?? error?.httpStatus ?? null,
    requestId: typeof error?.requestId === 'string' ? error.requestId : '',
    errorMessage: error instanceof Error ? error.message : 'Unknown Hithink API error',
  };
}

async function fetchHithinkChinaMarket() {
  const endpointResults = {};
  const statisticsEndpoint = ENDPOINTS.find((endpoint) => endpoint.id === 'limitUpStatistics');

  // The pool endpoints default to the server's current natural date, while
  // limit-up statistics defaults to the latest trading date. Fetch statistics
  // first and pin all three pools to its explicit trade_date so weekends,
  // holidays and delayed runs cannot mix different sessions.
  try {
    endpointResults.limitUpStatistics = await requestEndpoint(statisticsEndpoint);
  } catch (error) {
    endpointResults.limitUpStatistics = failedEndpoint(error);
  }

  const poolDateMs = endpointResults.limitUpStatistics.ok
    ? shanghaiTradeDateToEpochMs(endpointResults.limitUpStatistics.data?.trade_date)
    : null;
  const poolEndpointIds = new Set(['limitUpPool', 'limitDownPool', 'limitBreakPool']);
  const remainingEndpoints = ENDPOINTS.filter((endpoint) => endpoint.id !== 'limitUpStatistics');
  const settled = await allSettledWithConcurrency(
    remainingEndpoints,
    4,
    (endpoint) => {
      if (poolEndpointIds.has(endpoint.id) && poolDateMs === null) {
        return Promise.resolve({
          ok: false,
          errorCode: null,
          requestId: '',
          errorMessage: 'Skipped: limit-up statistics did not provide a valid trade_date; refusing to query a pool against an unverified session.',
        });
      }
      return requestEndpoint(
        endpoint,
        poolEndpointIds.has(endpoint.id) ? { date_ms: poolDateMs } : {},
      );
    },
  );

  settled.forEach((result, index) => {
    const endpoint = remainingEndpoints[index];
    endpointResults[endpoint.id] = result.status === 'fulfilled'
      ? result.value
      : failedEndpoint(result.reason);
  });

  // Never guess an index suffix. Resolve the exact 883957 thscode from the
  // official special-index catalogue before requesting its quote.
  const indexMapping = resolveHithink883957IndexCode(endpointResults.specialIndexCatalog);
  if (indexMapping.status === 'resolved') {
    try {
      const response = await withRetry(
        () => fetchHithinkApi(
          '/api/a-share-index/prices/snapshot',
          { thscodes: indexMapping.thscode },
          { timeoutMs: API_TIMEOUT_MS },
        ),
        2,
        600,
      );
      endpointResults.index883957Snapshot = {
        ok: true,
        data: response.data,
        requestId: response.requestId,
      };
    } catch (error) {
      endpointResults.index883957Snapshot = failedEndpoint(error);
    }
  } else {
    endpointResults.index883957Snapshot = {
      ok: false,
      errorCode: null,
      errorMessage: `883957 index mapping not resolved: ${indexMapping.status}`,
    };
  }

  const snapshot = buildHithinkChinaMarketSnapshot({
    fetchedAt: new Date().toISOString(),
    endpointResults,
  });

  const coveredEndpoints = snapshot.coverage.availableEndpointCount
    + snapshot.coverage.partialEndpointCount;
  if (process.argv.includes('--probe')) {
    console.table(snapshot.endpoints.map(({ id, state, sourceTimestamp, totalCount, recordCount, errorCode }) =>
      ({ id, state, sourceTimestamp, totalCount, recordCount, errorCode })));
    console.log(snapshot.marketDate, snapshot.index883957, snapshot.summary.ladderDate, snapshot.summary.exactBoards);
    if (!snapshot.index883957.available || !snapshot.summary.ladderLevels.length
      || !Number.isInteger(snapshot.summary.limitUpPoolTotal) || !Number.isInteger(snapshot.summary.limitDownPoolTotal)
      || snapshot.endpoints.some((e) => ['limitUpPool', 'limitDownPool', 'limitUpLadder'].includes(e.id)
        && (!e.sourceTimestamp || e.state === 'unavailable'))) process.exitCode = 1;
    return snapshot;
  }
  if (coveredEndpoints < 4 || !snapshot.marketDate
    || (snapshot.summary.limitUpPoolTotal === null && snapshot.summary.limitDownPoolTotal === null)) {
    throw new Error(
      `Hithink API returned insufficient usable endpoint coverage: ${coveredEndpoints}/${snapshot.coverage.totalEndpointCount}`,
    );
  }

  if (process.env.TUSHARE_TOKEN?.trim()) {
    try {
      const rows = await fetchIndustryFlows(snapshot.marketDate, process.env.TUSHARE_TOKEN.trim());
      snapshot.capitalFlow = { available: true, note: 'Tushare moneyflow_ind_ths · 同花顺行业盘后净额（亿元）', rows };
    } catch {
      snapshot.capitalFlow.note = 'Tushare 当日行业资金暂不可用，请检查接口权限或盘后数据更新。';
    }
  } else {
    snapshot.capitalFlow.note = '未配置 TUSHARE_TOKEN，行业资金数据暂不可用；Hithink 外部 API 未开放主力资金接口。';
  }

  console.log(
    `  [Hithink] ${snapshot.marketDate || 'market date unavailable'} · `
    + `${coveredEndpoints}/${snapshot.coverage.totalEndpointCount} endpoints · `
    + `limit-up pool ${snapshot.summary.limitUpPoolTotal ?? 'n/a'} · `
    + `hot stocks ${snapshot.summary.hotStocks.length} · `
    + `883957 ${snapshot.index883957.status}`,
  );

  return snapshot;
}

if (process.argv.includes('--probe')) await fetchHithinkChinaMarket();
else await runSeed('market', 'china-a-share-hithink', CANONICAL_KEY, fetchHithinkChinaMarket, {
  ttlSeconds: CACHE_TTL_SECONDS,
  maxStaleMin: 360,
  fetchPhaseTimeoutMs: 90_000,
  validateFn: (data) => Boolean(
    data?.coverage?.available
    && data.coverage.availableEndpointCount + data.coverage.partialEndpointCount >= 4,
  ),
  declareRecords: (data) => Math.max(
    1,
    data?.summary?.limitUpStocks?.length ?? 0,
    data?.summary?.hotStocks?.length ?? 0,
    data?.summary?.abnormalStocks?.length ?? 0,
  ),
  sourceVersion: 'hithink-finance-api',
  schemaVersion: 1,
});
