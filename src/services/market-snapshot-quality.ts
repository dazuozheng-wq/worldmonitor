export interface MarketSnapshotQuoteLike {
  price: number | null;
  change?: number | null;
}

export function summarizeMarketAlignment(sections: readonly MarketSnapshotSectionLike[]): string {
  const averages = sections.flatMap(({ benchmarks }) => {
    const changes = benchmarks.flatMap(({ quote }) =>
      quote?.price && quote.price > 0 && Number.isFinite(quote.price)
        && typeof quote.change === 'number' && Number.isFinite(quote.change) ? [quote.change] : []);
    return changes.length ? [changes.reduce((sum, change) => sum + change, 0) / changes.length] : [];
  });
  if (averages.length < 2) return '跨市场联动数据不足';
  const up = averages.filter((change) => change > 0).length;
  const down = averages.filter((change) => change < 0).length;
  const direction = up === averages.length ? '同步上涨' : down === averages.length ? '同步下跌'
    : up || down ? '走势分化' : '持平';
  return `${direction} · ${up} 组涨 / ${down} 组跌 / ${averages.length - up - down} 组平 · 按组内有效指数涨跌幅等权计算，各地交易时段不同`;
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
