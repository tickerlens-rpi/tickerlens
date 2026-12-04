/**
 * @fileoverview Made-up figures for the sample companies. These numbers are
 * invented for the prototype and are not real market data; the company page
 * says so on every page that shows them.
 *
 * AAPL and NKE follow the illustrative numbers in the Sprint 1 user scenarios
 * (Paul researching Apple, Priya checking on a Nike drop).
 */

import type {SampleHistoryOptions} from '../../lib/sample_prices';

/** The day the sample data is "as of". */
export const SAMPLE_AS_OF_DAY = '2026-10-20';

/** 4:00 PM in New York on the sample day, when the market closes. */
export const SAMPLE_AS_OF = '2026-10-20T20:00:00Z';

/** First day of the five-year sample histories. */
export const SAMPLE_HISTORY_START = '2021-10-20';

/** History-generation settings for a single series. */
export type SampleHistoryConfig = Omit<
  SampleHistoryOptions,
  'startDate' | 'endDate' | 'endPrice'
> & {
  /** Overrides SAMPLE_HISTORY_START for companies that listed later. */
  startDate?: string;
};

/** Figures and price-history settings for one sample company. */
export interface SampleProfile {
  /** Closing price on the sample day. */
  price: number;
  /** Earnings per share over the past twelve months. */
  eps: number;
  sharesOutstanding: number;
  revenueGrowth: number;
  /** Industry classification shown on the company header. */
  industry: string;
  /** Company website shown in the header. */
  website: string;
  /** Volatility relative to the broader market. */
  beta: number;
  /** Annual dividend yield as a fraction (0 when none is paid). */
  dividendYield?: number;
  /** Gross profit margin as a fraction. */
  grossMargin: number;
  /** Net profit margin as a fraction. */
  netMargin: number;
  /** Return on equity as a fraction. */
  roe: number;
  /** Total debt divided by shareholders' equity. */
  debtToEquity: number;
  /** How the price history is generated; see generateSampleHistory. */
  history: SampleHistoryConfig;
}

/** Benchmark series (such as S&P 500 ETF) available for chart comparison. */
export interface SampleBenchmark {
  price: number;
  history: SampleHistoryConfig;
}

/**
 * Market benchmarks supported in sample mode for chart comparison without
 * adding them to the searchable company list.
 */
export const SAMPLE_BENCHMARKS: Readonly<Record<string, SampleBenchmark>> = {
  SPY: {
    price: 612.4,
    history: {
      annualDrift: 0.11,
      annualVolatility: 0.15,
      seed: 500,
      recentReturns: [0.002, -0.003, 0.004, 0.001, 0.005],
    },
  },
};

