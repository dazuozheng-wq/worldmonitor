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
