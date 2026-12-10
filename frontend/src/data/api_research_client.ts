/**
 * @fileoverview A ResearchClient backed by the central API.
 *
 * The endpoints and their JSON shapes are documented in
 * `docs/CENTRAL_API_CONTRACT.md`. The API speaks snake_case and percentages
 * (1.2 means +1.2%); this client turns that into the camelCase fractions the
 * pages use, and treats a missing figure as absent rather than zero.
 */

import type {
  AnalystConsensus,
  ChartRange,
  Company,
  CompanyInsights,
  EarningsQuarter,
  Exchange,
  NewsArticle,
  NewsSummary,
  Overview,
  PricePoint,
  ResearchClient,
} from './research';

/** The API answered with an unexpected status or body. */
export class ApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type FetchFunction = (input: string, init?: RequestInit) => Promise<Response>;

const EXCHANGES: readonly Exchange[] = ['NYSE', 'NASDAQ'];

/** How many articles to ask for: enough for the news list and the summary. */
export const NEWS_ARTICLE_LIMIT = 10;

/**
 * The first request for a company can wait on the data providers, which the
 * API allows up to 30 seconds; give up a little after that.
 */
const REQUEST_TIMEOUT_MS = 45_000;

/** Calls the central API for everything the company page shows. */
export class ApiResearchClient implements ResearchClient {
  readonly usesSampleData = false;

  private readonly baseUrl: string;
  private readonly fetchJson: FetchFunction;

  /**
   * @param baseUrl Where the API is, for example `/api` behind the
   *     frontend's own server or http://localhost:8000.
   * @param fetchFunction Replaces `fetch` in tests.
   */
  constructor(
    baseUrl: string,
    fetchFunction: FetchFunction = (input, init) => fetch(input, init),
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetchJson = fetchFunction;
  }

  async searchCompanies(query: string): Promise<Company[]> {
    const trimmed = query.trim();
    if (trimmed === '') {
      return [];
    }
    const body = await this.get(
      `/companies/search?q=${encodeURIComponent(trimmed.slice(0, 64))}`,
    );
    if (!isRecord(body) || !Array.isArray(body['results'])) {
      throw new ApiError('Search response has no results list');
    }
    return body['results'].map(parseCompany);
  }

  async getCompany(ticker: string): Promise<Company | undefined> {
    const body = await this.get(companyPath(ticker), {allowNotFound: true});
    return body === undefined ? undefined : parseCompany(body);
  }

  async getOverview(ticker: string): Promise<Overview | undefined> {
    const response = await this.request(`${companyPath(ticker)}/overview`, {
      allowNotFound: true,
    });
    if (response === undefined) {
      return undefined;
    }
    const overview = parseOverview(response.body);
    // When the data providers cannot be reached, the API sends the last copy
    // it saved and marks it STALE (docs/CENTRAL_API_CONTRACT.md).
    return response.cache === 'STALE' ? {...overview, stale: true} : overview;
  }

  async getPriceHistory(
    ticker: string,
    range: ChartRange,
  ): Promise<PricePoint[]> {
    const body = await this.get(
      `${companyPath(ticker)}/prices?range=${encodeURIComponent(range)}`,
      {allowNotFound: true},
    );
    return body === undefined ? [] : parsePrices(body);
  }

  async getNews(ticker: string): Promise<NewsArticle[]> {
    const body = await this.get(
      `${companyPath(ticker)}/news?limit=${NEWS_ARTICLE_LIMIT}`,
      {allowNotFound: true},
    );
    return body === undefined ? [] : parseNews(body);
  }

  /**
   * The API has no AI service yet, so it never has a summary: the company
   * page asks the reader's own AI to write one from the news instead.
   */
  getNewsSummary(): Promise<NewsSummary | undefined> {
    return Promise.resolve(undefined);
  }