export const SAMPLE_PROFILES: Readonly<Record<string, SampleProfile>> = {
  AAPL: {
    price: 231.45,
    eps: 6.65,
    sharesOutstanding: 14.9e9,
    revenueGrowth: 0.061,
    industry: 'Consumer Electronics',
    website: 'https://www.apple.com',
    beta: 1.18,
    dividendYield: 0.0044,
    grossMargin: 0.462,
    netMargin: 0.248,
    roe: 1.48,
    debtToEquity: 1.52,
    history: {
      annualDrift: 0.12,
      annualVolatility: 0.27,
      seed: 207,
      // +1.2% today and -0.8% this week, as in Paul's scenario.
      recentReturns: [-0.006, -0.009, 0.003, -0.008, 0.012],
    },
  },
  AMZN: {
    price: 219.4,
    eps: 6.1,
    sharesOutstanding: 10.7e9,
    revenueGrowth: 0.108,
    industry: 'E-Commerce & Cloud',
    website: 'https://www.aboutamazon.com',
    beta: 1.24,
    grossMargin: 0.484,
    netMargin: 0.098,
    roe: 0.236,
    debtToEquity: 0.56,
    history: {annualDrift: 0.1, annualVolatility: 0.33, seed: 10},
  },
  APLE: {
    price: 13.2,
    eps: 0.85,
    sharesOutstanding: 0.24e9,
    revenueGrowth: 0.018,
    industry: 'Hospitality REIT',
    website: 'https://www.applehospitalityreit.com',
    beta: 0.89,
    dividendYield: 0.072,
    grossMargin: 0.365,
    netMargin: 0.145,
    roe: 0.064,
    debtToEquity: 0.46,
    history: {annualDrift: 0, annualVolatility: 0.22, seed: 22},
  },
  'BRK.B': {
    price: 488.3,
    eps: 38.4,
    sharesOutstanding: 2.16e9,
    revenueGrowth: 0.042,
    industry: 'Diversified Financials',
    website: 'https://www.berkshirehathaway.com',
    beta: 0.82,
    grossMargin: 0.268,
    netMargin: 0.214,
    roe: 0.132,
    debtToEquity: 0.21,
    history: {annualDrift: 0.12, annualVolatility: 0.17, seed: 61},
  },
  DIS: {
    price: 112.6,
    eps: 5.9,
    sharesOutstanding: 1.8e9,
    revenueGrowth: 0.031,
    industry: 'Entertainment & Media',
    website: 'https://thewaltdisneycompany.com',
    beta: 1.32,
    dividendYield: 0.0088,
    grossMargin: 0.359,
    netMargin: 0.084,
    roe: 0.078,
    debtToEquity: 0.45,
    history: {annualDrift: -0.02, annualVolatility: 0.27, seed: 197},
  },
  GOOGL: {
    price: 251.2,
    eps: 9.8,
    sharesOutstanding: 12.1e9,
    revenueGrowth: 0.132,
    industry: 'Internet Services & AI',
    website: 'https://abc.xyz',
    beta: 1.09,
    dividendYield: 0.0032,
    grossMargin: 0.581,
    netMargin: 0.284,
    roe: 0.318,
    debtToEquity: 0.09,
    history: {annualDrift: 0.15, annualVolatility: 0.3, seed: 31},
  },
  JPM: {
    price: 296.8,
    eps: 20.4,
    sharesOutstanding: 2.75e9,
    revenueGrowth: 0.071,
    industry: 'Banking & Financial Services',
    website: 'https://www.jpmorganchase.com',
    beta: 1.04,
    dividendYield: 0.0195,
    grossMargin: 0.594,
    netMargin: 0.326,
    roe: 0.172,
    debtToEquity: 1.18,
    history: {annualDrift: 0.18, annualVolatility: 0.22, seed: 32},
  },
  KO: {
    price: 68.9,
    eps: 2.95,
    sharesOutstanding: 4.3e9,
    revenueGrowth: 0.029,
    industry: 'Beverages',
    website: 'https://www.coca-colacompany.com',
    beta: 0.59,
    dividendYield: 0.0285,
    grossMargin: 0.608,
    netMargin: 0.232,
    roe: 0.415,
    debtToEquity: 1.64,
    history: {annualDrift: 0.05, annualVolatility: 0.15, seed: 203},
  },
  MSFT: {
    price: 512.3,
    eps: 14.1,
    sharesOutstanding: 7.43e9,
    revenueGrowth: 0.153,
    industry: 'Software & Cloud',
    website: 'https://www.microsoft.com',
    beta: 0.94,
    dividendYield: 0.0066,
    grossMargin: 0.694,
    netMargin: 0.358,
    roe: 0.362,
    debtToEquity: 0.31,
    history: {annualDrift: 0.16, annualVolatility: 0.24, seed: 274},
  },
  NKE: {
    price: 71.8,
    eps: 2.1,
    sharesOutstanding: 1.48e9,
    revenueGrowth: -0.098,
    industry: 'Footwear & Apparel',
    website: 'https://www.nike.com',
    beta: 1.12,
    dividendYield: 0.0218,
    grossMargin: 0.436,
    netMargin: 0.092,
    roe: 0.248,
    debtToEquity: 0.84,
    history: {
      annualDrift: 0,
      annualVolatility: 0.3,
      seed: 95,
      // Keeps the past year between about $65 and $85, as in Priya's scenario.
      meanReversion: {level: 76, strength: 6},
      // About -9.2% this week: roughly three times a typical week for NKE.
      recentReturns: [-0.012, 0.004, -0.072, -0.018, 0.004],
    },
  },
  NVDA: {
    price: 182.7,
    eps: 3.55,
    sharesOutstanding: 24.3e9,
    revenueGrowth: 0.552,
    industry: 'Semiconductors & AI',
    website: 'https://www.nvidia.com',
    beta: 1.68,
    dividendYield: 0.0002,
    grossMargin: 0.742,
    netMargin: 0.545,
    roe: 1.12,
    debtToEquity: 0.15,
    history: {annualDrift: 0.45, annualVolatility: 0.5, seed: 136},
  },
  SBUX: {
    price: 84.5,
    eps: 2.6,
    sharesOutstanding: 1.14e9,
    revenueGrowth: 0.026,
    industry: 'Restaurants & Coffee',
    website: 'https://www.starbucks.com',
    beta: 0.96,
    dividendYield: 0.0274,
    grossMargin: 0.271,
    netMargin: 0.088,
    roe: 0.42,
    debtToEquity: 2.4,
    history: {annualDrift: 0, annualVolatility: 0.28, seed: 157},
  },
  SPCX: {
    price: 158.4,
    // A loss per share, so the page shows how it handles a missing P/E.
    eps: -0.42,
    sharesOutstanding: 11.4e9,
    revenueGrowth: 0.348,
    industry: 'Aerospace & Satellites',
    website: 'https://www.spacex.com',
    beta: 1.84,
    grossMargin: 0.312,
    netMargin: -0.045,
    roe: -0.032,
    debtToEquity: 0.42,
    history: {
      annualDrift: 0.3,
      annualVolatility: 0.55,
      seed: 8,
      // Listed in June 2026, so its history is shorter than five years.
      startDate: '2026-06-12',
    },
  },
  TSLA: {
    price: 438.2,
    eps: 1.75,
    sharesOutstanding: 3.22e9,
    revenueGrowth: -0.021,
    industry: 'Electric Vehicles & Energy',
    website: 'https://www.tesla.com',
    beta: 2.08,
    grossMargin: 0.178,
    netMargin: 0.072,
    roe: 0.124,
    debtToEquity: 0.18,
    history: {annualDrift: 0.2, annualVolatility: 0.55, seed: 175},
  },
};
