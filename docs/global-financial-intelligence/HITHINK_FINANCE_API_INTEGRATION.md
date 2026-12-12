# Hithink Finance API integration review

Review date: 2026-12-12

This review is based on the public documentation and repository published by
[Hithink-Tech-Org/Financial-API](https://github.com/Hithink-Tech-Org/Financial-API),
not on a live authenticated request. It establishes a viable integration route,
not proof that this account has the required API capabilities or that the
endpoints are free.

## 1. Authentication, account and cost

- The official onboarding flow uses a Tonghuashun account to sign in and issue
  an API Key. The Key is bound to that Tonghuashun account.
- REST and MCP requests require the API Key in the X-api-key header.
- A valid Key does not imply every capability is enabled. The published
  onboarding documents a distinct permission error (business code 2003).
- The public docs reviewed here do not publish a definitive free quota, price
  schedule, or redistribution allowance. Do not describe the service as free
  until the account's API Key management page and service terms confirm it.
- This route does not require an iFinD or Wind API account according to the
  published Hithink API onboarding; it does require the relevant Hithink
  Finance API capability to be enabled.

Never commit the Key. For a server deployment, store it as a server-side secret
such as HITHINK_FINANCE_API_KEY. Do not expose it to browser code, client-side
bundles, logs, PRs, or screenshots.

## 2. Live full-market A-share snapshots

The documented endpoint is:

`GET /api/a-share/prices/snapshot?limit=100&offset=0`

When `thscodes` is omitted, the endpoint pages through the full A-share code
table. The response includes:

- `data.total`: total number of securities in the paged code table;
- `data.timestamp`: latest valid upstream time represented by that page;
- `data.item[].thscode`: exchange-qualified security code;
- `last_price` and `prev_price`: current and previous close prices;
- `price_change_ratio_pct`, volume and turnover.

The new snapshot aggregator checks every page, contiguous offsets, consistent
totals, duplicate securities, missing prices, and page timestamp skew. It
derives advancing, declining and unchanged counts from last_price versus
prev_price. It does not silently turn missing prices into unchanged stocks.

Important limitation: the API timestamp is page/batch-level, not a last-trade
timestamp for every security. A complete page walk also does not by itself prove
that the API code table's inclusion/exclusion rules match the 883957 index.

## 3. Historical A-share data for research

The official repository documents these Parquet download endpoints:

- `daily-k`: approximately 10 years of full-market, unadjusted A-share daily
  bars, documented at approximately 9.45 million rows;
- `daily-k-10d`: the latest 10 trading sessions for incremental updates;
- `adjustment-factors`: corporate-action events used to calculate adjusted
  prices.

The accompanying Python/DuckDB marketdb toolkit supports full-market panel
queries. Its schema documentation says delisted and ST securities remain in
the raw historical bars; joining the current symbol dimension is an explicit
filter and must not be applied when reconstructing historical market breadth.

This data can support a historical breadth reconstruction, but the reconstructed
advance/decline series must be compared with Tonghuashun's official 883957
RISECOUNT/FALLCOUNT before being used as a substitute. Ex-date handling,
suspended securities, new listings, delisted names and the historical universe
must all be reconciled. No backtest result is claimed by this review.

## 4. The 883957 index mapping remains an explicit gate

The documented index service provides a Tonghuashun index catalogue with tags
including `tszs` (special indices), plus index snapshots and historical daily
bars. The historical index endpoint documents a rolling five-calendar-year
query window and standard `thscode` identifiers.

Before using this service for the user's index close:

1. Query the `tszs` catalogue with an authenticated account.
2. Confirm whether 883957 is present and record its exact returned thscode.
3. Fetch its daily history and verify the dates and close values against the
   Tonghuashun PC chart.
4. If 883957 is absent, do not substitute the Shanghai Composite, CSI 300 or
   another index. Keep the signal unavailable until an exact 883957 series is
   provided.

The current signal engine requires indexCode 883957 and a positive same-session
indexClose. It will not produce a signal from a Shanghai Composite quote.

## 5. Short-term A-share sentiment and capital-flow scope

The published Hithink API exposes the following useful external endpoints:

- limit-up, limit-down and limit-break stock pools;
- a 30-trading-day limit-up ladder;
- limit-up sealing and promotion statistics (documented historical range:
  one year);
- hot-stock lists, historical hot-stock ranks and abnormal-stock data.

These are useful inputs for the China A-share sentiment and sector-leadership
workspace. Each endpoint still requires API Key permission and source-time
checks.

The published capital-flow documentation explicitly says its main-force
capital-flow snapshot/history/minute endpoints are currently for the Tonghuashun
AI client and are not open for external API access. Do not design the World
Monitor integration as if those endpoints were callable. Any alternative
third-party flow series must be labelled as a provider estimate, not exchange-
verified net buying.

## 6. Implementation status in World Monitor

Implemented in this branch:

- a pure 883957 V2 daily signal engine preserving the strict rules:
  P = rise / (rise + fall), B = MA(P, 3), S = MA(B, 3),
  LLV(B, 15) < 15, CROSS(B, S), index close above prior close and MA5,
  MA5 rising, followed by a 20-session duplicate filter;
- input validation for the exact Shanghai/Shenzhen/Beijing scope, 883957 code,
  source timestamps, counts and optional universe reconciliation;
- a paginated Hithink snapshot normalizer that returns a candidate observation
  but deliberately sets `universeVerified=false` and `indexClose=null`.

Not yet implemented or verified:

- no Hithink API Key has been supplied or tested;
- no live Hithink request has been made from this repository;
- 883957 has not yet been confirmed in the index catalogue;
- the live snapshot aggregator is not connected to a server-side scheduled
  seeder, Redis cache, RPC or dashboard panel;
- no historical 883957 cross-check or strategy backtest has been run;
- no main-force capital-flow integration is available from this external API.

## 7. Required gates before enabling alerts

1. Confirm the account's API Key, capability permission and applicable pricing
   / usage terms in the official account page.
2. Perform a small authenticated request, then test full-market pagination.
3. Confirm the exact 883957 thscode from the index catalogue.
4. Compare the API-derived rise/fall/unchanged counts with the user's
   Tonghuashun 883957 RISECOUNT/FALLCOUNT for at least 10 matching completed
   sessions; investigate every mismatch.
5. Confirm the historical universe, suspended-stock treatment, ex-date logic,
   and data revision policy.
6. Only after these checks may the adapter set `universeVerified=true` and
   join the breadth record with the exact 883957 close.
7. Run fixture tests, typecheck, lint, and a reproducible historical validation
   before enabling production alerts.
