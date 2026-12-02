/**
 * @fileoverview Builds a clean, portable Markdown research brief for a company
 * so readers can save or share their research notes in one click.
 */

import type {
  ChartRange,
  Company,
  CompanyInsights,
  NewsArticle,
  NewsSummary,
  Overview,
} from '../data/research';
import {
  formatChange,
  formatCompactUsd,
  formatLongDate,
  formatPercent,
  formatPrice,
  formatRatio,
  formatUpdatedAt,
} from './format';
import type {WeeklyVolatilityInsight} from './volatility';

/** Data bundled into an exported Markdown research brief. */
export interface ResearchBriefInput {
  company: Company;
  overview?: Overview;
  periodChange?: {range: ChartRange; change: number};
  volatility?: WeeklyVolatilityInsight;
  summary?: NewsSummary;
  insights?: CompanyInsights;
  news?: readonly NewsArticle[];
  usesSampleData?: boolean;
}

/** Formats a company's research view as a clean Markdown document. */
export function buildResearchMarkdown({
  company,
  overview,
  periodChange,
  volatility,
  summary,
  insights,
  news,
  usesSampleData = false,
}: ResearchBriefInput): string {
  const lines: string[] = [];
  lines.push(`# ${company.name} (${company.ticker}) — Research Brief`);
  lines.push('');

  const metaParts = [`Exchange: ${company.exchange}`];
  if (overview?.industry) {
    metaParts.push(`Industry: ${overview.industry}`);
  }
  if (overview?.asOf) {
    metaParts.push(`Updated: ${formatUpdatedAt(overview.asOf)}`);
  }
  lines.push(metaParts.join(' · '));
  if (usesSampleData) {
    lines.push('');
    lines.push(
      '> Note: Figures in this brief come from made-up sample data, not real market data.',
    );
  }

  if (overview) {
    lines.push('');
    lines.push('## Key figures');
    lines.push('');
    lines.push(`- **Price:** ${formatPrice(overview.price)}`);
    if (overview.dayChange !== undefined) {
      lines.push(`- **1-day change:** ${formatChange(overview.dayChange)}`);
    }
    if (overview.weekChange !== undefined) {
      lines.push(`- **1-week change:** ${formatChange(overview.weekChange)}`);
    }
    if (overview.marketCap !== undefined) {
      lines.push(`- **Market cap:** ${formatCompactUsd(overview.marketCap)}`);
    }
    if (overview.peRatio !== undefined) {
      lines.push(`- **P/E ratio:** ${formatRatio(overview.peRatio)}`);
    } else if (overview.eps !== undefined && overview.eps <= 0) {
      lines.push('- **P/E ratio:** n/a (company reported a net loss)');
    }
    if (overview.eps !== undefined) {
      lines.push(`- **EPS:** ${formatPrice(overview.eps)}`);
    }
    if (overview.revenueGrowth !== undefined) {
      lines.push(
        `- **Revenue growth:** ${formatChange(overview.revenueGrowth)}`,
      );
    }

    const extended = formatExtendedMetrics(overview);
    if (extended.length > 0) {
      lines.push('');
      lines.push('## Financial health & valuation');
      lines.push('');
      lines.push(...extended);
    }
  }

  if (periodChange || volatility) {
    lines.push('');
    lines.push('## Price trend');
    lines.push('');
    if (periodChange) {
      lines.push(
        `- **${periodChange.range} change:** ${formatChange(periodChange.change)}`,
      );
    }
    if (volatility) {
      lines.push(`- **Weekly context:** ${volatility.headline}`);
    }
  }

  if (summary && summary.bullets.length > 0) {
    lines.push('');
    lines.push('## What’s happening');
    lines.push('');
    for (const bullet of summary.bullets) {
      lines.push(
        `- ${bullet.text} ([${bullet.source.publisher}](${bullet.source.url}))`,
      );
    }
    if (summary.strengths && summary.strengths.length > 0) {
      lines.push('');
      lines.push('### Strengths');
      lines.push('');
      for (const item of summary.strengths) {
        lines.push(`- ${item}`);
      }
    }
    if (summary.concerns && summary.concerns.length > 0) {
      lines.push('');
      lines.push('### Concerns');
      lines.push('');
      for (const item of summary.concerns) {
        lines.push(`- ${item}`);
      }
    }
  }

  if (
    insights &&
    (insights.peers.length > 0 ||
      insights.recommendations ||
      insights.earnings.length > 0)
  ) {
    lines.push('');
    lines.push('## Analyst consensus & earnings');
    lines.push('');
    if (insights.peers.length > 0) {
      lines.push(`- **Peers:** ${insights.peers.join(', ')}`);
    }
    if (insights.recommendations) {
      const rec = insights.recommendations;
      const total =
        rec.strongBuy + rec.buy + rec.hold + rec.sell + rec.strongSell;
      lines.push(
        `- **Analyst ratings (${total} total):** ${rec.strongBuy} Strong Buy, ${rec.buy} Buy, ${rec.hold} Hold, ${rec.sell} Sell, ${rec.strongSell} Strong Sell`,
      );
    }
    for (const quarter of insights.earnings.slice(0, 4)) {
      const label =
        quarter.quarter !== undefined && quarter.year !== undefined
          ? `Q${quarter.quarter} ${quarter.year}`
          : quarter.period;
      const parts: string[] = [];
      if (quarter.actual !== undefined) {
        parts.push(`Actual ${formatPrice(quarter.actual)}`);
      }
      if (quarter.estimate !== undefined) {
        parts.push(`Est. ${formatPrice(quarter.estimate)}`);
      }
      if (quarter.surprisePct !== undefined) {
        parts.push(`Surprise ${formatChange(quarter.surprisePct)}`);
      }
      if (parts.length > 0) {
        lines.push(`- **${label} EPS:** ${parts.join(' · ')}`);
      }
    }
  }

  if (news && news.length > 0) {
    lines.push('');
    lines.push('## Latest news');
    lines.push('');
    for (const article of news.slice(0, 10)) {
      const date = article.publishedAt
        ? ` · ${formatLongDate(article.publishedAt)}`
        : '';
      lines.push(
        `- [${article.headline}](${article.url}) — ${article.publisher}${date}`,
      );
    }
  }

  lines.push('');
  lines.push('---');
  lines.push(
    '*Generated by TickerLens. For research and education only — not financial advice.*',
  );
  lines.push('');
  return lines.join('\n');
}

