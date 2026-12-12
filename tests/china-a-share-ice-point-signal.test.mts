import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { verifiedIcePoint } from '../server/worldmonitor/market/v1/get-china-a-share-sentiment.ts';

import {
  CHINA_A_SHARE_INDEX_CODE,
  CHINA_A_SHARE_MARKET_SCOPE,
  calculateChinaAshareIcePointSignals,
  validateChinaAshareDailySnapshot,
  type ChinaAshareDailySnapshot,
} from '../src/services/china-a-share-ice-point-signal.ts';

function weekdayDate(offset: number): string {
  const date = new Date('2026-11-02T12:00:00.000Z');
  let remaining = offset;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6) remaining--;
  }
  return date.toISOString().slice(0, 10);
}

function snapshot(
  offset: number,
  overrides: Partial<ChinaAshareDailySnapshot> = {},
): ChinaAshareDailySnapshot {
  const sessionDate = weekdayDate(offset);
  return {
    sessionDate,
    marketScope: CHINA_A_SHARE_MARKET_SCOPE,
    indexCode: CHINA_A_SHARE_INDEX_CODE,
    sourceId: 'fixture-provider',
    universeVerified: true,
    observedAt: `${sessionDate}T15:05:00+08:00`,
    fetchedAt: `${sessionDate}T15:06:00+08:00`,
    riseCount: 5,
    fallCount: 95,
    unchangedCount: 0,
    eligibleUniverseCount: 100,
    indexClose: 100 - offset,
    ...overrides,
  };
}

function buildReversalSeries(): ChinaAshareDailySnapshot[] {
  return Array.from({ length: 26 }, (_, i) => {
    const isBreadthRecoveryDay = i === 20 || i === 24;
    const isLowBreadthDay = i < 20 || (i >= 21 && i <= 23);
    const riseCount = isBreadthRecoveryDay ? 90 : isLowBreadthDay ? 5 : 90;
    const fallCount = 100 - riseCount;
    const indexClose = i < 20 ? 100 - i : 100 + (i - 20) * 2;
    return snapshot(i, { riseCount, fallCount, indexClose });
  });
}

describe('China all-A-share 883957 ice-point signal', () => {
  it('requires a matching session, verified universe and closing observation for the RPC', () => {
    const rows = buildReversalSeries().slice(0, 21);
    const last = rows[20]!;
    const read = () => verifiedIcePoint(rows, last.sessionDate, last.indexClose!);
    assert.equal(read()?.signal, true);
    assert.equal(verifiedIcePoint(rows, last.sessionDate, 999), undefined);
    assert.equal(verifiedIcePoint(rows, '2026-01-01', last.indexClose!), undefined);
    last.universeVerified = false;
    assert.equal(read(), undefined);
    last.universeVerified = true;
    last.observedAt = last.sessionDate + 'T14:59:00+08:00';
    assert.equal(read(), undefined);
  });
  it('requires an explicitly verified Shanghai/Shenzhen/Beijing all-A-share source', () => {
    const wrongScope = snapshot(0, { marketScope: 'shanghai-composite-only' });
    const unverified = snapshot(0, { universeVerified: false });
    const wrongIndex = snapshot(0, { indexCode: '000001' });

    assert.equal(validateChinaAshareDailySnapshot(wrongScope).valid, false);
    assert.equal(validateChinaAshareDailySnapshot(unverified).valid, false);
    assert.equal(validateChinaAshareDailySnapshot(wrongIndex).valid, false);
  });

  it('rejects incomplete counts and inconsistent universe totals', () => {
    const missingCounts = snapshot(0, { riseCount: null });
    const inconsistent = snapshot(0, { eligibleUniverseCount: 99 });

    assert.equal(validateChinaAshareDailySnapshot(missingCounts).valid, false);
    assert.ok(validateChinaAshareDailySnapshot(inconsistent).issues.some(
      (issue) => issue.includes('does not reconcile'),
    ));
  });

  it('reproduces the strict V2 ice-point, breadth-cross and index-strength conditions', () => {
    const rows = calculateChinaAshareIcePointSignals(buildReversalSeries());
    const firstSignal = rows[20];

    assert.equal(firstSignal?.status, 'ready');
    assert.equal(firstSignal?.extremeIcePoint, true);
    assert.equal(firstSignal?.breadthReversal, true);
    assert.equal(firstSignal?.indexStrength, true);
    assert.equal(firstSignal?.rawSignal, true);
    assert.equal(firstSignal?.signal, true);
    assert.equal(firstSignal?.breadthAverage3, (5 + 5 + 90) / 3);
  });

  it('suppresses another raw signal inside the 20-session filter window', () => {
    const rows = calculateChinaAshareIcePointSignals(buildReversalSeries());
    const secondRawSignal = rows[24];

    assert.equal(secondRawSignal?.rawSignal, true);
    assert.equal(secondRawSignal?.signal, false);
    assert.equal(secondRawSignal?.suppressedByCooldown, true);
  });

  it('breaks rolling calculations after an invalid source row', () => {
    const series = buildReversalSeries();
    series[19] = snapshot(19, { universeVerified: false });
    const rows = calculateChinaAshareIcePointSignals(series);

    assert.equal(rows[19]?.status, 'invalid-data');
    assert.equal(rows[20]?.signal, false);
    assert.equal(rows[20]?.status, 'warming-up');
  });

  it('rejects duplicate or out-of-order session dates', () => {
    const duplicate = [snapshot(0), snapshot(0)];
    assert.throws(
      () => calculateChinaAshareIcePointSignals(duplicate),
      /strictly ordered/,
    );
  });
});