  /**
   * Loads optional peers, analyst ratings and quarterly earnings. Returns
   * undefined when the endpoint is missing or fails so the UI degrades cleanly.
   */
  async getInsights(ticker: string): Promise<CompanyInsights | undefined> {
    try {
      const body = await this.get(`${companyPath(ticker)}/insights`, {
        allowNotFound: true,
      });
      return body === undefined ? undefined : parseInsights(body, ticker);
    } catch {
      return undefined;
    }
  }

  /** GETs `path` and returns the parsed JSON, or undefined for an allowed 404. */
  private async get(
    path: string,
    options: {allowNotFound?: boolean} = {},
  ): Promise<unknown> {
    const response = await this.request(path, options);
    return response?.body;
  }

  /**
   * GETs `path` and returns the parsed JSON with the API's `X-Cache` header
   * (HIT, MISS or STALE), or undefined for an allowed 404.
   */
  private async request(
    path: string,
    options: {allowNotFound?: boolean} = {},
  ): Promise<{body: unknown; cache: string | null} | undefined> {
    const response = await this.fetchJson(`${this.baseUrl}${path}`, {
      headers: {Accept: 'application/json'},
      signal: timeoutSignal(),
    });
    if (response.status === 404 && options.allowNotFound) {
      return undefined;
    }
    if (!response.ok) {
      throw new ApiError(
        `GET ${path} failed with status ${response.status}`,
        response.status,
      );
    }
    const body: unknown = await response.json();
    return {body, cache: response.headers.get('X-Cache')};
  }
}

function companyPath(ticker: string): string {
  return `/companies/${encodeURIComponent(ticker)}`;
}

function timeoutSignal(): AbortSignal | undefined {
  return typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    : undefined;
}

function parseCompany(value: unknown): Company {
  if (
    isRecord(value) &&
    typeof value['ticker'] === 'string' &&
    typeof value['name'] === 'string' &&
    isExchange(value['exchange'])
  ) {
    return {
      ticker: value['ticker'],
      name: value['name'],
      exchange: value['exchange'],
    };
  }
  throw new ApiError('Response is not a company');
}

function parseOverview(value: unknown): Overview {
  if (
    !isRecord(value) ||
    !isFiniteNumber(value['price']) ||
    typeof value['last_updated'] !== 'string'
  ) {
    throw new ApiError('Response is not a company overview');
  }
  const peRatio = optionalNumber(value['pe_ratio']);
  return {
    price: value['price'],
    dayChange: percentToFraction(value['change_1d_pct']),
    weekChange: percentToFraction(value['change_1w_pct']),
    marketCap: optionalNumber(value['market_cap']),
    eps: optionalNumber(value['eps']),
    // A P/E at or below zero says the company lost money; it is not shown.
    peRatio: peRatio !== undefined && peRatio > 0 ? peRatio : undefined,
    revenueGrowth: percentToFraction(value['revenue_growth_pct']),
    industry: optionalText(value['industry']),
    logo: optionalWebUrl(value['logo']),
    website: optionalWebUrl(value['website']),
    openPrice: optionalNumber(value['open_price']),
    dayHigh: optionalNumber(value['day_high']),
    dayLow: optionalNumber(value['day_low']),
    week52High: optionalNumber(value['week_52_high']),
    week52Low: optionalNumber(value['week_52_low']),
    beta: optionalNumber(value['beta']),
    dividendYield: percentToFraction(value['dividend_yield_pct']),
    grossMargin: percentToFraction(value['gross_margin_pct']),
    netMargin: percentToFraction(value['net_margin_pct']),
    roe: percentToFraction(value['roe_pct']),
    debtToEquity: optionalNumber(value['debt_to_equity']),
    asOf: value['last_updated'],
  };
}

