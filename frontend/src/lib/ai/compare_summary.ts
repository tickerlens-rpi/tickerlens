/**
 * @fileoverview Builds plain-English, beginner-friendly prompts and streams
 * side-by-side AI comparisons using the user's connected AI provider.
 */

import type {
  ChartRange,
  Company,
  CompanyInsights,
  Overview,
} from '../../data/research';
import {
  formatChange,
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatRatio,
  formatUpdatedAt,
} from '../format';
import {shortName} from '../text';
import {streamChat} from './chat';
import type {ChatEnding, ChatRequest} from './chat';
import type {AiConnection} from './connection';

/** Maximum number of companies compared side by side. */
export const MAX_COMPARE_STOCKS = 3;

/** One company's loaded data passed to the comparison table and AI helper. */
export interface ComparedStock {
  company: Company;
  overview?: Overview;
  insights?: CompanyInsights;
  /** Return over the currently selected chart window, if loaded. */
  periodReturn?: {range: ChartRange; change: number};
}

/** Beginner-friendly comparison angles offered as one-tap buttons. */
export type CompareAngleId = 'overview' | 'stability' | 'beginner';

/** Definition of one beginner-friendly AI comparison prompt. */
export interface CompareAngle {
  id: CompareAngleId;
  label: string;
  description: string;
  buildQuestion(stocks: readonly ComparedStock[]): string;
}

const LIST_FORMAT = new Intl.ListFormat('en-US', {type: 'conjunction'});

function formatCompanyList(stocks: readonly ComparedStock[]): string {
  return LIST_FORMAT.format(
    stocks.map(item => `${shortName(item.company)} (${item.company.ticker})`),
  );
}

/** Three everyday comparison angles designed for people new to investing. */
export const COMPARE_ANGLES: readonly CompareAngle[] = [
  {
    id: 'overview',
    label: 'Big-picture differences',
    description: 'How each business makes money, size, growth, and steadiness.',
    buildQuestion: stocks =>
      `Compare ${formatCompanyList(stocks)} in plain everyday English. How does each business actually make money, and what are the biggest differences in size, sales growth, profit kept per dollar of sales, and price steadiness?`,
  },
  {
    id: 'stability',
    label: 'Which is steadier vs. faster-growing?',
    description: 'Compare calmer day-to-day swings against faster growth.',
    buildQuestion: stocks =>
      `Looking at ${formatCompanyList(stocks)}, which company looks steadier and which looks faster-growing or bumpier? Explain the trade-offs in plain everyday words without Wall Street jargon.`,
  },
  {
    id: 'beginner',
    label: 'What a beginner should weigh',
    description: 'Plain-language strengths, watch-outs, and trade-offs.',
    buildQuestion: stocks =>
      `If someone completely new to stocks is comparing ${formatCompanyList(stocks)}, what key trade-offs, strengths, and watch-outs should they weigh for each company? Do not tell me what to buy or sell.`,
  },
];

/** Context shared behind the scenes with the user's connected AI. */
export interface CompareSummaryContext {
  stocks: readonly ComparedStock[];
  usesSampleData?: boolean;
}

/** Builds the system instructions and grounded data block for comparing stocks. */
export function buildCompareSystemPrompt(
  context: CompareSummaryContext,
): string {
  const names = formatCompanyList(context.stocks);
  const dataKind = context.usesSampleData
    ? 'illustrative sample data (not real market data — mention briefly up front that these numbers are sample data)'
    : 'current market data loaded by TickerLens';

  const lines = [
    `You are the comparison guide inside TickerLens, a stock research tool built for everyday people with little or no finance background (such as a college student, nurse, electrician, or first-time investor). The user is comparing ${names}.`,
    '',
    'How to answer:',
    '- Speak like a calm, helpful friend explaining things over coffee — never like a Wall Street report.',
    '- Avoid raw finance jargon. Translate numbers into plain everyday language (for example, "keeps about 25 cents of profit out of every $1 in sales" instead of "25% net margin"). If you mention a finance term like P/E ratio or beta, explain what it means right away in a few everyday words.',
    '- Keep your response concise and scannable: start with a clear one-sentence takeaway, then 3 to 5 short bullets directly comparing the companies. Use "- " for bullets and **bold** sparingly. Do not use tables or code blocks.',
    '- Present balanced trade-offs for every company (both strengths and watch-outs). Do not declare one company the "winner".',
    '- This is for research and education only, not financial advice. Never tell the user to buy, sell, or hold any stock, and never predict future stock prices.',
    `- You have been given ${dataKind} below. Use these figures behind the scenes so your comparison is accurate, and clearly note if you add general background from your training knowledge.`,
    '',
    formatCompaniesBlock(context),
  ];

  return lines.join('\n');
}

/** Builds the user-facing question for the chosen comparison angle. */
export function buildCompareUserPrompt(
  angleId: CompareAngleId,
  stocks: readonly ComparedStock[],
): string {
  const angle =
    COMPARE_ANGLES.find(item => item.id === angleId) ?? COMPARE_ANGLES[0];
  return angle.buildQuestion(stocks);
}

