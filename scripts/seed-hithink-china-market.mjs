#!/usr/bin/env node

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
} from './_hithink-china-market-normalizer.mjs';

loadEnvFile(import.meta.url);

const ENABLED = String(process.env.HITHINK_FINANCE_ENABLED ?? '').trim().toLowerCase() === 'true';
const CANONICAL_KEY = 'market:china-a-share:hithink:v1';
const CACHE_TTL_SECONDS = 3 * 60 * 60;
const API_TIMEOUT_MS = 12_000;

if (!ENABLED || !isHithinkFinanceConfigured()) {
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

async function requestEndpoint(endpoint) {
  const response = await withRetry(
    () => fetchHithinkApi(endpoint.path, endpoint.params, { timeoutMs: API_TIMEOUT_MS }),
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
  const settled = await allSettledWithConcurrency(
    ENDPOINTS,
    4,
    (endpoint) => requestEndpoint(endpoint),
  );
  const endpointResults = {};

  settled.forEach((result, index) => {
    const endpoint = ENDPOINTS[index];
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
  if (coveredEndpoints < 4) {
    throw new Error(
      `Hithink API returned insufficient usable endpoint coverage: ${coveredEndpoints}/${snapshot.coverage.totalEndpointCount}`,
    );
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

await runSeed('market', 'china-a-share-hithink', CANONICAL_KEY, fetchHithinkChinaMarket, {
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
