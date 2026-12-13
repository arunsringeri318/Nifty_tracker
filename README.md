<div align="center">
  <img src="assets/nifty-tracker-logo.png" width="220" alt="Nifty Tracker bull and chart logo" />
  <h1>Nifty Tracker</h1>
  <p><strong>Track • Analyze • Invest</strong></p>
</div>

**NSE Stock Tracker v3.1** is a private, installable NSE watchlist, portfolio
tracker, Nifty 50 dashboard, broker recommendation aggregator and IPO tracker.
It is a fixed copy of the original single-file **NSE Stock Tracker v1.1** upload
— the upload itself is kept unchanged as `index.original.html` for reference.

Prices come from NSE's public MCP servers, Nifty 50 analyst targets come from a
third-party aggregator (StockAnalysis.com / S&P Global), broker calls are
aggregated from Trendlyne research reports and Google News brokerage headlines,
and IPO data comes from NSE India, InvestorGain and Chittorgarh:

| Data | Source |
| --- | --- |
| Live quotes | `https://mcp.nseindia.in/cmmkt/mcp` |
| End-of-day / Bhavcopy | `https://mcp.nseindia.in/bhavcopy/cm/mcp` |
| Nifty 50 constituents | `https://archives.nseindia.com/content/indices/ind_nifty50list.csv` |
| Analyst price targets | `https://stockanalysis.com/quote/nse/<symbol>/forecast/` |
| Broker research calls | `https://trendlyne.com/research-reports/` |
| Broker headline calls | Google News RSS (`https://news.google.com/rss/search`) |
| IPO issues & subscription | NSE India `/api/ipo-current-issue`, `/api/all-upcoming-issues`, `/api/ipo-detail` |
| IPO list, GMP & GMP history | InvestorGain `report/ipo/331/ipo/` and `gmp/<slug>/<id>/` |
| IPO company, financials, peers | Chittorgarh IPO detail pages |
| Company name → symbol | NSE `EQUITY_L.csv` |

NSE only allows its own browser origins to call these endpoints, so the app talks
to a small proxy instead of calling NSE directly from the page. StockAnalysis does
not send CORS headers either, so analyst targets are fetched by the same local
server.

## Quick start

```bash
cd nse-stock-tracker
node server.mjs
# open http://127.0.0.1:8787
```

No `npm install` is needed — `server.mjs` has zero dependencies and requires
Node 18 or newer.

The server:

- serves `index.html`, `app.js`, `lib.js`, the manifest, icons and service worker;
- proxies `POST /mcp/live` and `POST /mcp/bhavcopy` to NSE;
- serves cached Nifty 50 data from `GET /api/nifty/constituents`,
  `GET /api/nifty/quotes`, `GET /api/nifty/analysts` and the combined
  `GET /api/nifty` (append `?refresh=1` to bypass the cache);
- serves cached broker recommendations from `GET /api/recommendations`, with
  `GET /api/recommendations/trendlyne` and `GET /api/recommendations/news` for
  individual sources (append `?refresh=1` to bypass the cache);
- serves aggregated IPO data from `GET /api/ipos` and full analysis from
  `GET /api/ipos/:id` (append `?refresh=1` to bypass the cache);
- exposes `GET /api/health` for a quick health check;
- defaults to `127.0.0.1:8787`. Use `PORT` / `HOST` to change it:

```bash
HOST=0.0.0.0 PORT=8080 node server.mjs
```

## Using the app

1. Open the app through `server.mjs` (not by double-clicking `index.html`).
2. Click **Refresh** to pull live quotes for the watchlist.
3. Search any NSE symbol in the top search box, then **Fetch MCP** or
   **+ Watchlist**.
4. Open the **Nifty 50** tab for the full constituent table (see below).
5. Open the **Recommendations** tab for aggregated broker calls and targets.
6. Open the **IPOs** tab for current, upcoming and closed issues, live GMP,
   subscription demand and a transparent score/verdict for each IPO.
7. Open **Settings** to switch data source or proxy mode.
8. Optional: install it as a PWA from the browser's install button. Installation
   and offline caching require `http://localhost` or HTTPS.

The header shows a live **IST clock** (`HH:MM:SS`, ticking every second) next to
the **last successful data refresh** time. The clock is independent of data
loading, so it keeps moving even when the market is closed or a refresh fails.

