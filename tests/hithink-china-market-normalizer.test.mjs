import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildHithinkChinaMarketSnapshot,
  resolveHithink883957IndexCode,
  shanghaiTradeDateToEpochMs,
} from '../scripts/_hithink-china-market-normalizer.mjs';

const stamp = Date.parse('2026-12-11T07:00:00.000Z');

function baseResults() {
  return {
    limitUpPool: {
      ok: true,
      data: {
        timestamp: stamp,
        pagination: { total: 220, pages: 2, size: 200, page: 1 },
        item: [
          {
            thscode: '600000.SH',
            ticker: '600000',
            name: '浦发银行',
            continue_day_cnt: 3,
            continue_day_text: '3连板',
            limit_up_reason: '金融',
            seal_money: 12_000_000,
            limit_up_time: '09:35',
          },
          {
            thscode: '000001.SZ',
            ticker: '000001',
            name: '平安银行',
            continue_day_cnt: 1,
            continue_day_text: '首板',
            limit_up_reason: '金融',
            seal_money: 8_000_000,
            limit_up_time: '10:01',
          },
          {
            thscode: '300001.SZ',
            ticker: '300001',
            name: '特锐德',
            continue_day_cnt: 1,
            continue_day_text: '首板',
            limit_up_reason: '电网设备',
            seal_money: 5_000_000,
            limit_up_time: '10:22',
          },
        ],
      },
    },
    limitDownPool: {
      ok: true,
      data: {
        timestamp: stamp,
        pagination: { total: 4, pages: 1, size: 200, page: 1 },
        item: [],
      },
    },
    limitBreakPool: {
      ok: true,
      data: {
        timestamp: stamp,
        pagination: { total: 9, pages: 1, size: 200, page: 1 },
        item: [],
      },
    },
    limitUpLadder: {
      ok: true,
      data: {
        timestamp: stamp,
        item: [{
          date: '20261211',
          boards: {
            two_board: [{ thscode: '600000.SH' }],
            three_board: [{ thscode: '000001.SZ' }],
            four_board: [],
            five_board: [],
            six_board: [],
            seven_over: [],
          },
        }],
      },
    },
    limitUpStatistics: {
      ok: true,
      data: {
        timestamp: stamp,
        trade_date: '2026-12-11',
        seal_rate: 0.72,
        open_stock_count: 18,
        limit_up_stock_count: 50,
        touched_limit_up_stock_count: 68,
        page_boards: [
          { board_level: 'one', stock_count: 30, promotion_rate: null },
          { board_level: 'two', stock_count: 12, promotion_rate: 0.4 },
        ],
        exact_boards: [{ board_num: 2, stock_count: 12 }],
      },
    },
    hotStockList: {
      ok: true,
      data: {
        timestamp: stamp,
        item: [{
          thscode: '600000.SH',
          ticker: '600000',
          name: '浦发银行',
          rank: 1,
          heat: '120000',
          rank_change: 3,
          rank_trend: 'up',
        }],
      },
    },
    abnormalMonitorList: {
      ok: true,
      data: {
        item: [{
          thscode: '600825.SH',
          name: '新华传媒',
          start_date_ms: stamp,
          end_date_ms: null,
          monitor_type: 1,
          monitor_label: '严重异动',
        }],
        pagination: { page: 1, size: 30, total: 1, has_next: false },
      },
    },
    specialIndexCatalog: {
      ok: true,
      data: {
        timestamp: stamp,
        item: [{ thscode: '883957.TI', name: '同花顺全A' }],
      },
    },
    industryIndexCatalog: {
      ok: true,
      data: { timestamp: stamp, item: [{ thscode: '881101.TI', name: '银行行业' }] },
    },
    conceptIndexCatalog: {
      ok: true,
      data: { timestamp: stamp, item: [{ thscode: '886042.TI', name: '白酒概念' }] },
    },
    index883957Snapshot: {
      ok: true,
      data: {
        timestamp: stamp,
        item: [{
          thscode: '883957.TI',
          last_price: 1_234.56,
          price_change_ratio_pct: 0.85,
        }],
      },
    },
  };
}