function parseInsights(
  value: unknown,
  selfTicker: string,
): CompanyInsights | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const normalizedSelf = selfTicker.trim().toUpperCase();
  const peers: string[] = [];
  if (Array.isArray(value['peers'])) {
    const seen = new Set<string>();
    for (const item of value['peers']) {
      if (typeof item !== 'string') {
        continue;
      }
      const symbol = item.trim().toUpperCase();
      if (symbol === '' || symbol === normalizedSelf || seen.has(symbol)) {
        continue;
      }
      seen.add(symbol);
      peers.push(symbol);
    }
  }
  const recommendations = parseRecommendations(value['recommendations']);
  const earnings = parseEarnings(value['earnings']);
  const asOf = optionalText(value['last_updated']) ?? new Date().toISOString();
  if (peers.length === 0 && !recommendations && earnings.length === 0) {
    return undefined;
  }
  return {peers, recommendations, earnings, asOf};
}

function parseRecommendations(value: unknown): AnalystConsensus | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const period = optionalText(value['period']);
  const strongBuy = optionalNonNegativeNumber(value['strong_buy']);
  const buy = optionalNonNegativeNumber(value['buy']);
  const hold = optionalNonNegativeNumber(value['hold']);
  const sell = optionalNonNegativeNumber(value['sell']);
  const strongSell = optionalNonNegativeNumber(value['strong_sell']);
  if (
    !period ||
    strongBuy === undefined ||
    buy === undefined ||
    hold === undefined ||
    sell === undefined ||
    strongSell === undefined
  ) {
    return undefined;
  }
  const total = strongBuy + buy + hold + sell + strongSell;
  if (total <= 0) {
    return undefined;
  }
  return {period, strongBuy, buy, hold, sell, strongSell};
}

function parseEarnings(value: unknown): EarningsQuarter[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const quarters: EarningsQuarter[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      continue;
    }
    const period = optionalText(item['period']);
    if (!period) {
      continue;
    }
    quarters.push({
      period,
      quarter: optionalNumber(item['quarter']),
      year: optionalNumber(item['year']),
      actual: optionalNumber(item['actual']),
      estimate: optionalNumber(item['estimate']),
      surprisePct: percentToFraction(item['surprise_pct']),
    });
  }
  return quarters;
}

function parsePrices(value: unknown): PricePoint[] {
  if (!isRecord(value) || !Array.isArray(value['points'])) {
    throw new ApiError('Response has no price points');
  }
  return value['points'].map(point => {
    if (
      isRecord(point) &&
      typeof point['date'] === 'string' &&
      isFiniteNumber(point['close'])
    ) {
      return {date: point['date'], close: point['close']};
    }
    throw new ApiError('Response has a malformed price point');
  });
}

function parseNews(value: unknown): NewsArticle[] {
  if (!isRecord(value) || !Array.isArray(value['articles'])) {
    throw new ApiError('Response has no articles list');
  }
  const seen = new Set<string>();
  const articles: NewsArticle[] = [];
  for (const item of value['articles']) {
    if (
      !isRecord(item) ||
      typeof item['headline'] !== 'string' ||
      typeof item['url'] !== 'string' ||
      // Only web links: an article URL ends up in an href.
      !/^https?:\/\//i.test(item['url']) ||
      seen.has(item['url'])
    ) {
      continue;
    }
    seen.add(item['url']);
    articles.push({
      id: item['url'],
      headline: item['headline'],
      publisher: optionalText(item['publisher']) ?? 'Unknown publisher',
      publishedAt: optionalText(item['published_at']),
      url: item['url'],
      summary: optionalText(item['summary']),
    });
  }
  return articles;
}

function percentToFraction(value: unknown): number | undefined {
  const percent = optionalNumber(value);
  return percent === undefined ? undefined : percent / 100;
}

function optionalNumber(value: unknown): number | undefined {
  return isFiniteNumber(value) ? value : undefined;
}

function optionalNonNegativeNumber(value: unknown): number | undefined {
  return isFiniteNumber(value) && value >= 0 ? value : undefined;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : undefined;
}

function optionalWebUrl(value: unknown): string | undefined {
  const url = optionalText(value);
  return url !== undefined && /^https?:\/\//i.test(url) ? url : undefined;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isExchange(value: unknown): value is Exchange {
  return EXCHANGES.some(exchange => exchange === value);
}
