/**
 * @fileoverview A ResearchClient that serves made-up sample data, so the
 * company page works before the central API serves real figures, and on
 * preview deployments that have no API at all.
 */

import {rankCompanies} from '../lib/company_search';
import {dayChange, pointsForRange, weekChange} from '../lib/price_history';
import {generateSampleHistory} from '../lib/sample_prices';
import {normalizeTicker} from '../lib/ticker';
import type {
  ChartRange,
  Company,
  CompanyInsights,
  NewsArticle,
  NewsSummary,
  Overview,
  PricePoint,
  ResearchClient,
} from './research';
import {SAMPLE_COMPANIES} from './sample/companies';
import {SAMPLE_INSIGHTS} from './sample/insights';
import {SAMPLE_NEWS} from './sample/news';
import {
  SAMPLE_AS_OF,
  SAMPLE_AS_OF_DAY,
  SAMPLE_BENCHMARKS,
  SAMPLE_HISTORY_START,
  SAMPLE_PROFILES,
} from './sample/profiles';

/** Tickers that have sample news and summaries; the page notice lists them. */
export const SAMPLE_NEWS_TICKERS: readonly string[] = Object.keys(SAMPLE_NEWS);

/** Serves the sample companies, figures, histories, news, summaries and insights. */
export class SampleResearchClient implements ResearchClient {
  readonly usesSampleData = true;

  // Generated on first use: a five-year history is about 1,300 points.
  private readonly histories = new Map<string, PricePoint[]>();

  async searchCompanies(query: string): Promise<Company[]> {
    return rankCompanies(SAMPLE_COMPANIES, query);
  }

  async getCompany(ticker: string): Promise<Company | undefined> {
    const symbol = normalizeTicker(ticker);
    return SAMPLE_COMPANIES.find(company => company.ticker === symbol);
  }

  async getOverview(ticker: string): Promise<Overview | undefined> {
    const symbol = normalizeTicker(ticker);
    const profile = SAMPLE_PROFILES[symbol];
    const history = this.historyFor(symbol);
    if (!profile || history.length === 0) {
      return undefined;
    }
    const yearCloses = pointsForRange(history, '1Y').map(point => point.close);
    const prevClose = history[history.length - 2]?.close ?? profile.price;
    const openPrice = roundToCents((prevClose + profile.price) / 2);
    const dayLow = roundToCents(Math.min(openPrice, profile.price) * 0.992);
    const dayHigh = roundToCents(Math.max(openPrice, profile.price) * 1.008);
    const week52Low =
      yearCloses.length > 0 ? Math.min(...yearCloses, profile.price) : dayLow;
    const week52High =
      yearCloses.length > 0 ? Math.max(...yearCloses, profile.price) : dayHigh;

    return {
      price: profile.price,
      dayChange: dayChange(history),
      weekChange: weekChange(history),
      marketCap: profile.price * profile.sharesOutstanding,
      eps: profile.eps,
      peRatio: profile.eps > 0 ? profile.price / profile.eps : undefined,
      revenueGrowth: profile.revenueGrowth,
      industry: profile.industry,
      website: profile.website,
      openPrice,
      dayHigh,
      dayLow,
      week52High,
      week52Low,
      beta: profile.beta,
      dividendYield: profile.dividendYield,
      grossMargin: profile.grossMargin,
      netMargin: profile.netMargin,
      roe: profile.roe,
      debtToEquity: profile.debtToEquity,
      asOf: SAMPLE_AS_OF,
    };
  }

  async getPriceHistory(
    ticker: string,
    range: ChartRange,
  ): Promise<PricePoint[]> {
    return pointsForRange(this.historyFor(normalizeTicker(ticker)), range);
  }

  async getNews(ticker: string): Promise<NewsArticle[]> {
    const coverage = SAMPLE_NEWS[normalizeTicker(ticker)];
    if (!coverage) {
      return [];
    }
    return [...coverage.articles].sort((a, b) =>
      (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''),
    );
  }

  async getNewsSummary(ticker: string): Promise<NewsSummary | undefined> {
    const coverage = SAMPLE_NEWS[normalizeTicker(ticker)];
    if (!coverage) {
      return undefined;
    }
    const bullets = coverage.summary.map(bullet => {
      const source = coverage.articles.find(
        candidate => candidate.id === bullet.sourceId,
      );
      if (!source) {
        // Requirement F7: a bullet without its source is never shown.
        throw new Error(
          `Sample bullet cites unknown article ${bullet.sourceId}`,
        );
      }
      return {text: bullet.text, source};
    });
    return {
      bullets,
      strengths: coverage.strengths ? [...coverage.strengths] : undefined,
      concerns: coverage.concerns ? [...coverage.concerns] : undefined,
      generatedAt: SAMPLE_AS_OF,
    };
  }

  async getInsights(ticker: string): Promise<CompanyInsights | undefined> {
    const insights = SAMPLE_INSIGHTS[normalizeTicker(ticker)];
    if (!insights) {
      return undefined;
    }
    return {
      peers: [...insights.peers],
      recommendations: insights.recommendations
        ? {...insights.recommendations}
        : undefined,
      earnings: insights.earnings.map(quarter => ({...quarter})),
      asOf: insights.asOf,
    };
  }

  private historyFor(symbol: string): PricePoint[] {
    const cached = this.histories.get(symbol);
    if (cached) {
      return cached;
    }
    const source = SAMPLE_PROFILES[symbol] ?? SAMPLE_BENCHMARKS[symbol];
    if (!source) {
      return [];
    }
    const {startDate, ...walk} = source.history;
    const history = generateSampleHistory({
      ...walk,
      startDate: startDate ?? SAMPLE_HISTORY_START,
      endDate: SAMPLE_AS_OF_DAY,
      endPrice: source.price,
    });
    this.histories.set(symbol, history);
    return history;
  }
}

function roundToCents(value: number): number {
  return Math.round(value * 100) / 100;
}
