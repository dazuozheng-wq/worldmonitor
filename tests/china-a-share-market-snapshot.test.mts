import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  aggregateHithinkAshareSnapshotPages,
  HITHINK_MAX_PAGE_SNAPSHOT_SKEW_MS,
  type HithinkAshareSnapshotPage,
} from '../src/services/china-a-share-market-snapshot.ts';

function page(
  offset: number,
  item: HithinkAshareSnapshotPage['response']['data'] extends infer D
    ? NonNullable<D>['item']
    : never,
  overrides: Partial<NonNullable<HithinkAshareSnapshotPage['response']['data']>> = {},
): HithinkAshareSnapshotPage {
  return {
    request: { limit: 2, offset },
    response: {
      code: 0,
      data: {
        timestamp: Date.parse('2026-11-02T15:00:10+08:00'),
        total: 3,
        item,
        ...overrides,
      },
    },
  };
}

function validPages(): HithinkAshareSnapshotPage[] {
  return [
    page(0, [
      { thscode: '600000.SH', last_price: 10.1, prev_price: 10 },
      { thscode: '000001.SZ', last_price: 9.9, prev_price: 10 },
    ]),
    page(2, [
      { thscode: '920001.BJ', last_price: 5, prev_price: 5 },
    ], { timestamp: Date.parse('2026-11-02T15:00:30+08:00') }),
  ];
}

describe('Hithink full-market A-share snapshot aggregation', () => {
  it('aggregates complete, consistent SH/SZ/BJ pages without claiming universe equivalence', () => {
    const result = aggregateHithinkAshareSnapshotPages(
      validPages(),
      '2026-11-02T15:01:00+08:00',
    );

    assert.equal(result.sourceUniverseCount, 3);
    assert.equal(result.pricedQuoteCount, 3);
    assert.equal(result.riseCount, 1);
    assert.equal(result.fallCount, 1);
    assert.equal(result.unchangedCount, 1);
    assert.equal(result.coverageComplete, true);
    assert.equal(result.snapshotSkewMs, 20_000);
    assert.equal(result.sessionComplete, true);
    assert.equal(result.universeVerified, false);
    assert.equal(result.indexClose, null);
  });

  it('keeps missing prices visible and excludes them from directional counts', () => {
    const pages = validPages();
    pages[1]!.response.data!.item[0]!.last_price = null;

    const result = aggregateHithinkAshareSnapshotPages(
      pages,
      '2026-11-02T15:01:00+08:00',
    );

    assert.equal(result.sourceUniverseCount, 3);
    assert.equal(result.pricedQuoteCount, 2);
    assert.equal(result.missingQuoteCount, 1);
    assert.equal(result.coverageComplete, false);
    assert.equal(result.riseCount + result.fallCount + result.unchangedCount, 2);
  });

  it('rejects missing pages, offset gaps, duplicate securities and API business errors', () => {
    assert.throws(
      () => aggregateHithinkAshareSnapshotPages(validPages().slice(0, 1), '2026-11-02T15:01:00+08:00'),
      /Incomplete pagination/,
    );

    const gap = validPages();
    gap[1]!.request.offset = 3;
    assert.throws(
      () => aggregateHithinkAshareSnapshotPages(gap, '2026-11-02T15:01:00+08:00'),
      /contiguous offsets/,
    );

    const duplicate = validPages();
    duplicate[1]!.response.data!.item[0]!.thscode = '600000.SH';
    assert.throws(
      () => aggregateHithinkAshareSnapshotPages(duplicate, '2026-11-02T15:01:00+08:00'),
      /Duplicate security/,
    );

    const rejected = validPages();
    rejected[1]!.response.code = 2003;
    assert.throws(
      () => aggregateHithinkAshareSnapshotPages(rejected, '2026-11-02T15:01:00+08:00'),
      /business error/,
    );
  });

  it('rejects page timestamps with excessive skew or a cross-session date', () => {
    const skewed = validPages();
    skewed[1]!.response.data!.timestamp = (
      skewed[0]!.response.data!.timestamp! + HITHINK_MAX_PAGE_SNAPSHOT_SKEW_MS + 1
    );
    assert.throws(
      () => aggregateHithinkAshareSnapshotPages(skewed, '2026-11-02T15:02:00+08:00'),
      /maximum allowed/,
    );

    const crossDate = validPages();
    crossDate[1]!.response.data!.timestamp = Date.parse('2026-11-03T00:00:05+08:00');
    assert.throws(
      () => aggregateHithinkAshareSnapshotPages(crossDate, '2026-11-03T00:01:00+08:00'),
      /cross more than one Shanghai session date/,
    );
  });

  it('marks intraday snapshots as not yet a completed daily session', () => {
    const intraday = validPages().map((entry) => ({
      ...entry,
      response: {
        ...entry.response,
        data: entry.response.data
          ? { ...entry.response.data, timestamp: Date.parse('2026-11-02T14:59:30+08:00') }
          : null,
      },
    }));
    const result = aggregateHithinkAshareSnapshotPages(intraday, '2026-11-02T15:00:00+08:00');
    assert.equal(result.sessionComplete, false);
  });
});