## Nifty 50 view

The **Nifty 50** tab loads all 50 constituents and shows, for each one:

- **CMP** and day % change from NSE's live MCP quote;
- **52-week high / low** from the same quote;
- **% below 52-week high**, calculated as `(high52 − CMP) / high52`;
- **analyst consensus target**, low/high target range, consensus rating, analyst
  count and the date the targets were last updated.

Filters cover search, sector/industry, consensus rating, distance from the 52-week
high, and implied upside. The table can be sorted from the column headers or the
sort dropdown. Each row can open the stock's detail card or add it to the
watchlist; symbols already in the watchlist show a check mark.

Summary tiles above the table show advancers/decliners, the median analyst upside
and the average distance below the 52-week high. The last-known snapshot is kept
in `localStorage` so the table still renders offline.

### Nifty 50 data freshness and sources

| Data | Source | Refresh behaviour |
| --- | --- | --- |
| Constituents | NSE Indices `ind_nifty50list.csv` | Cached 12 hours, embedded 50-stock fallback |
| Quotes / 52-week range | NSE MCP `cm_get_stock_quote` | Cached 3 minutes server-side; client reuses for 3 minutes |
| Analyst targets | StockAnalysis.com (S&P Global Market Intelligence / TipRanks) | Cached 4 hours; consensus updates hourly to every three days |

The server fetches symbols with a concurrency limit, keeps partial results and
serves the previous snapshot if a refresh fails. The browser falls back to
per-symbol MCP quotes if the `/api/nifty` endpoints are unavailable, but analyst
targets require `server.mjs` because StockAnalysis blocks direct browser requests.

> **Disclaimer:** analyst price targets and ratings are third-party estimates,
> not NSE data and not investment advice. Targets can be stale or unavailable for
> some symbols, and NSE quotes may be delayed during market hours.

## Stock recommendations view

The **Recommendations** tab aggregates recent broker calls from two places:

1. **Trendlyne research reports** — structured rows with report date, stock,
   broker, published LTP, target, implied upside and rating, plus a link to the
   original report.
2. **Google News RSS brokerage headlines** — calls for brokers that are not
   consistently listed on Trendlyne (Jefferies, Morgan Stanley, 5paisa, Angel One,
   Anand Rathi and others). The stock name, target and rating are parsed from
   headline text and the article is linked for verification.

Company names are mapped to NSE symbols with the official `EQUITY_L.csv` list.
The server then tries to merge a current NSE MCP quote for each recommendation
symbol. If a live quote is unavailable, the LTP published with the report is shown
and labelled **report LTP** instead of **live NSE**.

The table supports search (stock, broker, headline), broker, call type
(Buy/Hold/Sell/Other), source, universe (Nifty 50 / watchlist), implied-upside and
sort filters. Rows can open the existing detail card or add the stock to the
watchlist. The last snapshot is cached in `localStorage` for offline viewing.

The recommendations API requires `server.mjs` (or another same-origin deployment of
those endpoints). The included Cloudflare Worker only proxies NSE MCP and does not
serve recommendation data.

### Recommendation freshness and limitations

| Data | Source | Refresh behaviour |
| --- | --- | --- |
| Structured broker calls | Trendlyne research-report pages + Anand Rathi / Motilal Oswal broker pages | Cached 15 minutes server-side; up to 250 calls |
| Broker headline calls | Google News RSS searches per broker | Cached 30 minutes server-side |
| Combined response | Local aggregation | Cached 5 minutes; live NSE quotes cached 3 minutes |
| Company/symbol mapping | NSE `EQUITY_L.csv` | Cached 24 hours, embedded symbol fallback |

Limitations to keep in mind:

- Jefferies, Morgan Stanley and 5paisa do not publish a unified public
  recommendation API. Their calls in this app are **headline-derived** and may be
  incomplete; always open the linked article.
- Trendlyne only lists reports that brokers publish publicly, so coverage is not
  exhaustive and some reports have no target price.
- Headline parsing can misread unusual wording. Rows without a clear stock name,
  broker and numeric target are dropped rather than guessed.
- Recommendation CMP, upside and ratings are third-party opinions, not NSE data
  and **not investment advice**. Verify every call at the source link.

