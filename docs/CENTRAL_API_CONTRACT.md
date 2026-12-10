# Central API: frontend contract

The frontend calls these read-only GET endpoints on central at `http://localhost:8000` (`http://central:8000` from inside docker compose). In the browser they live under `/api` on the frontend's own origin: the frontend container's nginx and the Vite dev server forward `/api/...` to central. Every response is JSON.

## Endpoints

| Method & path | Query params | Returns |
| --- | --- | --- |
| `GET /companies/search` | `q` = name or ticker, 1 to 64 characters; `limit` = 1 to 20 (default 8) | CompanySearchResults |
| `GET /companies/{ticker}` | none | Company |
| `GET /companies/{ticker}/overview` | none | Overview |
| `GET /companies/{ticker}/prices` | `range` = `1W`, `1M`, `1Y` or `5Y` (default `1M`) | PricesResponse |
| `GET /companies/{ticker}/news` | `limit` = 1 to 20 (default 5) | NewsResponse |
| `GET /companies/{ticker}/insights` | none | CompanyInsightsResponse |
| `GET /health` | none | `{"status": "ok"}` |

Tickers are forgiving: `aapl`, `AAPL`, `$AAPL` and `brk.b` (becomes `BRK-B`) all work. Anything that is not 1 to 10 letters, digits or dashes returns 422.

## Types (TypeScript)

```ts
interface Company {
  ticker: string;                     // e.g. "AAPL", "BRK-B"
  name: string;                       // e.g. "Apple Inc."
  exchange: "NYSE" | "NASDAQ";
}
interface CompanySearchResults {
  query: string;                      // the search text as received
  results: Company[];                 // best match first; [] when nothing matches
}
interface Overview {
  ticker: string;
  name: string;
  exchange: string | null;
  price: number;                      // USD
  change_1d_pct: number | null;       // percent, 1.2 means +1.2%
  change_1w_pct: number | null;
  market_cap: number | null;          // integer, USD
  pe_ratio: number | null;
  eps: number | null;
  revenue_growth_pct: number | null;  // percent
  industry: string | null;
  logo: string | null;                // http(s) URL
  website: string | null;             // http(s) URL
  open_price: number | null;          // USD
  day_high: number | null;            // USD
  day_low: number | null;             // USD
  week_52_high: number | null;        // USD
  week_52_low: number | null;         // USD
  beta: number | null;
  dividend_yield_pct: number | null;  // percent, 0.55 means 0.55%
  gross_margin_pct: number | null;    // percent
  net_margin_pct: number | null;      // percent
  roe_pct: number | null;             // percent
  debt_to_equity: number | null;
  last_updated: string;               // ISO 8601 UTC
}
interface PricesResponse {
  ticker: string;
  range: "1W" | "1M" | "1Y" | "5Y";
  points: { date: string; close: number }[];  // oldest first, date = YYYY-MM-DD
  last_updated: string;
}
interface NewsResponse {
  ticker: string;
  articles: {
    headline: string;
    publisher: string | null;
    published_at: string | null;
    url: string;
    summary: string | null;
  }[];                                // newest first
  last_updated: string;
}
interface AnalystConsensus {
  period: string;                     // YYYY-MM-DD (latest period)
  strong_buy: number;
  buy: number;
  hold: number;
  sell: number;
  strong_sell: number;
}
interface EarningsQuarter {
  period: string;                     // YYYY-MM-DD
  quarter: number | null;
  year: number | null;
  actual: number | null;              // EPS actual
  estimate: number | null;            // EPS estimate
  surprise_pct: number | null;        // percent
}
interface CompanyInsightsResponse {
  ticker: string;
  peers: string[];                    // up to 6 normalized peer tickers
  recommendations: AnalystConsensus | null;
  earnings: EarningsQuarter[];        // up to 4 quarters, newest first
  last_updated: string;               // ISO 8601 UTC
}
```

Fields typed `| null` can be null, so render a dash. Point counts are about 5 (1W), 21 (1M), 52 (1Y, weekly) and 260 (5Y, weekly).

## Sample responses

`GET /companies/search?q=apple&limit=2`

```json
{"query":"apple","results":[{"ticker":"AAPL","name":"Apple Inc.","exchange":"NASDAQ"},{"ticker":"APLE","name":"Apple Hospitality REIT, Inc.","exchange":"NYSE"}]}
```

`GET /companies/AAPL/overview`

