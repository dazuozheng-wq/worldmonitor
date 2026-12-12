import {
  CHINA_A_SHARE_INDEX_CODE,
  CHINA_A_SHARE_MARKET_SCOPE,
  type ChinaAshareDailySnapshot,
} from './china-a-share-ice-point-signal';

export const HITHINK_A_SHARE_SOURCE_ID = 'hithink-finance-api';
export const HITHINK_MAX_PAGE_SNAPSHOT_SKEW_MS = 60_000;

export interface HithinkAshareQuote {
  thscode: string;
  last_price: number | null;
  prev_price: number | null;
}

export interface HithinkAshareSnapshotPage {
  request: {
    limit: number;
    offset: number;
  };
  response: {
    code: number;
    data?: {
      timestamp: number | null;
      total: number;
      item: HithinkAshareQuote[];
    } | null;
  };
}

export interface HithinkAshareBreadthCandidate extends ChinaAshareDailySnapshot {
  sourceUniverseCount: number;
  pricedQuoteCount: number;
  missingQuoteCount: number;
  coverageComplete: boolean;
  snapshotSkewMs: number;
  sessionComplete: boolean;
}

/**
 * Aggregate every page from the official Hithink full-A-share snapshot
 * endpoint. The endpoint timestamp is page/batch-level, not a per-symbol
 * observation time. The result is deliberately marked universeVerified=false:
 * pagination completeness alone does not prove equivalence with index 883957's
 * constituent and exclusion rules.
 */
export function aggregateHithinkAshareSnapshotPages(
  pages: readonly HithinkAshareSnapshotPage[],
  fetchedAt: string,
): HithinkAshareBreadthCandidate {
  if (pages.length === 0) throw new Error('At least one full-market snapshot page is required');

  const fetchedAtMs = Date.parse(fetchedAt);
  if (!Number.isFinite(fetchedAtMs) || fetchedAtMs <= 0) {
    throw new Error('fetchedAt must be a valid ISO timestamp');
  }

  const ordered = [...pages].sort((a, b) => a.request.offset - b.request.offset);
  const first = ordered[0]!;
  const limit = first.request.limit;
  const total = first.response.data?.total;

  if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error('Page limit must be a positive integer');
  if (!Number.isSafeInteger(total) || (total as number) <= 0) {
    throw new Error('Full-market response must provide a positive total');
  }
  if (first.request.offset !== 0) throw new Error('Full-market pagination must start at offset 0');

  const expectedPages = Math.ceil((total as number) / limit);
  if (ordered.length !== expectedPages) {
    throw new Error(`Incomplete pagination: expected ${expectedPages} pages, received ${ordered.length}`);
  }

  const symbols = new Set<string>();
  const timestamps: number[] = [];
  let observedCount = 0;
  let riseCount = 0;
  let fallCount = 0;
  let unchangedCount = 0;
  let missingQuoteCount = 0;

  ordered.forEach((page, pageIndex) => {
    const expectedOffset = pageIndex * limit;
    if (page.request.limit !== limit || page.request.offset !== expectedOffset) {
      throw new Error('Pagination must use one page size and contiguous offsets without gaps or overlaps');
    }
    if (page.response.code !== 0) {
      throw new Error(`Hithink API business error on page ${pageIndex + 1}: code=${page.response.code}`);
    }

    const data = page.response.data;
    if (!data || data.total !== total || !Array.isArray(data.item)) {
      throw new Error('All pages must return the same total and an item array');
    }
    if (
      typeof data.timestamp !== 'number'
      || !Number.isFinite(data.timestamp)
      || data.timestamp <= 0
    ) {
      throw new Error('Every page must include a valid source timestamp');
    }
    timestamps.push(data.timestamp);

    const expectedItems = Math.min(limit, (total as number) - expectedOffset);
    if (data.item.length !== expectedItems) {
      throw new Error(`Incomplete page ${pageIndex + 1}: expected ${expectedItems} rows, received ${data.item.length}`);
    }

    for (const quote of data.item) {
      if (typeof quote.thscode !== 'string' || !/^\d{6}\.(SH|SZ|BJ)$/.test(quote.thscode)) {
        throw new Error('Every quote must have a unique six-digit SH/SZ/BJ thscode');
      }
      if (symbols.has(quote.thscode)) throw new Error(`Duplicate security across pages: ${quote.thscode}`);
      symbols.add(quote.thscode);
      observedCount++;

      const last = quote.last_price;
      const previous = quote.prev_price;
      if (
        typeof last !== 'number'
        || !Number.isFinite(last)
        || last <= 0
        || typeof previous !== 'number'
        || !Number.isFinite(previous)
        || previous <= 0
      ) {
        missingQuoteCount++;
        continue;
      }

      if (last > previous) riseCount++;
      else if (last < previous) fallCount++;
      else unchangedCount++;
    }
  });

  if (observedCount !== total) {
    throw new Error(`Full-market coverage mismatch: expected ${total} securities, received ${observedCount}`);
  }

  const oldestTimestamp = Math.min(...timestamps);
  const newestTimestamp = Math.max(...timestamps);
  const snapshotSkewMs = newestTimestamp - oldestTimestamp;
  if (snapshotSkewMs > HITHINK_MAX_PAGE_SNAPSHOT_SKEW_MS) {
    throw new Error(`Page timestamps differ by ${snapshotSkewMs}ms; maximum allowed is ${HITHINK_MAX_PAGE_SNAPSHOT_SKEW_MS}ms`);
  }
  if (oldestTimestamp > fetchedAtMs + 5 * 60_000) {
    throw new Error('Source timestamp is more than five minutes later than fetchedAt');
  }

  const shanghaiOldest = new Date(oldestTimestamp + 8 * 60 * 60_000);
  const shanghaiNewest = new Date(newestTimestamp + 8 * 60 * 60_000);
  const sessionDate = shanghaiOldest.toISOString().slice(0, 10);
  if (sessionDate !== shanghaiNewest.toISOString().slice(0, 10)) {
    throw new Error('Full-market pages span more than one Shanghai session date');
  }
  const newestMinuteOfDay = shanghaiNewest.getUTCHours() * 60 + shanghaiNewest.getUTCMinutes();
  const pricedQuoteCount = riseCount + fallCount + unchangedCount;

  return {
    sessionDate,
    marketScope: CHINA_A_SHARE_MARKET_SCOPE,
    indexCode: CHINA_A_SHARE_INDEX_CODE,
    sourceId: HITHINK_A_SHARE_SOURCE_ID,
    // Do not flip this to true merely because all API pages were fetched.
    // Compare the universe and counts against the 883957 source first.
    universeVerified: false,
    observedAt: new Date(oldestTimestamp).toISOString(),
    fetchedAt: new Date(fetchedAtMs).toISOString(),
    riseCount,
    fallCount,
    unchangedCount,
    eligibleUniverseCount: pricedQuoteCount,
    indexClose: null,
    sourceUniverseCount: total as number,
    pricedQuoteCount,
    missingQuoteCount,
    coverageComplete: missingQuoteCount === 0,
    snapshotSkewMs,
    sessionComplete: newestMinuteOfDay >= 15 * 60,
  };
}
