import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  describeChinaAshareEndpoint,
  formatChinaAshareTimestamp,
  getChinaAshareEndpointLabel,
  getChinaAshareEndpointStatusClass,
  getChinaAshareEndpointStatusLabel,
  summarizeChinaAshareEndpointCoverage,
} from '../src/services/china-a-share-data-quality.ts';

describe('China A-share source quality helpers', () => {
  it('summarizes available, partial, unavailable and unreported endpoints', () => {
    const summary = summarizeChinaAshareEndpointCoverage([
      { id: 'limitUpPool', state: 'available' },
      { id: 'limitDownPool', state: 'partial' },
      { id: 'hotStockList', state: 'unavailable' },
    ], 5);

    assert.deepEqual(summary, {
      total: 5,
      available: 1,
      partial: 1,
      unavailable: 1,
      unknown: 2,
      covered: 2,
      coveragePercent: 40,
    });
  });

  it('does not let an invalid declared total hide observed endpoints', () => {
    const summary = summarizeChinaAshareEndpointCoverage([
      { id: 'limitUpPool', state: 'available' },
      { id: 'limitDownPool', state: 'unavailable' },
    ], -1);

    assert.equal(summary.total, 2);
    assert.equal(summary.unknown, 0);
  });

  it('uses readable labels and explicit unknown states', () => {
    assert.equal(getChinaAshareEndpointLabel('limitUpPool'), '涨停池');
    assert.equal(getChinaAshareEndpointLabel('newProviderEndpoint'), 'newProviderEndpoint');
    assert.equal(getChinaAshareEndpointStatusLabel('partial'), '部分');
    assert.equal(getChinaAshareEndpointStatusLabel('unknown-state'), '未知');
    assert.equal(getChinaAshareEndpointStatusClass('unavailable'), 'is-unavailable');
  });

  it('describes truncation and provider error codes without exposing raw errors', () => {
    assert.equal(
      describeChinaAshareEndpoint({ id: 'limitUpPool', state: 'partial', recordCount: 200, totalCount: 380, truncated: true }),
      '仅取得部分样本，未覆盖全部记录',
    );
    assert.equal(
      describeChinaAshareEndpoint({ id: 'hotStockList', state: 'unavailable', errorCode: 2003 }),
      '接口错误码 2003',
    );
    assert.equal(
      describeChinaAshareEndpoint({ id: 'limitDownPool', state: 'available', recordCount: 10, totalCount: 10 }),
      '返回 10 / 10 条',
    );
  });

  it('formats timestamps in Shanghai time and keeps invalid timestamps unknown', () => {
    assert.match(formatChinaAshareTimestamp('2026-12-11T08:00:00.000Z'), /2026/);
    assert.equal(formatChinaAshareTimestamp('not-a-time'), '未知');
    assert.equal(formatChinaAshareTimestamp(null), '未知');
  });
});