function formatExtendedMetrics(overview: Overview): string[] {
  const rows: string[] = [];
  if (overview.week52Low !== undefined && overview.week52High !== undefined) {
    rows.push(
      `- **52-week range:** ${formatPrice(overview.week52Low)} – ${formatPrice(overview.week52High)}`,
    );
  }
  if (overview.dayLow !== undefined && overview.dayHigh !== undefined) {
    rows.push(
      `- **Day range:** ${formatPrice(overview.dayLow)} – ${formatPrice(overview.dayHigh)}`,
    );
  }
  if (overview.dividendYield !== undefined) {
    rows.push(`- **Dividend yield:** ${formatPercent(overview.dividendYield)}`);
  }
  if (overview.grossMargin !== undefined) {
    rows.push(`- **Gross margin:** ${formatPercent(overview.grossMargin)}`);
  }
  if (overview.netMargin !== undefined) {
    rows.push(`- **Net margin:** ${formatPercent(overview.netMargin)}`);
  }
  if (overview.roe !== undefined) {
    rows.push(`- **Return on equity (ROE):** ${formatPercent(overview.roe)}`);
  }
  if (overview.beta !== undefined) {
    rows.push(`- **Beta:** ${overview.beta.toFixed(2)}`);
  }
  if (overview.debtToEquity !== undefined) {
    rows.push(`- **Debt to equity:** ${overview.debtToEquity.toFixed(2)}`);
  }
  return rows;
}

/** Triggers a browser download of a Markdown text file. */
export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], {type: 'text/markdown;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
