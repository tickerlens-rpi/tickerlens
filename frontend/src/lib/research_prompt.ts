/**
 * @fileoverview Instructions, live-data context injection and everyday
 * beginner starter questions for the AI research copilot.
 */

import type {
  ChartRange,
  Company,
  CompanyInsights,
  NewsArticle,
  Overview,
} from '../data/research';
import {
  formatChange,
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatRatio,
  formatUpdatedAt,
} from './format';
import type {WeeklyVolatilityInsight} from './volatility';

/** Real or sample company data passed into the AI behind the scenes. */
export interface ResearchContext {
  company?: Company;
  overview?: Overview;
  insights?: CompanyInsights;
  periodReturn?: {range: ChartRange; change: number};
  volatility?: WeeklyVolatilityInsight;
  news?: readonly NewsArticle[];
  usesSampleData?: boolean;
}

/** True when TickerLens has at least some live/sample company facts to share. */
export function hasResearchContext(context?: ResearchContext): boolean {
  return Boolean(
    context?.overview ||
    context?.insights ||
    (context?.news && context.news.length > 0),
  );
}

/** Builds the system prompt for a conversation about `ticker`. */
export function buildResearchSystemPrompt(
  ticker: string,
  context?: ResearchContext,
): string {
  const hasContext = hasResearchContext(context);
  const companyLabel = context?.company
    ? `${context.company.name} (${context.company.ticker})`
    : ticker;

  const lines = [
    `You are the research assistant inside TickerLens, a stock research guide built for everyday people with little or no finance background (such as a college student, electrician, nurse, or first-time investor). The user is looking at ${companyLabel}.`,
    '',
    'How to answer:',
    '- Speak like a knowledgeable, calm friend explaining things over coffee — never like a Wall Street report.',
    '- Translate financial numbers into plain everyday language and simple analogies (for example, "out of every $1 in sales, they keep 25 cents as profit" instead of just saying "25% net margin"). Whenever you must name a finance term (like P/E ratio, EPS, guidance, beta, or debt-to-equity), explain what it means right away in a few everyday words.',
    '- Keep answers short and easy to scan: start with a clear one-sentence takeaway, then 3 to 5 concise bullets. Use "- " for bullets and **bold** sparingly. Do not use tables or code blocks.',
    '- Separate facts from opinion, and mention both strengths and concerns so the picture feels balanced.',
    '- This is research and education, not financial advice. Never tell the user to buy, sell or hold, and do not predict future stock prices. If asked what to do, explain what someone would weigh in deciding for themselves.',
  ];

  if (hasContext && context) {
    const dataKind = context.usesSampleData
      ? 'illustrative sample data (not real market data — mention this briefly if quoting exact numbers)'
      : 'current market data and recent news loaded by TickerLens';
    lines.push(
      `- You have been given ${dataKind} below. Use those exact figures behind the scenes to answer accurately in plain English, cite recent headlines by publisher when relevant, and clearly say when you are adding general background from your training knowledge.`,
      '',
      formatContextBlock(ticker, context),
    );
  } else {
    lines.push(
      '- You have no live market data, prices or news right now. You answer from your training knowledge, which stops at a cutoff date. Say so whenever a figure or event could be out of date, and say how old your information is likely to be.',
      '- Begin your first answer by naming the company behind the ticker in full (for example "AAPL is Apple Inc."), so the user can confirm it is the one they meant. If you do not recognise the ticker, or are unsure which company it is, say so instead of guessing.',
    );
  }

  return lines.join('\n');
}

