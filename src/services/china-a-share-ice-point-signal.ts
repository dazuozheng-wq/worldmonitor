export const CHINA_A_SHARE_INDEX_CODE = '883957';
export const CHINA_A_SHARE_MARKET_SCOPE = 'shanghai-shenzhen-beijing-all-a-shares';

export const CHINA_A_SHARE_ICE_POINT_RULES = Object.freeze({
  breadthAverageWindow: 3,
  signalAverageWindow: 3,
  extremeIceLookback: 15,
  extremeIceThresholdPercent: 15,
  indexMovingAverageWindow: 5,
  duplicateSignalFilterSessions: 20,
});

export interface ChinaAshareDailySnapshot {
  sessionDate: string;
  marketScope: string;
  indexCode: string;
  sourceId: string;
  universeVerified: boolean;
  observedAt: string;
  fetchedAt: string;
  riseCount: number | null;
  fallCount: number | null;
  unchangedCount?: number | null;
  eligibleUniverseCount?: number | null;
  indexClose: number | null;
}

export interface ChinaAshareSnapshotValidation {
  valid: boolean;
  issues: string[];
}

export type ChinaAshareSignalStatus = 'warming-up' | 'invalid-data' | 'ready';

export interface ChinaAshareIcePointSignalRow {
  sessionDate: string;
  status: ChinaAshareSignalStatus;
  issues: string[];
  breadthPercent: number | null;
  breadthAverage3: number | null;
  signalAverage3: number | null;
  indexMovingAverage5: number | null;
  extremeIcePoint: boolean;
  breadthReversal: boolean;
  indexStrength: boolean;
  rawSignal: boolean;
  signal: boolean;
  suppressedByCooldown: boolean;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isValidTimestamp(value: string): boolean {
  if (typeof value !== 'string' || value.length === 0) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && parsed > 0;
}

/**
 * Validate source scope and the same-session observations before any signal
 * calculation. universeVerified must only be set by an adapter whose provider
 * documentation and market coverage have been checked.
 */
export function validateChinaAshareDailySnapshot(
  snapshot: ChinaAshareDailySnapshot,
): ChinaAshareSnapshotValidation {
  const issues: string[] = [];

  if (!isValidIsoDate(snapshot.sessionDate)) {
    issues.push('sessionDate must be a valid YYYY-MM-DD date');
  } else {
    const weekday = new Date(`${snapshot.sessionDate}T12:00:00.000Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) issues.push('A-share sessionDate cannot be a weekend');
  }

  if (snapshot.marketScope !== CHINA_A_SHARE_MARKET_SCOPE) {
    issues.push('marketScope must explicitly cover Shanghai, Shenzhen and Beijing A-shares');
  }
  if (snapshot.indexCode !== CHINA_A_SHARE_INDEX_CODE) {
    issues.push(`indexCode must be ${CHINA_A_SHARE_INDEX_CODE}`);
  }
  if (typeof snapshot.sourceId !== 'string' || snapshot.sourceId.trim().length === 0) {
    issues.push('sourceId is required');
  }
  if (snapshot.universeVerified !== true) {
    issues.push('all-A-share universe has not been verified for this source');
  }

  const observedAtMs = isValidTimestamp(snapshot.observedAt) ? Date.parse(snapshot.observedAt) : NaN;
  const fetchedAtMs = isValidTimestamp(snapshot.fetchedAt) ? Date.parse(snapshot.fetchedAt) : NaN;
  if (!Number.isFinite(observedAtMs)) issues.push('observedAt must be a valid source timestamp');
  if (!Number.isFinite(fetchedAtMs)) issues.push('fetchedAt must be a valid ingestion timestamp');
  if (
    Number.isFinite(observedAtMs)
    && Number.isFinite(fetchedAtMs)
    && observedAtMs > fetchedAtMs + 5 * 60_000
  ) {
    issues.push('observedAt is more than five minutes later than fetchedAt');
  }

  if (!isNonNegativeInteger(snapshot.riseCount)) issues.push('riseCount must be a non-negative integer');
  if (!isNonNegativeInteger(snapshot.fallCount)) issues.push('fallCount must be a non-negative integer');
  if (
    isNonNegativeInteger(snapshot.riseCount)
    && isNonNegativeInteger(snapshot.fallCount)
    && snapshot.riseCount + snapshot.fallCount === 0
  ) {
    issues.push('riseCount + fallCount must be greater than zero');
  }
  if (
    typeof snapshot.indexClose !== 'number'
    || !Number.isFinite(snapshot.indexClose)
    || snapshot.indexClose <= 0
  ) {
    issues.push('indexClose must be a finite positive 883957 close');
  }

  const hasUnchanged = snapshot.unchangedCount !== undefined && snapshot.unchangedCount !== null;
  const hasUniverseCount = snapshot.eligibleUniverseCount !== undefined
    && snapshot.eligibleUniverseCount !== null;

  if (hasUnchanged && !isNonNegativeInteger(snapshot.unchangedCount)) {
    issues.push('unchangedCount must be a non-negative integer when supplied');
  }
  if (hasUniverseCount && !isNonNegativeInteger(snapshot.eligibleUniverseCount)) {
    issues.push('eligibleUniverseCount must be a non-negative integer when supplied');
  }
  if (
    hasUnchanged
    && hasUniverseCount
    && isNonNegativeInteger(snapshot.riseCount)
    && isNonNegativeInteger(snapshot.fallCount)
    && isNonNegativeInteger(snapshot.unchangedCount)
    && isNonNegativeInteger(snapshot.eligibleUniverseCount)
    && snapshot.riseCount + snapshot.fallCount + snapshot.unchangedCount
      !== snapshot.eligibleUniverseCount
  ) {
    issues.push('rise + fall + unchanged does not reconcile to eligibleUniverseCount');
  }

  return { valid: issues.length === 0, issues };
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function meanTail(values: readonly number[], window: number): number | null {
  if (values.length < window) return null;
  return average(values.slice(-window));
}

function emptyRow(
  sessionDate: string,
  status: ChinaAshareSignalStatus,
  issues: string[] = [],
): ChinaAshareIcePointSignalRow {
  return {
    sessionDate,
    status,
    issues,
    breadthPercent: null,
    breadthAverage3: null,
    signalAverage3: null,
    indexMovingAverage5: null,
    extremeIcePoint: false,
    breadthReversal: false,
    indexStrength: false,
    rawSignal: false,
    signal: false,
    suppressedByCooldown: false,
  };
}

/**
 * Reproduces the user's strict daily 883957 V2 rules:
 * P = rise / (rise + fall) * 100
 * B = MA(P, 3); S = MA(B, 3)
 * extreme ice point = LLV(B, 15) < 15
 * breadth reversal = CROSS(B, S)
 * index strength = close > prior close AND close > MA(close, 5)
 *                  AND MA(close, 5) > prior MA(close, 5)
 * FILTER(raw signal, 20) suppresses the next 20 input sessions.
 *
 * Invalid rows break rolling calculations so a gap cannot create a synthetic
 * cross. The cooldown clock still advances by input row (one row per session).
 */
export function calculateChinaAshareIcePointSignals(
  snapshots: readonly ChinaAshareDailySnapshot[],
): ChinaAshareIcePointSignalRow[] {
  const rules = CHINA_A_SHARE_ICE_POINT_RULES;
  const orderedDates = snapshots.map(({ sessionDate }) => sessionDate);
  for (let i = 0; i < orderedDates.length; i++) {
    if (!isValidIsoDate(orderedDates[i]!)) {
      throw new RangeError(`Invalid sessionDate at row ${i}: ${orderedDates[i]}`);
    }
    if (i > 0 && orderedDates[i]! <= orderedDates[i - 1]!) {
      throw new RangeError('Snapshots must be strictly ordered by unique sessionDate');
    }
  }

  const results: ChinaAshareIcePointSignalRow[] = [];
  let breadthPercentWindow: number[] = [];
  let breadthAverageHistory: number[] = [];
  let indexCloseWindow: number[] = [];
  let previousBreadthAverage: number | null = null;
  let previousSignalAverage: number | null = null;
  let previousIndexClose: number | null = null;
  let previousIndexMovingAverage: number | null = null;
  let lastEmittedSignalRow = Number.NEGATIVE_INFINITY;

  snapshots.forEach((snapshot, rowIndex) => {
    const validation = validateChinaAshareDailySnapshot(snapshot);
    if (!validation.valid) {
      breadthPercentWindow = [];
      breadthAverageHistory = [];
      indexCloseWindow = [];
      previousBreadthAverage = null;
      previousSignalAverage = null;
      previousIndexClose = null;
      previousIndexMovingAverage = null;
      results.push(emptyRow(snapshot.sessionDate, 'invalid-data', validation.issues));
      return;
    }

    const rise = snapshot.riseCount as number;
    const fall = snapshot.fallCount as number;
    const close = snapshot.indexClose as number;
    const breadthPercent = (rise / (rise + fall)) * 100;

    breadthPercentWindow = [...breadthPercentWindow, breadthPercent].slice(-rules.breadthAverageWindow);
    const breadthAverage3 = meanTail(breadthPercentWindow, rules.breadthAverageWindow);
    if (breadthAverage3 !== null) {
      breadthAverageHistory = [...breadthAverageHistory, breadthAverage3]
        .slice(-rules.extremeIceLookback);
    }

    indexCloseWindow = [...indexCloseWindow, close].slice(-rules.indexMovingAverageWindow);
    const indexMovingAverage5 = meanTail(indexCloseWindow, rules.indexMovingAverageWindow);
    const signalAverage3 = meanTail(breadthAverageHistory, rules.signalAverageWindow);

    const extremeIcePoint = breadthAverageHistory.length === rules.extremeIceLookback
      && Math.min(...breadthAverageHistory) < rules.extremeIceThresholdPercent;
    const breadthReversal = breadthAverage3 !== null
      && signalAverage3 !== null
      && previousBreadthAverage !== null
      && previousSignalAverage !== null
      && breadthAverage3 > signalAverage3
      && previousBreadthAverage <= previousSignalAverage;
    const indexStrength = indexMovingAverage5 !== null
      && previousIndexClose !== null
      && previousIndexMovingAverage !== null
      && close > previousIndexClose
      && close > indexMovingAverage5
      && indexMovingAverage5 > previousIndexMovingAverage;
    const rawSignal = extremeIcePoint && breadthReversal && indexStrength;
    const signal = rawSignal
      && rowIndex - lastEmittedSignalRow > rules.duplicateSignalFilterSessions;

    if (signal) lastEmittedSignalRow = rowIndex;

    const status: ChinaAshareSignalStatus = (
      breadthAverage3 !== null
      && signalAverage3 !== null
      && indexMovingAverage5 !== null
      && breadthAverageHistory.length === rules.extremeIceLookback
    ) ? 'ready' : 'warming-up';

    results.push({
      sessionDate: snapshot.sessionDate,
      status,
      issues: [],
      breadthPercent,
      breadthAverage3,
      signalAverage3,
      indexMovingAverage5,
      extremeIcePoint,
      breadthReversal,
      indexStrength,
      rawSignal,
      signal,
      suppressedByCooldown: rawSignal && !signal,
    });

    previousBreadthAverage = breadthAverage3;
    previousSignalAverage = signalAverage3;
    previousIndexClose = close;
    if (indexMovingAverage5 !== null) previousIndexMovingAverage = indexMovingAverage5;
  });

  return results;
}
