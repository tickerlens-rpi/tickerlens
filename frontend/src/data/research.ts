/**
 * @fileoverview The research data the company page shows, and the client
 * interface it loads that data through.
 *
 * The API client fills these from the central API (see
 * `docs/CENTRAL_API_CONTRACT.md`); keep both sides in step when either
 * changes. A figure the data providers do not have is left out, never zero.
 */

/** Exchanges TickerLens covers in this release. */
export type Exchange = 'NYSE' | 'NASDAQ';

/** A listed company, as shown in search suggestions and page headers. */
export interface Company {
  ticker: string;
  name: string;
  exchange: Exchange;
}

/**
 * Key figures and optional extended financial health & valuation metrics for a
 * company (requirement F2 plus extended overview fields). Only the price is
 * always there; any other figure can be missing for a company.
 */
export interface Overview {
  /** Latest price in US dollars. */
  price: number;
  /** Change since the previous close, as a fraction (0.012 is +1.2%). */
  dayChange?: number;
  /** Change over the last five trading days, as a fraction. */
  weekChange?: number;
  /** Market capitalisation in US dollars. */
  marketCap?: number;
  /** Earnings per share over the past twelve months, in US dollars. */
  eps?: number;
  /** Price-to-earnings ratio; absent when the company lost money. */
  peRatio?: number;
  /** Year-over-year revenue growth, as a fraction. */
  revenueGrowth?: number;
  /** Industry classification, e.g. "Consumer Electronics". */
  industry?: string;
  /** Company logo image URL (http or https only). */
  logo?: string;
  /** Official company website URL (http or https only). */
  website?: string;
  /** Opening price for the latest trading session, in US dollars. */
  openPrice?: number;
  /** Intraday high for the latest trading session, in US dollars. */
  dayHigh?: number;
  /** Intraday low for the latest trading session, in US dollars. */
  dayLow?: number;
  /** Highest closing/trading price over the past 52 weeks, in US dollars. */
  week52High?: number;
  /** Lowest closing/trading price over the past 52 weeks, in US dollars. */
  week52Low?: number;
  /** Volatility relative to the broader market (1.0 matches the market). */
  beta?: number;
  /** Annual dividend yield, as a fraction (0.015 is 1.5%). */
  dividendYield?: number;
  /** Gross profit margin, as a fraction. */
  grossMargin?: number;
  /** Net profit margin, as a fraction. */
  netMargin?: number;
  /** Return on equity, as a fraction. */
  roe?: number;
  /** Total debt divided by shareholders' equity. */
  debtToEquity?: number;
  /** When these figures were last updated, as an ISO 8601 timestamp. */
  asOf: string;
  /**
   * True when the data service could not refresh the figures and sent the
   * last copy it saved instead, so they may be out of date (US-13).
   */
  stale?: boolean;
}

/** Time ranges the simplified price chart offers (requirement F4). */
export const CHART_RANGES = ['1W', '1M', '1Y', '5Y'] as const;

export type ChartRange = (typeof CHART_RANGES)[number];

/** One closing price. */
export interface PricePoint {
  /** Trading day, as YYYY-MM-DD. */
  date: string;
  /** Closing price in US dollars. */
  close: number;
}

/** A news article about a company, linking to the original. */
export interface NewsArticle {
  id: string;
  headline: string;
  publisher: string;
  /** Publication date, as YYYY-MM-DD or an ISO 8601 timestamp, if known. */
  publishedAt?: string;
  url: string;
  /** The provider's short summary of the article, if it has one. */
  summary?: string;
}

/** One plain-language summary bullet and the article it came from (F6, F7). */
export interface SummaryBullet {
  text: string;
  source: NewsArticle;
}

/** AI summary of a company's recent news. */
export interface NewsSummary {
  bullets: SummaryBullet[];
  /** Optional concise strengths highlighted from recent coverage. */
  strengths?: string[];
  /** Optional concise concerns highlighted from recent coverage. */
  concerns?: string[];
  /** When the summary was generated, as an ISO 8601 timestamp. */
  generatedAt: string;
}

/** Distribution of Wall Street analyst ratings for one reporting period. */
export interface AnalystConsensus {
  period: string;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
}

/** One quarter's reported vs estimated earnings per share. */
export interface EarningsQuarter {
  period: string;
  quarter?: number;
  year?: number;
  actual?: number;
  estimate?: number;
  /** Earnings surprise as a fraction (0.025 is +2.5%). */
  surprisePct?: number;
}

/** Peer tickers, analyst consensus and recent quarterly earnings. */
export interface CompanyInsights {
  peers: string[];
  recommendations?: AnalystConsensus;
  earnings: EarningsQuarter[];
  /** When these insights were last updated, as an ISO 8601 timestamp. */
  asOf: string;
}

/**
 * Where the company page gets its data. The sample client serves made-up
 * data; the API client calls the central API. Pages depend only on this
 * interface, so either can be swapped in, including fakes in tests.
 */
export interface ResearchClient {
  /** True while any figures shown come from made-up sample data. */
  readonly usesSampleData: boolean;

  /** Companies matching a name or ticker, best match first. */
  searchCompanies(query: string): Promise<Company[]>;

  /** The company with this ticker, or undefined when there is none. */
  getCompany(ticker: string): Promise<Company | undefined>;

  /** Key figures for the company, or undefined when none are available. */
  getOverview(ticker: string): Promise<Overview | undefined>;

  /** Closing prices for the range, oldest first. */
  getPriceHistory(ticker: string, range: ChartRange): Promise<PricePoint[]>;

  /** Recent articles about the company, newest first. */
  getNews(ticker: string): Promise<NewsArticle[]>;

  /**
   * A news summary the data service already has, or undefined when it has
   * none. The sample client has written ones; the API has no AI service
   * yet, so the company page asks the reader's own AI instead.
   */
  getNewsSummary(ticker: string): Promise<NewsSummary | undefined>;

  /**
   * Optional peers, analyst consensus and quarterly earnings for a company.
   * Returns undefined when the data service does not provide insights.
   */
  getInsights?(ticker: string): Promise<CompanyInsights | undefined>;
}
