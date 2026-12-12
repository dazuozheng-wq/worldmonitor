import stocksConfig from '../../shared/stocks.json';

export interface GlobalMarketQuoteLike {
  symbol: string;
  name: string;
  display: string;
  price: number | null;
  change: number | null;
  sparkline?: number[];
}

export const GLOBAL_MARKET_BENCHMARK_GROUPS = [
  { id: 'us', label: 'United States', symbols: ['^GSPC', '^DJI', '^IXIC'] },
  { id: 'china', label: 'Mainland China', symbols: ['000001.SS'] },
  { id: 'hong-kong', label: 'Hong Kong', symbols: ['^HSI'] },
  { id: 'asia-pacific', label: 'Asia-Pacific', symbols: ['^N225', '^KS11', '^TWII', '^AXJO', '^STI', '^JKSE'] },
  { id: 'india', label: 'India', symbols: ['^NSEI', '^BSESN'] },
  { id: 'europe', label: 'Europe', symbols: ['^FTSE', '^GDAXI', '^FCHI', '^SSMI', '^AEX', '^IBEX', 'FTSEMIB.MI'] },
  { id: 'gcc', label: 'GCC / Middle East', symbols: ['^TASI.SR', 'DFMGI.AE'] },
  { id: 'americas', label: 'Americas (ex-US)', symbols: ['^GSPTSE', '^BVSP', '^MXX', '^MERV'] },
] as const;

const catalogBySymbol = new Map(
  stocksConfig.symbols.map((entry) => [entry.symbol, entry] as const),
);

const seenSymbols = new Set<string>();

export const GLOBAL_MARKET_BENCHMARKS = GLOBAL_MARKET_BENCHMARK_GROUPS.flatMap((group) =>
  group.symbols.map((symbol) => {
    if (seenSymbols.has(symbol)) {
      throw new Error(`Duplicate global market benchmark symbol: ${symbol}`);
    }
    seenSymbols.add(symbol);

    const entry = catalogBySymbol.get(symbol);
    if (!entry) {
      throw new Error(`Global market benchmark is missing from shared/stocks.json: ${symbol}`);
    }

    return {
      ...entry,
      groupId: group.id,
      groupLabel: group.label,
    };
  }),
);

export const GLOBAL_MARKET_BENCHMARK_SYMBOLS = GLOBAL_MARKET_BENCHMARKS.map(
  (benchmark) => benchmark.symbol,
);

export const GLOBAL_MARKET_BENCHMARK_SYMBOL_SET = new Set(
  GLOBAL_MARKET_BENCHMARK_SYMBOLS,
);

export interface GlobalMarketOverviewItem {
  symbol: string;
  name: string;
  display: string;
  groupId: string;
  groupLabel: string;
  quote: GlobalMarketQuoteLike | null;
  quoteIndex: number | null;
}

export interface GlobalMarketOverviewSection {
  id: string;
  label: string;
  benchmarks: GlobalMarketOverviewItem[];
}

/**
 * Join the curated benchmark catalogue to the current quote batch.
 *
 * Missing quotes remain explicit nulls so the UI can show an unavailable
 * marker instead of silently dropping an exchange from the global overview.
 * quoteIndex is the position in the original batch and is used by the existing
 * delegated chart interaction handler.
 */
export function buildGlobalMarketOverviewSections(
  quotes: readonly GlobalMarketQuoteLike[],
): GlobalMarketOverviewSection[] {
  const quoteBySymbol = new Map<string, { quote: GlobalMarketQuoteLike; index: number }>();
  quotes.forEach((quote, index) => {
    if (!quoteBySymbol.has(quote.symbol)) quoteBySymbol.set(quote.symbol, { quote, index });
  });

  return GLOBAL_MARKET_BENCHMARK_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    benchmarks: group.symbols.map((symbol) => {
      const benchmark = GLOBAL_MARKET_BENCHMARKS.find((entry) => entry.symbol === symbol);
      if (!benchmark) throw new Error(`Global market benchmark metadata missing: ${symbol}`);

      const matched = quoteBySymbol.get(symbol);
      return {
        symbol: benchmark.symbol,
        name: benchmark.name,
        display: benchmark.display,
        groupId: group.id,
        groupLabel: group.label,
        quote: matched?.quote ?? null,
        quoteIndex: matched?.index ?? null,
      };
    }),
  }));
}
