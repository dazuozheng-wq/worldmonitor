import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { summarizeGlobalMarketSnapshot, summarizeMarketAlignment } from '../src/services/market-snapshot-quality.ts';

it('compares regional averages without treating missing quotes as unchanged', () => {
  const group = (...changes: (number | null)[]) => ({
    benchmarks: changes.map((change) => ({ quote: { price: 10, change } })),
  });
  assert.match(summarizeMarketAlignment([group(2, -1), group(1), group(null)]), /同步上涨 · 2 组涨/);
  assert.match(summarizeMarketAlignment([group(-1), group(1)]), /走势分化/);
  assert.match(summarizeMarketAlignment([group(-1), group(null)]), /不足/);
});

describe('summarizeGlobalMarketSnapshot', () => {
  const now = Date.parse('2026-12-12T12:00:00.000Z');

  it('counts only finite positive benchmark prices as available', () => {
    const summary = summarizeGlobalMarketSnapshot([
      {
        benchmarks: [
          { quote: { price: 100 } },
          { quote: { price: null } },
          { quote: { price: 0 } },
          { quote: { price: Number.NaN } },
          { quote: null },
        ],
      },
    ], '2026-12-12T11:59:00.000Z', now);

    assert.equal(summary.totalCount, 5);
    assert.equal(summary.availableCount, 1);
    assert.equal(summary.missingCount, 4);
  });

  it('reports exact batch timestamp and non-negative age', () => {
    const summary = summarizeGlobalMarketSnapshot([
      { benchmarks: [{ quote: { price: 100 } }] },
    ], '2026-12-12T11:55:00.000Z', now);

    assert.equal(summary.asOfMs, Date.parse('2026-12-12T11:55:00.000Z'));
    assert.equal(summary.ageMs, 5 * 60_000);
  });

  it('does not invent a timestamp when it is absent or invalid', () => {
    for (const asOf of [undefined, '', 'not-a-date']) {
      const summary = summarizeGlobalMarketSnapshot([], asOf, now);
      assert.equal(summary.asOfMs, null);
      assert.equal(summary.ageMs, null);
    }
  });

  it('rejects timestamps more than five minutes in the future', () => {
    const summary = summarizeGlobalMarketSnapshot(
      [{ benchmarks: [{ quote: { price: 100 } }] }],
      '2026-12-12T12:06:00.000Z',
      now,
    );

    assert.equal(summary.asOfMs, null);
    assert.equal(summary.ageMs, null);
  });

  it('clamps a small positive clock skew to zero age', () => {
    const summary = summarizeGlobalMarketSnapshot(
      [{ benchmarks: [{ quote: { price: 100 } }] }],
      '2026-12-12T12:02:00.000Z',
      now,
    );

    assert.equal(summary.asOfMs, Date.parse('2026-12-12T12:02:00.000Z'));
    assert.equal(summary.ageMs, 0);
  });
});