describe('Hithink China A-share market normalizer', () => {
  it('converts valid trade dates to Shanghai midnight and rejects invalid dates', () => {
    assert.equal(
      shanghaiTradeDateToEpochMs('2026-12-11'),
      Date.parse('2026-12-11T00:00:00+08:00'),
    );
    assert.equal(shanghaiTradeDateToEpochMs('2026-02-31'), null);
    assert.equal(shanghaiTradeDateToEpochMs('not-a-date'), null);
  });

  it('resolves 883957 only from an exact official catalogue entry', () => {
    assert.deepEqual(
      resolveHithink883957IndexCode({
        ok: true,
        data: { item: [{ thscode: '883957.TI', name: '同花顺全A' }] },
      }),
      { status: 'resolved', thscode: '883957.TI', name: '同花顺全A' },
    );

    assert.equal(resolveHithink883957IndexCode({
      ok: true,
      data: { item: [{ thscode: '883421.TI', name: 'other index' }] },
    }).status, 'not-found');
  });

  it('normalizes limit-up/down/break, ladder, heat, abnormal and 883957 index data', () => {
    const snapshot = buildHithinkChinaMarketSnapshot({
      fetchedAt: '2026-12-11T07:01:00.000Z',
      endpointResults: baseResults(),
    });

    assert.equal(snapshot.marketDate, '2026-12-11');
    assert.equal(snapshot.coverage.available, true);
    assert.equal(snapshot.coverage.partial, true);
    assert.equal(snapshot.summary.limitUpPoolTotal, 220);
    assert.equal(snapshot.summary.limitDownPoolTotal, 4);
    assert.equal(snapshot.summary.limitBreakPoolTotal, 9);
    assert.equal(snapshot.summary.sealedStockCount, 50);
    assert.equal(snapshot.summary.openStockCount, 18);
    assert.equal(snapshot.summary.sealRate, 0.72);
    assert.equal(snapshot.summary.limitUpSampleCount, 3);
    assert.deepEqual(snapshot.summary.limitUpReasons, [
      { reason: '金融', count: 2 },
      { reason: '电网设备', count: 1 },
    ]);
    assert.equal(snapshot.summary.ladderLevels[0].count, 1);
    assert.equal(snapshot.summary.ladderLevels[1].count, 1);
    assert.equal(snapshot.summary.hotStocks[0].rank, 1);
    assert.equal(snapshot.summary.abnormalStocks[0].monitorLabel, '严重异动');
    assert.equal(snapshot.index883957.available, true);
    assert.equal(snapshot.index883957.thscode, '883957.TI');
    assert.equal(snapshot.index883957.lastPrice, 1_234.56);
    assert.equal(snapshot.index883957.changePct, 0.85);
    assert.equal(snapshot.capitalFlow.available, false);
  });

  it('does not count malformed success payloads as available endpoints', () => {
    const results = baseResults();
    results.limitUpStatistics = {
      ok: true,
      data: { timestamp: stamp, seal_rate: 0.72 },
    };
    results.specialIndexCatalog = {
      ok: true,
      data: { timestamp: stamp },
    };

    const snapshot = buildHithinkChinaMarketSnapshot({
      fetchedAt: '2026-12-11T07:01:00.000Z',
      endpointResults: results,
    });

    assert.equal(snapshot.marketDate, '');
    assert.equal(snapshot.summary.sealRate, null);
    assert.equal(snapshot.endpoints.find((entry) => entry.id === 'limitUpStatistics')?.state, 'unavailable');
    assert.equal(snapshot.endpoints.find((entry) => entry.id === 'specialIndexCatalog')?.state, 'unavailable');
    assert.equal(resolveHithink883957IndexCode(results.specialIndexCatalog).status, 'catalog-unavailable');
  });

  it('does not infer the market date from catalog or hot-list timestamps when statistics are unavailable', () => {
    const results = baseResults();
    results.limitUpStatistics = {
      ok: false,
      errorCode: 2003,
      errorMessage: 'permission denied',
    };

    const snapshot = buildHithinkChinaMarketSnapshot({
      fetchedAt: '2026-12-11T07:01:00.000Z',
      endpointResults: results,
    });

    assert.equal(snapshot.marketDate, '');
  });

  it('does not invent a 883957 code or substitute another index when the catalogue misses it', () => {
    const results = baseResults();
    results.specialIndexCatalog = {
      ok: true,
      data: { item: [{ thscode: '000001.SH', name: '上证指数' }] },
    };
    results.index883957Snapshot = {
      ok: false,
      errorCode: null,
      errorMessage: '883957 index mapping not resolved: not-found',
    };

    const snapshot = buildHithinkChinaMarketSnapshot({
      fetchedAt: '2026-12-11T07:01:00.000Z',
      endpointResults: results,
    });

    assert.equal(snapshot.index883957.available, false);
    assert.equal(snapshot.index883957.thscode, '');
    assert.equal(snapshot.index883957.status, 'not-found');
  });

  it('does not turn an unavailable ladder endpoint into six zero counts', () => {
    const results = baseResults();
    results.limitUpLadder = {
      ok: false,
      errorCode: 2003,
      requestId: 'ladder-permission-1',
      errorMessage: 'permission denied',
    };
    results.limitUpPool.requestId = 'limit-up-request-1';

    const snapshot = buildHithinkChinaMarketSnapshot({
      fetchedAt: '2026-12-11T07:01:00.000Z',
      endpointResults: results,
    });

    assert.deepEqual(snapshot.summary.ladderLevels, []);
    assert.equal(snapshot.endpoints.find((entry) => entry.id === 'limitUpLadder')?.requestId, 'ladder-permission-1');
    assert.equal(snapshot.endpoints.find((entry) => entry.id === 'limitUpPool')?.requestId, 'limit-up-request-1');
  });

  it('preserves unavailable endpoints and their missing values', () => {
    const results = baseResults();
    results.limitDownPool = {
      ok: false,
      errorCode: 2003,
      errorMessage: 'permission denied',
    };

    const snapshot = buildHithinkChinaMarketSnapshot({
      fetchedAt: '2026-12-11T07:01:00.000Z',
      endpointResults: results,
    });

    assert.equal(snapshot.summary.limitDownPoolTotal, null);
    const state = snapshot.endpoints.find((entry) => entry.id === 'limitDownPool');
    assert.equal(state.state, 'unavailable');
    assert.equal(state.errorCode, 2003);
  });

  it('matches the live dashed ladder date even when an older session comes first', () => {
    const endpointResults = baseResults();
    const ladder = endpointResults.limitUpLadder.data.item;
    ladder.unshift({ date: '2026-12-10', boards: {} });
    ladder[1].date = '2026-12-11';
    endpointResults.specialIndexCatalog.data.timestamp = stamp + 86400000;
    const read = () => buildHithinkChinaMarketSnapshot({ fetchedAt: new Date(stamp).toISOString(), endpointResults });
    assert.equal(read().summary.ladderLevels[0].count, 1);
    assert.equal(read().sourceTimestamp, new Date(stamp).toISOString());
    ladder.pop();
    assert.deepEqual(read().summary.ladderLevels, []);
    assert.equal(read().coverage.partial, true);
  });

  it('counts each theme once per stock across composite limit reasons', () => {
    const endpointResults = baseResults();
    endpointResults.limitUpPool.data.item[0].limit_up_reason = '金融+机器人＋机器人';
    const snapshot = buildHithinkChinaMarketSnapshot({ fetchedAt: new Date(stamp).toISOString(), endpointResults });
    assert.deepEqual(snapshot.summary.limitUpReasons.find((row) => row.reason === '机器人'), { reason: '机器人', count: 1 });
  });

  it('rejects an invalid ingestion timestamp', () => {
    assert.throws(
      () => buildHithinkChinaMarketSnapshot({ fetchedAt: 'bad', endpointResults: baseResults() }),
      /valid ISO timestamp/,
    );
  });
});
