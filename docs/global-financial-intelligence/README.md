# Global Financial Intelligence

> Project direction: a global financial-market intelligence and monitoring platform, with China A-shares as a priority market rather than the only market.

## Product objective

Build on World Monitor's existing global intelligence dashboard. Preserve its world map, geopolitical/news feeds, macroeconomic context, existing market panels, and attribution model. Add a coherent financial-market layer that combines cross-market prices, market breadth, sector leadership, capital-flow evidence, event risk, and explainable alerts.

This is a monitoring and research system. It is not an execution terminal and must not imply that an observed correlation proves causation or that a vendor's 'money flow' estimate is exchange-verified net buying.

## Product principles

1. **Global by design; China deep by default.** Cover major equity indices and liquid instruments across the Americas, Europe, and Asia-Pacific. Give mainland China a dedicated deep-market workspace.
2. **Source and timestamp every observation.** Display provider, instrument, venue/market scope, currency, observation time, delay/freshness, and any known methodology caveat.
3. **No synthetic completeness.** Missing or unsupported data remains unavailable. Do not substitute one index's constituents for all-market breadth, mix incompatible market universes, or infer institutional flows from price/volume alone.
4. **Separate facts, estimates, and interpretation.** UI and AI output must distinguish observed data, provider estimates, calculated indicators, and narrative inference.
5. **Build on existing World Monitor contracts.** Reuse the existing market quote catalogue, quote RPC/provider chain, market-hours helpers, breadth components, China macro and Stock Connect data where appropriate. Avoid duplicate APIs and parallel catalogues.
6. **Incremental and testable.** Each data source requires a documented contract, fixture-based tests, freshness handling, attribution, and an explicit unavailable/degraded state.

## Target workspaces

### 1. Global markets
- Major equity indices and selected liquid market benchmarks across US, Canada, Latin America, Europe, India, China, Hong Kong, Japan, Korea, Taiwan, Australia, and Southeast Asia.
- Global sector/industry performance and relative-strength comparisons.
- Cross-market session status and last completed session, not a misleading single 'live' timestamp.
- Selected ETFs, rates, FX, commodities, and crypto as distinct asset classes with their own providers and semantics.

### 2. China market intelligence (priority)
- Shanghai, Shenzhen, and Beijing listed shares, with a verified all-A-share universe and a clearly stated inclusion/exclusion policy.
- Market breadth: advancing/declining/unchanged counts, advance ratio, limit-up/limit-down counts, and turnover.
- Sentiment: limit-up ladder, consecutive-board height, failed-breakout statistics, first-board/second-board counts, and sector leadership.
- Sector rotation and stock/sector abnormal activity, with provider methodology and timestamp.
- The user's 883957 breadth/ice-point reversal logic as a separately versioned signal. It must retain its strict daily conditions and 20-session duplicate filter; it must not be silently loosened by the platform.
- China Stock Connect and official macro observations as separate datasets, not substitutes for exchange-wide equity flows.

### 3. Global capital and asset flows
- ETF flows, fund flows, cross-border portfolio flows, exchange-reported flows, and vendor-estimated stock flows must be separate data types.
- Show reporting period, publication time, revisions, units, currency, and coverage.
- Never label a price/volume-derived estimate as confirmed net capital inflow.

### 4. Macro, policy, and event risk
- Central-bank policy and calendar, rates/yields, inflation/employment/growth releases, FX, energy, commodity and geopolitical events.
- Link events to exposed markets/sectors as hypotheses with evidence and confidence, not deterministic predictions.

### 5. AI intelligence and alerts
- Daily global market brief and China close review.
- Cross-market correlation/relative-strength observations.
- Alerts for unusual price/volume, breadth deterioration/recovery, sector leadership change, volatility/rates/FX shocks, and material macro/geopolitical events.
- Each AI claim must link to the observations and sources that support it; stale or conflicting evidence must be disclosed.

## Architecture direction

- **Presentation:** extend the existing World Monitor panels, map, watchlists, and dashboard variants.
- **Market data contracts:** keep normalized observations with symbol/instrument, venue, market/session, currency, value, change, provider, source timestamp, fetched timestamp, delay, freshness, and quality status.
- **Provider adapters:** isolate provider-specific payloads and licensing constraints from UI and indicator logic.
- **Seed/cache layer:** reuse the repository's seed utilities, Redis snapshots, freshness metadata, and health registration for suitable datasets.
- **RPC layer:** follow the repository's sebuf proto → generated client → server handler → gateway pattern for JSON endpoints.
- **Analysis layer:** deterministic calculations first; AI summarizes only grounded, timestamped evidence.
- **Observability:** health status, source attribution, freshness checks, coverage ratios, schema validation, and fixture tests.

## Delivery sequence

### Phase 0 — foundation and source audit
- Map existing finance panels, RPCs, seeders, source manifest entries, and market-hours logic.
- Identify what can be reused and avoid duplicate data pipelines.
- Define instrument coverage, provider terms, freshness expectations, and data-quality semantics.

### Phase 1 — global market data foundation
- Harden the global instrument catalogue and regional market grouping.
- Standardize quote/session/freshness metadata.
- Improve coverage and missing-symbol visibility without pretending every venue has real-time data.
- Build global market overview and region/asset-class filters.

### Phase 2 — China A-share enhancement
- Validate a licensed/reliable full-market source for breadth and limit statistics.
- Implement a source-specific adapter and market-universe validation.
- Add breadth, limit-up/limit-down, ladder, sector rotation, and abnormal-activity panels.
- Integrate 883957 signal only after the exact data contract and coverage are verified.