> **Disclaimer:** broker targets and ratings are the analysts' views, not
> recommendations from this app. They can be stale, revised or withdrawn without
> notice, and live prices may be delayed during market hours.

## IPO tracker

The **IPOs** tab combines three public sources and separates facts from opinion:

| Data | Provider | Caching |
| --- | --- | --- |
| Issue dates, price band, lot, issue size, symbol, category subscription | NSE India | 10 min list / 30 min detail |
| Current GMP, GMP % and GMP history | InvestorGain | 10 min list / 30 min detail |
| Company profile, financials, peers, registrar, lead managers, promoters | Chittorgarh | 30 min detail |

The list view has **Current**, **Upcoming** and **Closed / Listed** sub-tabs,
summary cards (open, upcoming, highest GMP, highest subscription, APPLY, AVOID),
search, type/sort filters, a 16-column table on desktop and compact cards on
phones. Selecting an issue opens a detail dialog with:

- issue dates, price band, lot size, minimum investment, fresh issue / OFS,
  market cap, registrar, lead managers and promoters;
- 3–4 years of annual financials (revenue, EBITDA, PAT, net worth, borrowings);
- P/E and P/B versus listed peers;
- GMP history chart with source timestamps;
- QIB / NII / Retail / Employee / Overall subscription bars;
- the score, verdict, category breakdown, positives, negatives and risks.

### How the score works

`scoreIpo()` in `lib.js` produces a 0–100 score from weighted categories:

| Category | Max points |
| --- | ---: |
| Financial performance (growth, margin, debt) | 25 |
| Company fundamentals (profitability, net worth) | 20 |
| Valuation (P/E vs peer median) | 20 |
| Industry outlook (peer listing gains) | 10 |
| Subscription demand (overall + QIB) | 10 |
| GMP trend | 10 |
| Promoter & management disclosure | 5 |

The score is normalised against the categories that actually have data, so a
half-empty record is not automatically penalised to zero. It is flagged
**LOW CONFIDENCE** when less than 60% of the weight is available. The default
verdicts are **APPLY** at 75+, **NEUTRAL** at 50–74 and **AVOID** below 50. APPLY
also requires published financial statements and at least 60% of the score
weight; without them the verdict is capped at NEUTRAL. GMP is capped at 10 points
and can never turn an otherwise weak issue into APPLY on its own. The defaults
live in `IPO_SCORE_THRESHOLDS` in `lib.js`, and `scoreIpo()` accepts a
`thresholds` input if a deployment wants different cut-offs.

> **GMP warning:** grey-market premium is unofficial, thin and speculative. It is
> not a guarantee of listing gains. Missing GMP, lot, subscription or financial
> values are shown as **—** or **N/A** rather than being invented. Verify every
> figure at the linked source before applying.

The recommendation table can be filtered by verdict, minimum GMP, minimum
subscription and minimum score. Scores for current/upcoming issues are loaded in
the background with a small concurrency limit and cached in the browser; the
scheduled snapshot workflow precomputes them for GitHub Pages.

### Data source modes

- **NSE MCP** (default) — live quotes first, then the Bhavcopy endpoint as a
  fallback. Each stock keeps the source that produced its price.
- **Manual Entry** — no network calls; prices are whatever you type.

### Proxy modes

- **Built-in Local Proxy** — uses `/mcp/live` on the same origin. This is the
  easiest mode and works with `node server.mjs`.
- **Custom Worker / Proxy URL** — point it at the included Cloudflare Worker (or
  any proxy that accepts `?url=<encoded NSE URL>` and forwards POST requests).
- **Direct Browser Call** — no proxy. Useful only in unusual environments; NSE
  will normally reject it with a CORS error.

> **GitHub Pages / Netlify / Vercel note:** these are static hosts, so
> `/mcp/live` returns **HTTP 405** — they cannot run `server.mjs`. The app
> detects this and recommends a worker. Deploy `worker.js` (below), then choose
> **Custom Worker / Proxy URL**. Live prices, Nifty 50 quotes/analyst targets and
> recommendations all need that proxy; the watchlist, manual entries, theming and
> offline cache still work without live data.

## Deploying the proxy to Cloudflare Workers