```json
{"ticker":"AAPL","name":"Apple Inc","exchange":"NASDAQ","price":231.45,"change_1d_pct":1.2,"change_1w_pct":-0.8,"market_cap":3400000000000,"pe_ratio":34.8,"eps":6.65,"revenue_growth_pct":6.1,"industry":"Technology","logo":"https://static2.finnhub.io/file/publicdatany/finnhubimage/stock_logo/AAPL.png","website":"https://www.apple.com/","open_price":230.1,"day_high":233.25,"day_low":229.5,"week_52_high":260.1,"week_52_low":164.08,"beta":1.24,"dividend_yield_pct":0.44,"gross_margin_pct":46.21,"net_margin_pct":24.3,"roe_pct":157.41,"debt_to_equity":1.52,"last_updated":"2026-11-05T21:21:13.751484Z"}
```

`GET /companies/AAPL/prices?range=1W`

```json
{"ticker":"AAPL","range":"1W","points":[{"date":"2026-10-30","close":228.1},{"date":"2026-10-31","close":229.7}],"last_updated":"2026-11-05T21:21:14.102331Z"}
```

`GET /companies/AAPL/news?limit=1`

```json
{"ticker":"AAPL","articles":[{"headline":"Apple unveils new chip","publisher":"Reuters","published_at":"2026-11-05T14:30:00Z","url":"https://example.com/story","summary":"Short summary text."}],"last_updated":"2026-11-05T21:21:14.4Z"}
```

`GET /companies/AAPL/insights`

```json
{"ticker":"AAPL","peers":["DELL","HPQ","SMCI","WDC","NTAP","PSTG"],"recommendations":{"period":"2026-10-01","strong_buy":14,"buy":21,"hold":7,"sell":1,"strong_sell":0},"earnings":[{"period":"2026-09-30","quarter":3,"year":2026,"actual":1.85,"estimate":1.77,"surprise_pct":4.52}],"last_updated":"2026-11-05T21:21:14.8Z"}
```

Values are illustrative; the shapes are exactly what central returns.

## Errors

All errors are `{"detail": ...}` with a status code.

| Status | Body | Meaning |
| --- | --- | --- |
| 404 | `{"detail":"No data for that ticker."}` | Unknown ticker, show "not found" |
| 404 | `{"detail":"No company found for that ticker."}` | `GET /companies/{ticker}` for a ticker not listed on NYSE or NASDAQ |
| 422 | `{"detail":"Not a valid ticker."}` | Malformed ticker |
| 422 | FastAPI list-style `detail` | Bad `range` or `limit` |
| 502 | `{"detail":"Market data is temporarily unavailable."}` | Upstream down and nothing cached, offer retry |

## Sample queries

```bash
curl http://localhost:8000/companies/AAPL/overview
curl "http://localhost:8000/companies/AAPL/prices?range=1Y"
curl "http://localhost:8000/companies/AAPL/news?limit=10"
curl http://localhost:8000/companies/AAPL/insights
curl -i http://localhost:8000/companies/AAPL/overview   # shows the X-Cache header
```

```ts
const BASE = "http://localhost:8000";

async function api<T>(path: string): Promise<T> {
  const r = await fetch(`${BASE}${path}`);
  if (!r.ok) throw new Error((await r.json()).detail ?? r.statusText);
  return r.json();
}

const [overview, prices, news, insights] = await Promise.all([
  api<Overview>("/companies/AAPL/overview"),
  api<PricesResponse>("/companies/AAPL/prices?range=1M"),
  api<NewsResponse>("/companies/AAPL/news?limit=5"),
  api<CompanyInsightsResponse>("/companies/AAPL/insights"),
]);
```

## Things to know

- Every response has an `X-Cache` header: `HIT` (from the database), `MISS` (just fetched) or `STALE` (old data served because the refresh failed).
- `last_updated` is when the data was fetched, not when the market moved. Data is refreshed after 15 min (overview, prices), 1 hour (news) or 24 hours (insights).
- News `publisher` is the outlet that wrote the story and `url` links straight to it. If the backend could not find the outlet, the article says `"Yahoo"` (the aggregator it came through) and links through Finnhub instead; it still opens the story.
- The first request for a new ticker is slow because central calls the scraper. Use a client timeout of 30 s or more and fire the requests in parallel.
- Searching a ticker makes the backend keep it fresh for a week, so repeat visits are fast.
- CORS is off by default, because the frontend's nginx and the Vite dev server forward `/api` on the frontend's own origin. A browser app on another origin needs `TICKERLENS_CORS_ORIGINS` set on central (a comma-separated list such as `https://app.example`); central then allows `GET` from those origins and lets them read `X-Cache`.
- Search and company lookup use a bundled list of about 5,600 NYSE and NASDAQ companies (`central_api/app/data/companies.csv`), so they never call the scraper. Refresh the list with `python scripts/build_company_list.py` from `central_api/`.
- Search ranks an exact ticker first, then ticker prefixes, then names that start with the query, then names containing a word that starts with it. A query with no matches returns `200` with an empty `results` list.
