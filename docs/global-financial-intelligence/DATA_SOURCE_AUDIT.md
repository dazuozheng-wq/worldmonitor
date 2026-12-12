# Data-source and coverage audit

This is an implementation checklist, not a claim that every source has already been connected or verified live.

| Dataset | Required coverage / semantics | Current repository position | Work / validation |
|---|---|---|---|
| Global equity quotes | Major indices and selected equities; venue, currency, timestamp, delay | Existing market quote RPC, catalogue, Finnhub/Alpha Vantage provider chain and residual legacy paths | Audit per-symbol provider coverage, quote age, exchange suffix mapping, licensing and rate limits |
| Global market sessions | Venue-local open/closed/holiday state and last completed session | Existing market-hours helpers and multi-market session logic | Verify each supported exchange calendar and daylight-saving transitions |
| Global market breadth | Advancers/decliners and unchanged counts for a named, documented universe | Existing breadth functionality is not proof of complete global breadth coverage | Add only where a provider supplies a defined universe and timestamp |
| China A-share breadth | All Shanghai/Shenzhen/Beijing shares; explicit exclusions; advancers/decliners/unchanged | Existing China support includes selected equities, country index snapshots, China macro and Stock Connect; this is not an all-A-share breadth feed | Identify an authorized source; validate 883957 mapping and exact market scope before use |
| China limit statistics | Limit-up/down, failed boards, consecutive-board ladder, trading status | Not established by the selected-market quote catalogue | Source audit required; validate ST/IPO/relisting/price-limit rules and historical revisions |
| China sector performance | Consistent sector taxonomy and constituent coverage | Existing sector summary is not automatically equivalent to mainland A-share sector flows | Document taxonomy, provider and coverage before comparing sectors |
| China stock/sector flows | Vendor-defined order-flow/large-order estimates vs exchange-confirmed data | No assumption of exchange-verified 'main force net inflow' | Store methodology and label estimates explicitly |
| ETF flows | Fund creations/redemptions or provider-reported flow estimates, with period and currency | Existing ETF tracker is not a universal global ETF-flow dataset | Extend by region/provider only with consistent definitions |
| Cross-border flows | Official balance-of-payments/portfolio or Stock Connect statistics | China Stock Connect seeder exists | Preserve publication lag, reporting period, revisions and direction definitions |
| Rates, FX, commodities | Instrument-specific units, source time, session and quote delay | Existing commodity, macro and FX-related services | Audit freshness and ensure asset-class-specific normalization |
| Macro releases | Official observation period, release timestamp, revisions | Existing FRED, World Bank, BIS and China official macro services | Preserve vintages and separate actual, forecast and revised values |
| News/geopolitical events | Publication time, event time, location, source attribution | Existing World Monitor intelligence feeds and map | Link events to markets only as evidence-backed hypotheses |

## Minimum normalized observation envelope

Every new market observation should carry, where applicable:
- instrumentId / symbol
- venue and market
- assetClass
- value, unit, and currency
- change / changePercent with an explicit comparison basis
- provider and source attribution
- observedAt and fetchedAt
- sessionDate / reporting period
- delaySeconds or a documented delayed/real-time status
- freshnessStatus and qualityStatus
- unavailableReason when data is missing

Do not merge records when market universe, currency, reporting period, session, or methodology differ without an explicit conversion and disclosure.

## China all-A-share validation gates

Before enabling the 883957 breadth signal or presenting market-wide breadth:
1. Confirm that the upstream symbol really identifies the intended Shanghai/Shenzhen/Beijing all-A-share market and the current index methodology.
2. Confirm whether Beijing listings, ST shares, suspended shares, new listings, and unchanged stocks are included.
3. Verify that advancing + declining + unchanged reconciles to the eligible universe for the same timestamp.
4. Confirm that breadth and index bars refer to the same completed trading date.
5. Check missing records, duplicate securities, stale observations, and market-holiday handling.
6. Keep historical data revisions and provider changes traceable.
7. Do not substitute the Shanghai Composite, CSI 300, or a selected-stock list for the all-A-share universe.

## Provider and licensing gates

Before production use, record provider terms for display, caching, redistribution, historical storage, attribution, commercial use, rate limits, and geographic restrictions. Publicly reachable endpoints are not automatically licensed for unrestricted redistribution.

## Phase 2 findings — timestamp and session boundaries

- The global overview can safely display the response's batch-level `asOf` and the count of selected benchmark quotes with a valid positive price.
- `scripts/shared/market-quote-refresh.cjs` deliberately preserves the previous batch `asOf` when any published quote was retained from last-good. Do not replace this with the current browser time.
- `scripts/shared/market-quote-provider.mjs` normalizes provider observations with optional per-symbol `priceAt`, and the seeder retains that field. The public `MarketQuote` protobuf does not currently define `price_at`, so the client cannot reliably attribute an individual quote's observation time yet.
- `scripts/shared/market-hours.cjs` has a tested US-equity session calendar (including US holidays, DST and early closes). Its multi-market helper is a seeder gate based on US and Shanghai weekdays; it is not proof of the live open/closed state for every global exchange.
- The new UI shows snapshot age and selected-benchmark quote coverage only. It does not label prices stale solely because the snapshot is old, and it does not infer exchange session state.

### Next validation gates

1. Extend the MarketQuote proto with a provider observation timestamp only after checking the generated client/server contract and code-generation workflow.
2. Add source/observation timestamps to the quote response without overwriting them when a last-good quote is retained.
3. Build a venue registry with IANA time zones, regular/auction/extended sessions where applicable, exchange holiday calendars, half-day rules, and DST handling.
4. Add fixture tests for each supported venue before rendering open/closed badges.
5. Keep unsupported calendars explicitly unknown; never infer an exchange holiday from another market's calendar.

## China A-share breadth source audit

The repository's existing Market Breadth panel is **S&P 500 breadth**, not China breadth. Its seeder scans TradingView's S&P 500 symbol set and calculates the percentage of constituents above their 20-, 50-, and 200-day moving averages. The RPC is backed by the versioned `market:breadth-history:v1` seed.

The main-branch source audit found no implementation for the user's `883957` all-A-share universe or the Tonghuashun `RISECOUNT` / `FALLCOUNT` fields. The Shanghai Composite quote in the global benchmark list is only one index price; it cannot be used as a substitute for all-A-share advancing/declining counts.

Before implementing the China breadth adapter, the selected upstream must provide and document:
- exact Shanghai + Shenzhen + Beijing universe and exclusions;
- advancing, declining, unchanged counts for the same completed session;
- turnover/amount with a consistent unit and scope, if used;
- source observation time and publication time;
- historical daily records suitable for testing the user's 883957 signal;
- terms permitting the intended display, caching, storage, and redistribution.

The first implementation should be a source adapter and reconciliation tests, not a synthetic calculation from a selected constituent list. Keep the user's 883957 V2 rules in a separate signal module and do not alter its strict conditions or 20-session duplicate filter.