`worker.js` is a ready-to-deploy Worker. It only forwards to the two NSE MCP
endpoints above, so it is not an open proxy.

1. Create a Worker in the Cloudflare dashboard.
2. Paste the contents of `worker.js`.
3. Deploy, then copy the Worker URL (for example
   `https://nse-proxy.example.workers.dev`).
4. In the app: **Settings → Proxy mode → Custom Worker / Proxy URL**, paste the
   URL and save.
5. Click **Test Connection**. A successful test shows a RELIANCE price.

You can host the static files (HTML/JS/icons) anywhere; only the proxy needs to
be reachable by the browser.

## Static hosting / GitHub Pages

GitHub Pages cannot run `server.mjs`, so the hosted app reads generated JSON
snapshots instead of `/api/nifty`, `/api/recommendations` and `/api/ipos`:

- `data/nifty.json` — Nifty 50 constituents, quotes and analyst targets
- `data/quotes.json` — Nifty 500 quote snapshot (also used for watchlist CMPs)
- `data/recommendations.json` — Trendlyne + broker-headline recommendations
- `data/ipos.json` — IPO list plus precomputed analyses for current/upcoming issues

Generate them locally with `npm run snapshot`. The
`.github/workflows/refresh-data.yml` workflow rebuilds them every 30 minutes
during market hours and deploys the site through GitHub Pages artifacts, so the
repository history is not bloated by data commits. If Trendlyne blocks the
scheduled runner (HTTP 405), the last successful Trendlyne calls are merged with
the fresh news headlines. If an IPO provider blocks the runner, the last
successful IPO analysis is kept and marked stale.

On a static host the source pill reads **NSE MCP • Static snapshot** and the
tables disclose the snapshot time. Live watchlist quotes and instant refreshes
still require the Cloudflare Worker proxy (above) or a local `node server.mjs`.

## What changed in v3.1

- **New IPO Tracker tab.** Current, upcoming and closed/listed issues aggregating
  NSE India, InvestorGain (GMP + history) and Chittorgarh (company, financials,
  peers, registrar, lead managers).
- **Transparent 0–100 score.** Weighted categories, configurable 75/50
  thresholds, LOW CONFIDENCE flag when critical data is missing, and explicit
  positives, negatives and risks. GMP is capped at 10 points and never decides a
  verdict by itself.
- **Full IPO analysis dialog.** Issue details, annual financial tables, P/E and
  P/B versus peers, GMP history chart, category subscription bars and source
  attribution with timestamps.
- **Recommendation table + filters.** APPLY / NEUTRAL / AVOID pills and minimum
  GMP, subscription and score filters. Summary cards count APPLY and AVOID.
- **Open anything with one tap.** Each summary tile opens a filtered IPO list;
  any list row, mobile card or recommendation row opens the full analysis dialog.
  GMP values use one bold green style everywhere for quick scanning.
- **Static-host support.** `data/ipos.json` stores the list and precomputed
  analyses; `scripts/build-snapshots.mjs` refreshes it during scheduled deploys,
  keeping the last successful analysis when a provider is unavailable.

## What changed in v3.0

- **Bright modern redesign.** Deep royal-blue header and navigation, colourful
  green/orange/purple/teal/red dashboard cards with solid colour headers and
  circular tinted icons, solid-blue active tabs and view toggles, tinted filter
  pills, refreshed search card, modals, footer and empty states.
- **Compact, readable tiles.** Tile text wraps and scales instead of being
  clipped; prices stay legible at three tiles per row on phones.
- **Single-line tabs.** Watchlist / Nifty 50 / Recommendations / IPOs always stay
  on one row, shrinking their labels, icons and count badges on narrow screens.
- **Same behaviour.** No changes to the data logic, MCP integration, PWA or
  stored watchlist format; the redesign is CSS and component styling only.

## What changed in v2.3

- **Works on GitHub Pages without a server.** Generated `data/*.json` snapshots
  feed the Nifty 50, Recommendations and watchlist views; `/api/*` and `/mcp/*`
  are no longer called from static hosting.
- **Scheduled refresh workflow.** GitHub Actions rebuilds the snapshots during
  market hours and deploys the site, with parser tests before every deploy.
