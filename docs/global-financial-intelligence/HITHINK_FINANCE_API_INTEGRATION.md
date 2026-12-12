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

- the official `Hithink-Tech-Org/Financial-API` repository is pinned as a Git
  submodule at `integrations/hithink-finance-api`, commit
  `850d0e70d592163a0e2a1b62347a75214f2a11f8`;
- a server-side REST client sends `HITHINK_FINANCE_API_KEY` only in the
  `X-api-key` header; the key is never exposed to browser code;
- an opt-in market-backup seeder collects the limit-up, limit-down, limit-break,
  limit-up ladder, limit-up statistics, hot-stock list, abnormal-monitor list,
  and special/industry/concept index catalogues;
- the seeder resolves 883957 only from the official `tszs` index catalogue and
  requests its snapshot only when one exact matching `thscode` is found;
- the new MarketService RPC reads the cached payload, and the Markets panel now
  displays A-share short-term sentiment, ladder samples, hot stocks, limit-up
  reason frequency, promotion statistics and 883957 mapping status;
- the seeder is registered in `scripts/seed-bundle-market-backup.mjs` as a
  two-hour member, and its exact runtime dependency closure is included in
  `scripts/railway-services.json`; the existing Railway bundle service is reused
  rather than creating another service;
- refresh remains opt-in: the script makes no upstream calls until both
  `HITHINK_FINANCE_ENABLED=true` and a server-side `HITHINK_FINANCE_API_KEY` are
  configured. The pool endpoints request one page of up to 200 rows and mark
  the result partial when the source reports more pages;
- the strict 883957 V2 daily signal engine and its source-validation tests remain
  separate from this sentiment panel.

Not yet implemented or verified:

- no Hithink API Key has been supplied or tested, so the Hithink member
  remains gated and no live payload will be published until the server
  environment is configured;
- no live Hithink request has been made from this repository;
- the exact 883957 `thscode` has not yet been confirmed by a live catalogue
  response;
- industry and concept catalogues are collected as reference data, but live
  sector-index quote ranking / sustained-mainline classification is not yet
  wired into the panel;
- the full-market snapshot paginator is covered by fixtures but is not enabled
  in the scheduled seeder. Its request volume and exact equivalence with the
  883957 universe must be checked before it can be used for breadth;
- no historical 883957 cross-check or strategy backtest has been run;
- no main-force capital-flow integration is available from this external API.

## 7. Required gates before enabling alerts

1. Confirm the account's API Key, capability permission and applicable pricing
   / usage terms in the official account page. The public repository does not
   establish a free quota or a redistribution licence.
2. On the existing market-backup Railway service, set
   `HITHINK_FINANCE_API_KEY` and `HITHINK_FINANCE_ENABLED=true` only after
   reviewing the expected request cadence (about 10-11 requests per refresh,
   every two hours). The `HITHINK_FINANCE_ENABLED=true` flag must also be
   visible to the World Monitor API/web service (set it project-wide or on
   that service too), because `/api/health` and `/api/seed-health` read the
   flag in the API process. Keep the API Key on the seeder service only; the
   API/web service does not need the key.
3. Perform a small authenticated request and verify each enabled endpoint's
   permission and source timestamp.
4. Confirm the exact 883957 thscode from the official index catalogue.
5. Before enabling full-market breadth, compare API-derived rise/fall/unchanged
   counts with Tonghuashun 883957 RISECOUNT/FALLCOUNT for at least 10 matching
   completed sessions; investigate every mismatch.
6. Confirm the historical universe, suspended-stock treatment, ex-date logic,
   and data revision policy.
7. Only after these checks may the breadth adapter set `universeVerified=true`
   and join the breadth record with the exact 883957 close.
8. Run fixture tests, typecheck, lint, and reproducible historical validation
   before enabling production alerts.