function formatContextBlock(ticker: string, context: ResearchContext): string {
  const lines: string[] = [
    context.usesSampleData
      ? `Sample company data provided by TickerLens for ${ticker}:`
      : `Live company data provided by TickerLens for ${ticker}:`,
  ];

  if (context.company) {
    lines.push(
      `- Company: ${context.company.name} (${context.company.ticker}, ${context.company.exchange})`,
    );
  }

  const ov = context.overview;
  if (ov) {
    if (ov.industry) {
      lines.push(`- Industry: ${ov.industry}`);
    }
    lines.push(
      `- Latest price: ${formatPrice(ov.price)} (as of ${formatUpdatedAt(ov.asOf)})`,
    );
    if (ov.stale) {
      lines.push(
        '- Note: TickerLens could not refresh these figures, so they are the last saved copy and may be out of date. Say so if you quote them.',
      );
    }
    const changes: string[] = [];
    if (ov.dayChange !== undefined) {
      changes.push(`1-day ${formatChange(ov.dayChange)}`);
    }
    if (ov.weekChange !== undefined) {
      changes.push(`1-week ${formatChange(ov.weekChange)}`);
    }
    if (context.periodReturn) {
      changes.push(
        `${context.periodReturn.range} chart ${formatChange(context.periodReturn.change)}`,
      );
    }
    if (changes.length > 0) {
      lines.push(`- Recent price moves: ${changes.join(', ')}`);
    }
    if (context.volatility) {
      lines.push(`- Typical weekly movement: ${context.volatility.headline}`);
    }
    if (ov.week52Low !== undefined && ov.week52High !== undefined) {
      lines.push(
        `- Past year price range (52-week): ${formatPrice(ov.week52Low)} to ${formatPrice(ov.week52High)}`,
      );
    }
    if (ov.dayLow !== undefined && ov.dayHigh !== undefined) {
      lines.push(
        `- Today’s price range: ${formatPrice(ov.dayLow)} to ${formatPrice(ov.dayHigh)}`,
      );
    }
    if (ov.marketCap !== undefined) {
      lines.push(`- Market cap: ${formatCompactUsd(ov.marketCap)}`);
    }
    if (ov.peRatio !== undefined) {
      lines.push(`- P/E ratio: ${formatRatio(ov.peRatio)}`);
    } else if (ov.eps !== undefined && ov.eps <= 0) {
      lines.push('- P/E ratio: not applicable (company had a net loss)');
    }
    if (ov.eps !== undefined) {
      lines.push(
        `- Earnings per share (EPS, past 12m): ${formatPrice(ov.eps)}`,
      );
    }
    if (ov.revenueGrowth !== undefined) {
      lines.push(`- Yearly revenue growth: ${formatChange(ov.revenueGrowth)}`);
    }
    if (ov.grossMargin !== undefined) {
      lines.push(`- Gross profit margin: ${formatPercent(ov.grossMargin)}`);
    }
    if (ov.netMargin !== undefined) {
      lines.push(
        `- Net profit margin: ${ov.netMargin < 0 ? '−' : ''}${formatPercent(ov.netMargin)}`,
      );
    }
    if (ov.roe !== undefined) {
      lines.push(
        `- Return on equity (ROE): ${ov.roe < 0 ? '−' : ''}${formatPercent(ov.roe)}`,
      );
    }
    if (ov.beta !== undefined) {
      lines.push(
        `- Volatility vs. overall US market (beta): ${ov.beta.toFixed(2)}`,
      );
    }
    if (ov.dividendYield !== undefined && ov.dividendYield > 0) {
      lines.push(`- Annual dividend yield: ${formatPercent(ov.dividendYield)}`);
    }
    if (ov.debtToEquity !== undefined) {
      lines.push(`- Debt-to-equity ratio: ${ov.debtToEquity.toFixed(2)}`);
    }
  }

  const ins = context.insights;
  if (ins) {
    if (ins.peers.length > 0) {
      lines.push(`- Similar companies / peers: ${ins.peers.join(', ')}`);
    }
    if (ins.recommendations) {
      const r = ins.recommendations;
      const positive = r.strongBuy + r.buy;
      const cautious = r.sell + r.strongSell;
      lines.push(
        `- Analyst ratings (${r.period}): ${positive} positive (${r.strongBuy} strong buy, ${r.buy} buy), ${r.hold} neutral/hold, ${cautious} cautious (${r.sell} sell, ${r.strongSell} strong sell)`,
      );
    }
    if (ins.earnings.length > 0) {
      const quarters = ins.earnings.slice(0, 4).map(q => {
        const label =
          q.quarter !== undefined && q.year !== undefined
            ? `Q${q.quarter} ${q.year}`
            : q.period;
        const actual = q.actual !== undefined ? formatPrice(q.actual) : 'n/a';
        const est = q.estimate !== undefined ? formatPrice(q.estimate) : 'n/a';
        const surp =
          q.surprisePct !== undefined
            ? ` (${formatChange(q.surprisePct)})`
            : '';
        return `${label}: actual ${actual} vs est ${est}${surp}`;
      });
      lines.push(`- Recent quarterly profit reports: ${quarters.join('; ')}`);
    }
  }

  if (context.news && context.news.length > 0) {
    lines.push('- Recent news headlines:');
    context.news.slice(0, 6).forEach((article, index) => {
      const date = article.publishedAt
        ? article.publishedAt.slice(0, 10)
        : 'date unknown';
      lines.push(
        `  [${index + 1}] "${article.headline}" — ${article.publisher} (${date})`,
      );
    });
  }

  return lines.join('\n');
}

/** A one-tap question shown above the chat box. */
export interface StarterQuestion {
  label: string;
  prompt: (ticker: string) => string;
}

export const STARTER_QUESTIONS: readonly StarterQuestion[] = [
  {
    label: 'What does it do?',
    prompt: ticker =>
      `In plain everyday language, what does the company behind ${ticker} actually do, and how does it make money?`,
  },
  {
    label: 'Is the business healthy?',
    prompt: ticker =>
      `Based on the numbers, is ${ticker} healthy, profitable, and managing its debt well? Explain like I am completely new to investing.`,
  },
  {
    label: 'How bumpy is this stock?',
    prompt: ticker =>
      `How much does ${ticker} tend to swing compared with the overall market, and what are the main risks I should know about?`,
  },
  {
    label: 'Why has it moved lately?',
    prompt: ticker =>
      `In plain English, what recent news or profit reports help explain how ${ticker} has moved lately?`,
  },
  {
    label: 'Explain the key numbers',
    prompt: ticker =>
      `Walk me through the most important numbers for ${ticker} in plain everyday English, without finance jargon.`,
  },
];
