import {describe, expect, it} from 'vitest';
import {SampleResearchClient} from '../data/sample_research_client';
import {
  STARTER_QUESTIONS,
  buildResearchSystemPrompt,
  hasResearchContext,
} from './research_prompt';

describe('buildResearchSystemPrompt', () => {
  it('explains there is no live data when called without context', () => {
    expect(hasResearchContext(undefined)).toBe(false);
    const prompt = buildResearchSystemPrompt('AAPL');
    expect(prompt).toContain('AAPL');
    expect(prompt).toContain('no live market data');
    expect(prompt).toContain('not financial advice');
  });

  it('injects real figures, hidden financial health ratios, insights and headlines', async () => {
    const client = new SampleResearchClient();
    const company = (await client.getCompany('AAPL'))!;
    const overview = await client.getOverview('AAPL');
    const insights = await client.getInsights('AAPL');
    const news = await client.getNews('AAPL');

    const context = {
      company,
      overview,
      insights,
      news,
      periodReturn: {range: '1M' as const, change: 0.042},
      usesSampleData: false,
    };

    expect(hasResearchContext(context)).toBe(true);
    const prompt = buildResearchSystemPrompt('AAPL', context);
    expect(prompt).toContain(
      'Live company data provided by TickerLens for AAPL',
    );
    expect(prompt).toContain('$231.45');
    expect(prompt).toContain('Net profit margin: 24.8%');
    expect(prompt).toContain('Debt-to-equity ratio: 1.52');
    expect(prompt).toContain('Volatility vs. overall US market (beta): 1.18');
    expect(prompt).toContain('Similar companies / peers: MSFT, GOOGL');
    expect(prompt).toContain('Recent quarterly profit reports:');
    expect(prompt).toContain('Recent news headlines:');
    expect(prompt).toContain('European regulators widen their review');
    expect(prompt).toContain('plain everyday language');
    expect(prompt).not.toContain('last saved copy');
  });

  it('warns the AI when the figures are an old saved copy', async () => {
    const overview = await new SampleResearchClient().getOverview('AAPL');
    const prompt = buildResearchSystemPrompt('AAPL', {
      overview: overview && {...overview, stale: true},
    });
    expect(prompt).toContain('last saved copy and may be out of date');
  });

  it('offers beginner-friendly starter questions', () => {
    expect(STARTER_QUESTIONS[0]?.label).toBe('What does it do?');
    expect(STARTER_QUESTIONS.length).toBeGreaterThanOrEqual(4);
  });
});
