import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import stocksConfig from '../shared/stocks.json';

import {
  GLOBAL_MARKET_BENCHMARK_GROUPS,
  GLOBAL_MARKET_BENCHMARKS,
  GLOBAL_MARKET_BENCHMARK_SYMBOL_SET,
  buildGlobalMarketOverviewSections,
} from '../src/config/global-market-benchmarks.ts';

describe('global market benchmark catalogue', () => {
  it('uses unique symbols from the shared stock catalogue', () => {
    const symbols = GLOBAL_MARKET_BENCHMARKS.map((entry) => entry.symbol);
    assert.equal(new Set(symbols).size, symbols.length);
    assert.equal(GLOBAL_MARKET_BENCHMARK_SYMBOL_SET.size, symbols.length);
    assert.ok(symbols.includes('000001.SS'), 'mainland China benchmark remains explicit');
    assert.ok(symbols.includes('^GSPTSE'), 'Americas ex-US coverage is represented');
    assert.ok(symbols.includes('^FTSE'), 'Europe coverage is represented');
    assert.ok(symbols.includes('^STI'), 'Southeast Asia coverage is represented');
    assert.ok(symbols.includes('^SSMI'), 'additional European coverage is represented');
    assert.ok(symbols.includes('^MERV'), 'South America coverage is represented');
    assert.equal(symbols.length, 26, 'the selected global benchmark set should contain 26 instruments');
    assert.ok(symbols.every((symbol) => stocksConfig.defaultSymbols.includes(symbol)), 'all selected benchmarks must be fetched in the dashboard default quote batch');
  });

  it('keeps every configured region group represented in the overview', () => {
    const sections = buildGlobalMarketOverviewSections([]);
    assert.deepEqual(
      sections.map((section) => section.id),
      GLOBAL_MARKET_BENCHMARK_GROUPS.map((group) => group.id),
    );
    assert.ok(sections.every((section) => section.benchmarks.length > 0));
  });

  it('joins quotes by symbol and preserves explicit gaps for unavailable indices', () => {
    const sections = buildGlobalMarketOverviewSections([
      {
        symbol: '^GSPC',
        name: 'S&P 500',
        display: 'SPX',
        price: 6_000,
        change: 0.5,
        sparkline: [5_980, 5_990, 6_000],
      },
      {
        symbol: '000001.SS',
        name: 'Shanghai Composite',
        display: 'SSEC',
        price: 3_500,
        change: -0.25,
      },
    ]);

    const us = sections.find((section) => section.id === 'us');
    const china = sections.find((section) => section.id === 'china');
    const europe = sections.find((section) => section.id === 'europe');

    assert.equal(us?.benchmarks[0]?.quote?.price, 6_000);
    assert.equal(us?.benchmarks[0]?.quoteIndex, 0);
    assert.equal(china?.benchmarks[0]?.quote?.change, -0.25);
    assert.equal(china?.benchmarks[0]?.quoteIndex, 1);
    assert.equal(europe?.benchmarks[0]?.quote, null);
    assert.equal(europe?.benchmarks[0]?.quoteIndex, null);
  });
});
