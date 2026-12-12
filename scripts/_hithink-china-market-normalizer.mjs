const INDEX_883957_PATTERN = /^883957\.[A-Z]{2,3}$/;

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function safeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function timestampIso(value) {
  const timestamp = safeNumber(value);
  if (!Number.isSafeInteger(timestamp) || timestamp < 1e12 || timestamp > 8.64e15) return '';
  return new Date(timestamp).toISOString();
}

function shanghaiDateFromTimestamp(value) {
  const iso = timestampIso(value);
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

/**
 * Convert an API trade_date (YYYY-MM-DD) to its Asia/Shanghai midnight
 * millisecond timestamp, as required by the A-share pool endpoints.
 * Invalid calendar dates return null rather than being normalized forward.
 */
export function shanghaiTradeDateToEpochMs(value) {
  const date = safeString(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const timestamp = Date.parse(`${date}T00:00:00+08:00`);
  if (!Number.isFinite(timestamp) || shanghaiDateFromTimestamp(timestamp) !== date) return null;
  return timestamp;
}

function endpointState(id, result) {
  if (!result?.ok) {
    return {
      id,
      state: 'unavailable',
      requestId: safeString(result?.requestId),
      sourceTimestamp: '',
      recordCount: 0,
      totalCount: null,
      truncated: false,
      errorCode: result?.errorCode ?? null,
      errorMessage: safeString(result?.errorMessage),
    };
  }

  const data = result.data && typeof result.data === 'object' && !Array.isArray(result.data)
    ? result.data
    : null;
  const invalidMessage = !data
    ? 'Successful endpoint response has no object data payload'
    : id === 'limitUpStatistics'
      ? (shanghaiTradeDateToEpochMs(data.trade_date) === null
        ? 'Statistics response has no valid trade_date'
        : '')
      : (!Array.isArray(data.item) ? 'Endpoint response has no item array' : '');
  if (invalidMessage) {
    return {
      id,
      state: 'unavailable',
      requestId: safeString(result?.requestId),
      sourceTimestamp: '',
      recordCount: 0,
      totalCount: null,
      truncated: false,
      errorCode: null,
      errorMessage: invalidMessage,
    };
  }
  const item = safeArray(data.item);
  const pagination = data.pagination && typeof data.pagination === 'object'
    ? data.pagination
    : null;
  const totalCount = safeNumber(pagination?.total);
  const totalPages = safeNumber(pagination?.pages);
  const page = safeNumber(pagination?.page) ?? 1;
  const truncated = totalPages !== null
    ? totalPages > page
    : pagination?.has_next === true;

  return {
    id,
    state: truncated ? 'partial' : 'available',
    requestId: safeString(result?.requestId),
    sourceTimestamp: timestampIso(data.timestamp),
    recordCount: item.length,
    totalCount,
    truncated,
    errorCode: null,
    errorMessage: '',
  };
}

function groupLimitUpReasons(items) {
  const counts = new Map();
  for (const item of items) {
    const tags = safeString(item?.limit_up_reason).split(/[+＋]/).map(safeString).filter(Boolean);
    for (const tag of new Set(tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, 'zh-CN'))
    .slice(0, 8);
}

function normalizeLimitUpStocks(items) {
  return items.slice(0, 12).map((item) => ({
    thscode: safeString(item?.thscode),
    ticker: safeString(item?.ticker),
    name: safeString(item?.name),
    continueDayCount: safeNumber(item?.continue_day_cnt),
    continueDayText: safeString(item?.continue_day_text),
    limitUpReason: safeString(item?.limit_up_reason),
    sealMoney: safeNumber(item?.seal_money),
    limitUpTime: safeString(item?.limit_up_time),
  })).filter((item) => item.thscode || item.name);
}

function normalizeHotStocks(items) {
  return items.slice(0, 10).map((item) => ({
    thscode: safeString(item?.thscode),
    ticker: safeString(item?.ticker),
    name: safeString(item?.name),
    rank: safeNumber(item?.rank),
    heat: safeString(item?.heat),
    rankChange: safeNumber(item?.rank_change),
    rankTrend: safeString(item?.rank_trend),
  })).filter((item) => item.thscode || item.name);
}

function normalizeAbnormalStocks(items) {
  return items.slice(0, 10).map((item) => ({
    thscode: safeString(item?.thscode),
    name: safeString(item?.name),
    monitorType: safeNumber(item?.monitor_type),
    monitorLabel: safeString(item?.monitor_label),
    startDate: timestampIso(item?.start_date_ms),
    endDate: timestampIso(item?.end_date_ms),
  })).filter((item) => item.thscode || item.name);
}

function normalizeLadderLevels(data, tradeDate) {
  const items = safeArray(data?.item);
  const date = safeString(tradeDate).replaceAll('-', '');
  const latest = date && items.find((row) => row?.date === tradeDate || row?.date === date);
  // The ladder endpoint returns dated rows. A failed/empty response is
  // unavailable, not six zero-count board levels.
  if (!latest || !latest.boards || typeof latest.boards !== 'object') {
    return { date: '', levels: [] };
  }
  const boards = latest.boards;
  const levels = [
    ['2板', 'two_board'],
    ['3板', 'three_board'],
    ['4板', 'four_board'],
    ['5板', 'five_board'],
    ['6板', 'six_board'],
    ['7板及以上', 'seven_over'],
  ];
  if (levels.some(([, key]) => !Array.isArray(boards[key]))) return { date: '', levels: [] };
  return {
    date: safeString(latest?.date),
    levels: levels.map(([label, key]) => ({
      label,
      count: safeArray(boards[key]).length,
    })),
  };
}

export function resolveHithink883957IndexCode(catalogResult) {
  if (!catalogResult?.ok) {
    return { status: 'catalog-unavailable', thscode: '', name: '' };
  }
  if (!Array.isArray(catalogResult.data?.item)) {
    return { status: 'catalog-unavailable', thscode: '', name: '' };
  }
  const matches = catalogResult.data.item.filter((item) => {
    const thscode = safeString(item?.thscode).toUpperCase();
    return INDEX_883957_PATTERN.test(thscode);
  });
  if (matches.length === 0) return { status: 'not-found', thscode: '', name: '' };
  if (matches.length > 1) return { status: 'ambiguous', thscode: '', name: '' };
  return {
    status: 'resolved',
    thscode: safeString(matches[0]?.thscode).toUpperCase(),
    name: safeString(matches[0]?.name),
  };
}

/**
 * Convert the official Hithink endpoint payloads into a stable World Monitor
 * contract. Missing endpoints remain unavailable; no zeros are fabricated.
 */
export function buildHithinkChinaMarketSnapshot({ fetchedAt, endpointResults }) {
  const fetchedAtMs = Date.parse(fetchedAt);
  if (!Number.isFinite(fetchedAtMs) || fetchedAtMs <= 0) {
    throw new RangeError('fetchedAt must be a valid ISO timestamp');
  }
  if (!endpointResults || typeof endpointResults !== 'object') {
    throw new TypeError('endpointResults must be an object');
  }

  const endpointIds = [
    'limitUpPool',
    'limitDownPool',
    'limitBreakPool',
    'limitUpLadder',
    'limitUpStatistics',
    'hotStockList',
    'abnormalMonitorList',
    'specialIndexCatalog',
    'industryIndexCatalog',
    'conceptIndexCatalog',
  ];
  const endpoints = endpointIds.map((id) => endpointState(id, endpointResults[id]));
  const availableEndpointCount = endpoints.filter((entry) => entry.state === 'available').length;
  const partialEndpointCount = endpoints.filter((entry) => entry.state === 'partial').length;
  const totalEndpointCount = endpointIds.length;

  const limitUpData = endpointResults.limitUpPool?.ok ? endpointResults.limitUpPool.data : null;
  const limitDownData = endpointResults.limitDownPool?.ok ? endpointResults.limitDownPool.data : null;
  const limitBreakData = endpointResults.limitBreakPool?.ok ? endpointResults.limitBreakPool.data : null;
  const ladderData = endpointResults.limitUpLadder?.ok ? endpointResults.limitUpLadder.data : null;
  const statistics = endpointResults.limitUpStatistics?.ok
    && shanghaiTradeDateToEpochMs(endpointResults.limitUpStatistics.data?.trade_date) !== null
    ? endpointResults.limitUpStatistics.data
    : null;
  const hotListData = endpointResults.hotStockList?.ok ? endpointResults.hotStockList.data : null;
  const abnormalData = endpointResults.abnormalMonitorList?.ok ? endpointResults.abnormalMonitorList.data : null;

  const limitUpItems = safeArray(limitUpData?.item);
  const hotStocks = normalizeHotStocks(safeArray(hotListData?.item));
  const abnormalStocks = normalizeAbnormalStocks(safeArray(abnormalData?.item));
  const ladder = normalizeLadderLevels(ladderData, statistics?.trade_date);
  const timestamps = endpoints
    .filter(({ id }) => ['limitUpPool', 'limitDownPool', 'limitBreakPool', 'limitUpStatistics'].includes(id))
    .map((entry) => Date.parse(entry.sourceTimestamp))
    .filter((value) => Number.isFinite(value) && value > 0);
  const sourceTimestamp = timestamps.length > 0
    ? new Date(Math.min(...timestamps)).toISOString()
    : '';

  // Only the statistics endpoint's trade_date identifies the session.
  // A catalog or hot-list timestamp is not evidence of the market's trade date.
  const marketDate = /^\d{4}-\d{2}-\d{2}$/.test(safeString(statistics?.trade_date))
    ? safeString(statistics.trade_date)
    : '';

  const catalog = resolveHithink883957IndexCode(endpointResults.specialIndexCatalog);
  const indexQuoteResult = endpointResults.index883957Snapshot;
  const indexQuote = catalog.status === 'resolved' && indexQuoteResult?.ok
    ? safeArray(indexQuoteResult.data?.item).find((item) => safeString(item?.thscode).toUpperCase() === catalog.thscode
      && safeNumber(item?.last_price) > 0)
    : null;
  const index883957Status = catalog.status === 'resolved'
    ? indexQuote
      ? 'available'
      : 'snapshot-unavailable'
    : catalog.status;

  const pageBoards = safeArray(statistics?.page_boards).map((item) => ({
    boardLevel: safeString(item?.board_level),
    stockCount: safeNumber(item?.stock_count),
    promotionRate: safeNumber(item?.promotion_rate),
  }));
  const exactBoards = safeArray(statistics?.exact_boards).map((item) => ({
    boardNum: safeNumber(item?.board_num),
    stockCount: safeNumber(item?.stock_count),
  }));

  return {
    schemaVersion: 1,
    sourceName: 'Hithink Finance API',
    fetchedAt: new Date(fetchedAtMs).toISOString(),
    marketDate,
    sourceTimestamp,
    coverage: {
      availableEndpointCount,
      partialEndpointCount,
      totalEndpointCount,
      available: availableEndpointCount + partialEndpointCount > 0,
      partial: availableEndpointCount + partialEndpointCount < totalEndpointCount
        || partialEndpointCount > 0 || !ladder.levels.length || !indexQuote,
    },
    endpoints,
    summary: {
      limitUpPoolTotal: safeNumber(limitUpData?.pagination?.total),
      limitDownPoolTotal: safeNumber(limitDownData?.pagination?.total),
      limitBreakPoolTotal: safeNumber(limitBreakData?.pagination?.total),
      sealedStockCount: safeNumber(statistics?.limit_up_stock_count),
      openStockCount: safeNumber(statistics?.open_stock_count),
      touchedLimitUpStockCount: safeNumber(statistics?.touched_limit_up_stock_count),
      sealRate: safeNumber(statistics?.seal_rate),
      limitUpSampleCount: limitUpItems.length,
      limitUpReasons: groupLimitUpReasons(limitUpItems),
      limitUpStocks: normalizeLimitUpStocks(limitUpItems),
      hotStocks,
      abnormalStocks,
      ladderDate: ladder.date,
      ladderLevels: ladder.levels,
      pageBoards,
      exactBoards,
      industryIndexCount: safeArray(endpointResults.industryIndexCatalog?.data?.item).length,
      conceptIndexCount: safeArray(endpointResults.conceptIndexCatalog?.data?.item).length,
    },
    index883957: {
      available: Boolean(indexQuote),
      status: index883957Status,
      thscode: catalog.thscode,
      name: catalog.name,
      lastPrice: safeNumber(indexQuote?.last_price),
      changePct: safeNumber(indexQuote?.price_change_ratio_pct),
      sourceTimestamp: timestampIso(indexQuoteResult?.data?.timestamp),
    },
    capitalFlow: {
      available: false,
      note: 'The published external Hithink API does not expose its main-force capital-flow endpoints. No capital-flow value is inferred.',
    },
  };
}