### Phase 3 — capital flows and sector rotation
- Add distinct adapters for ETF flows, official cross-border flows, and vendor flow estimates.
- Build comparable sector/market relative-strength and rotation views.

### Phase 4 — macro/event intelligence and AI
- Connect market observations to macro releases and geopolitical events.
- Produce source-linked briefs and configurable alert rules.

### Phase 5 — validation and release
- Run unit, contract, type, lint, and related tests.
- Verify UI behavior, source attribution, freshness, and degraded states.
- Document environment variables and deployment requirements. Do not commit secrets.

## Definition of done

A feature is not complete merely because a panel renders. It is complete only when its data source, universe, units, timestamps, update cadence, licensing/redistribution constraints, failure behavior, attribution, tests, and UI semantics are documented and verified.

## Phase 1 implementation note

The first visible increment adds a **selected global benchmark overview** to the existing Markets panel. It groups 26 instruments already present in `shared/stocks.json` across the United States, mainland China, Hong Kong, Asia-Pacific, India, Europe, GCC / Middle East, and the Americas ex-US.

The overview reuses the existing MarketService quote path and does not introduce a new quote vendor or a new API. Its benchmark set is requested independently of the user's editable tracked-instrument list, while the tracked list remains separately displayed below it. The panel shows the quote snapshot time when the existing response supplies one and leaves missing benchmark observations visible as unavailable.

This first increment uses 26 selected benchmarks from the existing stock catalogue. It is deliberately **not** described as complete global-exchange coverage, global market breadth, or confirmed capital flows. In particular, the Shanghai Composite is a selected mainland-China benchmark; it is not a substitute for the 883957 all-A-share breadth series.

## Phase 2 implementation note — snapshot quality visibility

The global benchmark overview now reports:
- the number of selected benchmark quotes with a finite, positive price versus the configured total;
- the age of the batch-level `asOf` timestamp, plus the exact local timestamp on hover;
- an explicit unknown-time state when the response has no credible timestamp.

The UI intentionally does **not** convert snapshot age into a generic stale/healthy verdict. Markets close on different schedules, and an old last-close price can be correct while an exchange is closed. The seeder's `asOf` is a batch refresh marker: `resolveMergedQuotesAsOf` does not advance it when any published quote was retained from last-good. It is not the last-trade timestamp for each individual index.

The existing quote seeder stores per-symbol `priceAt` for supported provider observations, but the public `MarketQuote` proto currently exposes only the batch-level `asOf`. Per-symbol observation timestamps therefore remain a separate contract/code-generation task. The current session helper has detailed US-equity sessions and a coarse multi-market seed-day gate; it is not yet a complete per-exchange holiday/session calendar.

## China breadth integration checkpoint

The existing Market Breadth panel is specifically S&P 500 breadth (% of S&P 500 constituents above their 20/50/200-day moving averages). It is not an all-A-share breadth feed. The China workstream must first connect a source that explicitly covers Shanghai, Shenzhen, and Beijing shares with advancing/declining/unchanged counts for one matching session. The Shanghai Composite quote is not a substitute. The user's 883957 V2 signal remains a separate, unchanged rule set until that source is validated.

## China A-share implementation checkpoint — signal engine and Hithink source

The strict daily 883957 V2 signal calculation is now isolated in
`src/services/china-a-share-ice-point-signal.ts`. It preserves the existing
3-day breadth average, 3-day signal average, 15-session extreme-ice condition,
breadth crossover, index-above-rising-MA5 confirmation, and 20-session duplicate
filter. Invalid source rows reset rolling windows rather than allowing a false
cross over a data gap.

A source-specific normalizer has also been added for the official Hithink
full-market A-share snapshot endpoint. It requires complete pagination,
contiguous offsets, consistent universe totals, unique SH/SZ/BJ codes and
bounded page timestamp skew. Missing prices remain visible and are excluded
from directional counts.

The normalizer deliberately returns `universeVerified=false` and
`indexClose=null`. A full page walk is not proof that the API's security
universe and exclusions match index 883957, and the exact 883957 thscode has
not yet been confirmed in the official index catalogue. The signal engine
therefore cannot emit a production signal from this candidate feed.

See [Hithink Finance API integration review](HITHINK_FINANCE_API_INTEGRATION.md)
for authentication, data coverage, historical dumps, short-term sentiment
endpoints, capital-flow limitations, and the required validation gates.

No API Key has been tested, no live request has been made, and no backtest
performance is claimed. The API documentation does not establish a free quota;
account permissions and pricing/usage terms must be confirmed before production.

### Hithink Financial API — direct A-share source integration

The official Hithink Financial API repository is pinned at
`integrations/hithink-finance-api`. World Monitor now has a server-side REST
client, an opt-in two-hour A-share sentiment seeder registered in the existing
market-backup bundle, a MarketService read RPC, and a China A-share sentiment
section in the Markets panel. The panel displays
limit-up/down/break pools, ladder samples, hot stocks, limit-up reason frequency,
promotion statistics and the exact 883957 mapping state. Its A-share workspace
also exposes per-endpoint availability, partial-page warnings, source timestamps,
and a separately gated 883957 V2 signal status. Industry net-flow rows are
labelled as Tushare `moneyflow_ind_ths` provider statistics, not exchange-
verified institutional buying.

Enable only after checking account permissions and usage terms:

- `HITHINK_FINANCE_API_KEY` — server-side secret;
- `HITHINK_FINANCE_ENABLED=true` — explicit collection opt-in.

The public docs do not establish a free quota. Main-force capital-flow endpoints
are not available through the external API. The 883957 breadth signal remains
blocked until the exact index mapping and market-universe counts are reconciled.
See [the Hithink integration review](HITHINK_FINANCE_API_INTEGRATION.md).
