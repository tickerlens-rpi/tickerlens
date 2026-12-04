import {describe, expect, it} from 'vitest';
import {SampleResearchClient} from '../data/sample_research_client';
import {analyzeWeeklyVolatility, simulateInvestment} from './volatility';

describe('analyzeWeeklyVolatility', () => {
  it('classifies Nike’s −9.2% week as unusual relative to a typical week', async () => {
    const client = new SampleResearchClient();
    const year = await client.getPriceHistory('NKE', '1Y');
    const overview = await client.getOverview('NKE');
    const insight = analyzeWeeklyVolatility(year, 'Nike', overview?.weekChange);

    expect(insight).toBeDefined();
    expect(insight?.level).toBe('unusual');
    expect(insight?.ratio).toBeGreaterThanOrEqual(2.2);
    expect(insight?.headline).toMatch(/typical week/);
    expect(insight?.headline).toContain('Nike');
  });

  it('classifies Apple’s quiet −0.8% week as within a typical week', async () => {
    const client = new SampleResearchClient();
    const year = await client.getPriceHistory('AAPL', '1Y');
    const overview = await client.getOverview('AAPL');
    const insight = analyzeWeeklyVolatility(
      year,
      'Apple',
      overview?.weekChange,
    );

    expect(insight).toBeDefined();
    expect(insight?.level).toBe('typical');
    expect(insight?.headline).toMatch(/Within a typical week/);
    expect(insight?.headline).toContain('Apple');
  });

  it('returns undefined when there are too few weeks', () => {
    const shortHistory = [
      {date: '2026-10-12', close: 100},
      {date: '2026-10-19', close: 102},
    ];
    expect(analyzeWeeklyVolatility(shortHistory, 'Acme')).toBeUndefined();
  });
});

describe('simulateInvestment', () => {
  it('calculates ending value, profit/loss and fractional return', () => {
    const points = [
      {date: '2026-09-20', close: 200},
      {date: '2026-10-05', close: 210},
      {date: '2026-10-20', close: 220},
    ];
    const result = simulateInvestment(points, 1000);
    expect(result).toBeDefined();
    expect(result?.initialAmount).toBe(1000);
    expect(result?.finalValue).toBeCloseTo(1100, 6);
    expect(result?.profitLoss).toBeCloseTo(100, 6);
    expect(result?.returnFraction).toBeCloseTo(0.1, 6);
    expect(result?.startDate).toBe('2026-09-20');
    expect(result?.endDate).toBe('2026-10-20');
  });

  it('returns undefined for insufficient points or invalid inputs', () => {
    expect(simulateInvestment([], 1000)).toBeUndefined();
    expect(
      simulateInvestment([{date: '2026-10-20', close: 100}], 1000),
    ).toBeUndefined();
    expect(
      simulateInvestment(
        [
          {date: '2026-10-19', close: 100},
          {date: '2026-10-20', close: 110},
        ],
        0,
      ),
    ).toBeUndefined();
  });
});