- **Clearer static-host states.** The source pill shows *Static snapshot*, and
  missing snapshots show a snapshot-specific message rather than HTTP 404/405.
- **No more raw 405 HTML.** Proxy errors explain that static hosts cannot run
  `server.mjs` and point to the Custom Worker option.

## What changed in v2.2

- **New Recommendations tab.** Aggregates Trendlyne research reports and Google
  News brokerage headlines into one filterable, sortable table with CMP, target,
  implied upside, broker/analyst, rating, report date and source links.
- **Live CMP enrichment.** The server merges current NSE MCP quotes for
  recommendation symbols and falls back to the report LTP, labelled accordingly.
- **Broker and company mapping.** NSE `EQUITY_L.csv` maps headline company names
  to symbols; broker names are canonicalised (for example Angel Broking → Angel
  One, ICICI Securities Limited → ICICI Securities).
- **Live IST clock.** The header now has a ticking `HH:MM:SS` IST clock while the
  existing "Updated" value continues to show the last successful data refresh.
- **High-fidelity dropdowns.** Every native `<select>` is progressively enhanced
  into a themed, searchable, keyboard-accessible listbox with a check-marked
  selection, group headings and viewport-aware placement. The native control is
  retained for forms and accessibility.
- **New API.** `/api/recommendations`, `/api/recommendations/trendlyne` and
  `/api/recommendations/news`, each with TTL caching, stale fallback and
  `?refresh=1` support.
- **Expanded tests.** Parser coverage for Trendlyne rows, Google News RSS,
  headline calls, broker canonicalisation and equity-name mapping.

## What changed in v2.1

- **New Nifty 50 tab.** A filterable, sortable table of all 50 constituents with
  CMP, day change, 52-week high/low, distance below the 52-week high, analyst
  target/range, consensus rating and target date.
- **Server-side Nifty aggregation.** New `/api/nifty/*` endpoints fetch the
  official constituent CSV, NSE MCP quotes and StockAnalysis forecasts, with
  in-memory caching, in-flight deduplication, concurrency limits and stale
  fallback for partial outages.
- **Analyst targets with attribution.** Targets and ratings are labelled
  StockAnalysis.com / S&P Global and include the date they were last updated.
- **Nifty actions.** Rows can open the existing detail modal or add the symbol to
  the watchlist; the last snapshot is cached locally for offline viewing.
- **Service worker excludes `/api/`.** Nifty data is always fetched fresh and is
  never served from the app-shell cache.
- **Expanded tests.** New coverage for constituent CSV parsing, SvelteKit
  `__data.json` decoding, HTML forecast parsing, Nifty maths and URL building.

## What changed from v1.1

- **Live data actually works.** The v1.1 parser could not read the real
  `cm_get_stock_quote` response (`{ stock: { lastTradedPrice, ... } }`), and its
  auto-relay proxies were dead (`corsproxy.io` returned 403, `codetabs` 521).
  The new parser handles the real nested shape, Bhavcopy scalars,
  `get_price_performance`, SSE and JSON-RPC errors.
- **Real PWA.** Replaced the invalid blob manifest with
  `manifest.webmanifest`, PNG icons and a service-worker offline shell.
- **Safer imports.** JSON/CSV imports are validated and sanitized, reject
  malformed symbols, cap field lengths, deduplicate, and show a merge/replace
  choice instead of silently destroying the watchlist.
- **Correct CSV.** Quoted commas, quotes and newlines now round-trip.
- **No stored XSS.** User-controlled values are escaped in generated HTML and
  inline `onclick` handlers were replaced with a single delegated listener.
- **Resilient MCP client.** Adds request timeouts/abort, one shared
  initialize/tools-list per endpoint, session reuse, a 60 s quote cache,
  concurrency-limited refresh, and live → Bhavcopy fallback.
- **Correct state.** Filter, search, sort, view and theme persist; summary
  totals flag incomplete holdings instead of silently under-counting; dates use
  IST rather than UTC.
- **Migration.** Existing v1.1 data in `localStorage` under
  `nse_stock_tracker_v1.1_master` is read and upgraded to
  `nse_stock_tracker_v2` on first run. A corrupt saved state is backed up rather
  than crashing the app.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App shell / initial UI |
