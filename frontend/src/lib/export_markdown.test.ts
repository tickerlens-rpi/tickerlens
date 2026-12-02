import {describe, expect, it} from 'vitest';
import {SampleResearchClient} from '../data/sample_research_client';
import {buildResearchMarkdown} from './export_markdown';
import {analyzeWeeklyVolatility} from './volatility';

describe('buildResearchMarkdown', () => {
  it('formats a full company research brief with sources and disclaimer', async () => {
    const client = new SampleResearchClient();
    const company = (await client.getCompany('AAPL'))!;
    const overview = await client.getOverview('AAPL');
    const summary = await client.getNewsSummary('AAPL');
    const insights = await client.getInsights('AAPL');
    const news = await client.getNews('AAPL');
    const year = await client.getPriceHistory('AAPL', '1Y');
    const volatility = analyzeWeeklyVolatility(
      year,
      'Apple',
      overview?.weekChange,
    );

    const markdown = buildResearchMarkdown({
      company,
      overview,
      periodChange: {range: '1M', change: 0.042},
      volatility,
      summary,
      insights,
      news,
      usesSampleData: true,
    });

    expect(markdown).toContain('# Apple Inc. (AAPL) — Research Brief');
    expect(markdown).toContain('made-up sample data');
    expect(markdown).toContain('## Key figures');
    expect(markdown).toContain('**Price:** $231.45');
    expect(markdown).toContain('## Financial health & valuation');
    expect(markdown).toContain('**Gross margin:** 46.2%');
    expect(markdown).toContain('## What’s happening');
    expect(markdown).toContain('### Strengths');
    expect(markdown).toContain('### Concerns');
    expect(markdown).toContain('## Analyst consensus & earnings');
    expect(markdown).toContain('## Latest news');
    expect(markdown).toContain('not financial advice');
  });

  it('omits absent sections cleanly for sparse data', () => {
    const markdown = buildResearchMarkdown({
      company: {ticker: 'NEWCO', name: 'Newco Inc.', exchange: 'NYSE'},
    });

    expect(markdown).toContain('# Newco Inc. (NEWCO) — Research Brief');
    expect(markdown).not.toContain('## Key figures');
    expect(markdown).not.toContain('## Latest news');
    expect(markdown).not.toContain('sample data');
    expect(markdown).toContain('not financial advice');
  });
});
