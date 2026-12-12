export interface MarketSnapshotQuoteLike {
  price: number | null;
}

export interface MarketSnapshotSectionLike {
  benchmarks: readonly {
    quote: MarketSnapshotQuoteLike | null;
  }[];
}

export interface GlobalMarketSnapshotSummary {
  totalCount: number;
  availableCount: number;
  missingCount: number;
  asOfMs: number | null;
  ageMs: number | null;
}

/**
 * Summarize the selected benchmark quote batch without treating an old
 * timestamp as proof of stale prices. Exchanges may be closed, and the
 * timestamp is a batch-level refresh marker rather than each instrument's
 * last trade time.
 */
export function summarizeGlobalMarketSnapshot(
  sections: readonly MarketSnapshotSectionLike[],
  asOf: string | null | undefined,
  nowMs: number = Date.now(),
): GlobalMarketSnapshotSummary {
  const benchmarks = sections.flatMap((section) => section.benchmarks);
  const availableCount = benchmarks.filter(({ quote }) => (
    typeof quote?.price === 'number'
    && Number.isFinite(quote.price)
    && quote.price > 0
  )).length;

  const parsedAsOf = asOf ? Date.parse(asOf) : NaN;
  // A timestamp more than five minutes in the future is not credible. A small
  // positive skew is clamped to zero age, but the original timestamp is kept.
  const hasCredibleTimestamp = Number.isFinite(parsedAsOf)
    && parsedAsOf > 0
    && parsedAsOf <= nowMs + 5 * 60_000;
  const asOfMs = hasCredibleTimestamp ? parsedAsOf : null;
  const ageMs = asOfMs === null ? null : Math.max(0, nowMs - asOfMs);

  return {
    totalCount: benchmarks.length,
    availableCount,
    missingCount: benchmarks.length - availableCount,
    asOfMs,
    ageMs,
  };
}