| `app.js` | State, MCP client, rendering and UI logic |
| `lib.js` | Pure helpers: parsing, validation, CSV, portfolio maths, Nifty/analyst/IPO parsing and scoring |
| `server.mjs` | Dependency-free static server + NSE MCP proxy + Nifty/Recommendations/IPO APIs |
| `worker.js` | Cloudflare Worker version of the proxy |
| `manifest.webmanifest` | PWA manifest |
| `sw.js` | Offline app-shell / asset cache |
| `icons/` | App icons, favicons and maskable icon |
| `assets/` | README logo and GitHub social preview banner |
| `tests/parser.test.mjs` | Parser, import, CSV, metrics and Nifty tests |
| `tests/ipo.test.mjs` | IPO parsers, listing estimate, status and scoring-threshold tests |
| `index.original.html` | Untouched v1.1 upload, for reference |

## Branding

All artwork derives from one master logo so GitHub, the PWA home screen and the
browser tab stay in sync.

| Asset | File | Used for |
| --- | --- | --- |
| Logo | `assets/nifty-tracker-logo.png` | README header and promotions |
| Social preview | `assets/social-preview.png` | GitHub repository social preview (1280 × 640) |
| PWA icons | `icons/icon-192.png`, `icons/icon-512.png` | Installable app / home screen |
| Maskable icon | `icons/icon-maskable-512.png` | Android adaptive icon |
| Apple touch icon | `icons/apple-touch-icon.png` | iOS home screen |
| Favicon | `icons/favicon.svg`, `icons/favicon-32.png` | Browser tab |

Upload `assets/social-preview.png` in **GitHub → Settings → Social preview** to
control how the repository is shared.

## Tests

```bash
npm test
# or: node --test tests/ipo.test.mjs tests/parser.test.mjs
```

The tests cover the real live-quote shape, Bhavcopy scalar and performance
responses, symbol matching, SSE/JSON-RPC errors, import sanitization and
duplicate handling, CSV quoting, portfolio metrics, search, Nifty constituent
CSV parsing, StockAnalysis `__data.json` decoding, forecast HTML parsing, Nifty
metric calculations, plus IPO money/date/GMP parsing, NSE subscription rows, GMP
history, status classification, listing estimates and score thresholds
(APPLY/NEUTRAL/AVOID, low-confidence and GMP-only safeguards).

## Security and privacy

- All watchlist data stays in this browser's `localStorage`.
- No API keys or server secrets are used or stored.
- The local proxy binds to `127.0.0.1` by default. If you expose it publicly,
  remember it forwards to NSE and StockAnalysis and can still be used by anyone
  who can reach it.
- The Worker whitelist accepts only the two NSE MCP URLs. The Nifty 50 endpoints
  are served only by the local Node server, not by the Worker.
- Your watchlist is never sent to NSE or StockAnalysis. The Nifty tab sends only
  public symbol names to fetch quotes and analyst targets.
- Imported files are size-limited (5 MB) and every field is validated before it
  is written or rendered.

## Known limitations

- NSE's MCP servers are unofficial/public and can change, rate-limit, or be
  unavailable. The UI reports failures and keeps the last cached prices.
- Analyst targets come from StockAnalysis.com (S&P Global / TipRanks), not NSE.
  They may be delayed, missing for some symbols, or change without notice.
- The Nifty 50 CSV is official but its constituent list changes periodically; the
  app caches it for 12 hours and falls back to an embedded list.
- Exchange holidays are not detected; the market badge only knows weekdays and
  09:15–15:30 IST.
- A few symbols differ between NSE's live and Bhavcopy datasets. The app falls
  back per stock and records the source, so one unavailable symbol does not stop
  the whole refresh.
- Live data requires the proxy. Opening `index.html` directly gives you the UI
  and saved data, but not live quotes.
- IPO data comes from public NSE, InvestorGain and Chittorgarh pages that may
  change or block automated requests. GMP is speculative and unofficial; the app
  never fills a missing GMP, lot size or financial value.
- IPO scores are a rules-based aid, not investment advice. They use disclosed
  financials and peer data and will be wrong when the underlying sources are
  stale, incomplete or restated.
- The IPO tab loads company analyses in the background, so scores can take a few
  seconds to appear on a local server. Static hosting uses precomputed analyses
  from the last scheduled snapshot.