function formatCompaniesBlock(context: CompareSummaryContext): string {
  const header = context.usesSampleData
    ? 'Illustrative sample company data provided by TickerLens:'
    : 'Live company data provided by TickerLens:';

  const sections = context.stocks.map(stock => formatOneStock(stock));
  return [header, ...sections].join('\n\n');
}

function formatOneStock(stock: ComparedStock): string {
  const {company, overview, insights, periodReturn} = stock;
  const lines: string[] = [
    `Company: ${company.name} (${company.ticker}, ${company.exchange})`,
  ];

  if (overview) {
    if (overview.industry) {
      lines.push(`- Industry: ${overview.industry}`);
    }
    lines.push(
      `- Share price: ${formatPrice(overview.price)} (as of ${formatUpdatedAt(overview.asOf)})`,
    );
    const moves: string[] = [];
    if (overview.dayChange !== undefined) {
      moves.push(`today ${formatChange(overview.dayChange)}`);
    }
    if (overview.weekChange !== undefined) {
      moves.push(`past week ${formatChange(overview.weekChange)}`);
    }
    if (periodReturn) {
      moves.push(
        `${periodReturn.range} window ${formatChange(periodReturn.change)}`,
      );
    }
    if (moves.length > 0) {
      lines.push(`- Recent price moves: ${moves.join(', ')}`);
    }
    if (overview.marketCap !== undefined) {
      lines.push(
        `- Company size (market cap): ${formatCompactUsd(overview.marketCap)}`,
      );
    }
    if (overview.revenueGrowth !== undefined) {
      lines.push(
        `- Yearly sales growth: ${formatChange(overview.revenueGrowth)}`,
      );
    }
    if (overview.peRatio !== undefined) {
      lines.push(`- Price vs. profit (P/E): ${formatRatio(overview.peRatio)}`);
    } else if (overview.eps !== undefined && overview.eps <= 0) {
      lines.push(
        '- Price vs. profit (P/E): n/a (company lost money over the past year)',
      );
    }
    if (overview.netMargin !== undefined) {
      const sign = overview.netMargin < 0 ? '−' : '';
      lines.push(
        `- Profit kept per $1 of sales (net margin): ${sign}${formatPercent(overview.netMargin)}`,
      );
    }
    if (overview.beta !== undefined) {
      lines.push(
        `- Price swings vs. market (beta): ${overview.beta.toFixed(2)}×`,
      );
    }
    if (overview.week52Low !== undefined && overview.week52High !== undefined) {
      lines.push(
        `- Past year’s price range: ${formatPrice(overview.week52Low)} to ${formatPrice(overview.week52High)}`,
      );
    }
    if (overview.dividendYield !== undefined && overview.dividendYield > 0) {
      lines.push(
        `- Annual dividend yield: ${formatPercent(overview.dividendYield)}`,
      );
    }
    if (overview.debtToEquity !== undefined) {
      lines.push(`- Debt vs. equity: ${overview.debtToEquity.toFixed(2)}×`);
    }
  } else if (periodReturn) {
    lines.push(
      `- ${periodReturn.range} price move: ${formatChange(periodReturn.change)}`,
    );
  }

  if (insights?.recommendations) {
    const rec = insights.recommendations;
    const positive = rec.strongBuy + rec.buy;
    const cautious = rec.sell + rec.strongSell;
    const total = positive + rec.hold + cautious;
    if (total > 0) {
      const pct = Math.round((positive / total) * 100);
      lines.push(
        `- Analyst views (${rec.period}): ${pct}% positive (${positive} positive, ${rec.hold} neutral, ${cautious} cautious out of ${total} analysts)`,
      );
    }
  }

  if (insights && insights.earnings.length > 0) {
    const recent = insights.earnings.slice(0, 3).map(quarter => {
      const label =
        quarter.quarter !== undefined && quarter.year !== undefined
          ? `Q${quarter.quarter} ${quarter.year}`
          : quarter.period;
      const actual =
        quarter.actual !== undefined ? formatPrice(quarter.actual) : 'n/a';
      const estimate =
        quarter.estimate !== undefined ? formatPrice(quarter.estimate) : 'n/a';
      const surprise =
        quarter.surprisePct !== undefined
          ? ` (${formatChange(quarter.surprisePct)})`
          : '';
      return `${label}: ${actual} vs ${estimate} expected${surprise}`;
    });
    lines.push(`- Recent profit reports: ${recent.join('; ')}`);
  }

  return lines.join('\n');
}

export interface StreamCompareOptions {
  connection: AiConnection;
  context: CompareSummaryContext;
  angleId: CompareAngleId;
  onText: (chunk: string) => void;
  signal?: AbortSignal;
  /** Replaces the real provider call in tests. */
  chat?: (request: ChatRequest) => Promise<ChatEnding>;
}

/** Streams a plain-English comparison of the selected companies. */
export async function streamCompareSummary({
  connection,
  context,
  angleId,
  onText,
  signal,
  chat = streamChat,
}: StreamCompareOptions): Promise<ChatEnding> {
  return chat({
    connection,
    system: buildCompareSystemPrompt(context),
    messages: [
      {
        role: 'user',
        content: buildCompareUserPrompt(angleId, context.stocks),
      },
    ],
    onText,
    signal,
  });
}
