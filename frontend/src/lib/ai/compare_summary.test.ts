import {describe, expect, it, vi} from 'vitest';
import type {ChatRequest} from './chat';
import type {AiConnection} from './connection';
import {
  COMPARE_ANGLES,
  buildCompareSystemPrompt,
  buildCompareUserPrompt,
  streamCompareSummary,
} from './compare_summary';
import type {ComparedStock} from './compare_summary';

const APPLE: ComparedStock = {
  company: {ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ'},
  overview: {
    price: 231.45,
    dayChange: 0.012,
    weekChange: -0.008,
    marketCap: 3.45e12,
    eps: 6.65,
    peRatio: 34.8,
    revenueGrowth: 0.061,
    industry: 'Consumer Electronics',
    netMargin: 0.248,
    beta: 1.18,
    week52Low: 185.0,
    week52High: 245.5,
    dividendYield: 0.0044,
    debtToEquity: 1.52,
    asOf: '2026-10-20T20:00:00Z',
  },
  insights: {
    peers: ['MSFT', 'GOOGL'],
    recommendations: {
      period: '2026-10-01',
      strongBuy: 18,
      buy: 15,
      hold: 10,
      sell: 2,
      strongSell: 1,
    },
    earnings: [
      {
        period: '2026-09-30',
        quarter: 4,
        year: 2026,
        actual: 1.64,
        estimate: 1.6,
        surprisePct: 0.025,
      },
    ],
    asOf: '2026-10-20T20:00:00Z',
  },
  periodReturn: {range: '1Y', change: 0.109},
};

const MICROSOFT: ComparedStock = {
  company: {ticker: 'MSFT', name: 'Microsoft Corporation', exchange: 'NASDAQ'},
  overview: {
    price: 512.3,
    dayChange: 0.005,
    weekChange: 0.021,
    marketCap: 3.81e12,
    eps: 14.1,
    peRatio: 36.3,
    revenueGrowth: 0.153,
    industry: 'Software & Cloud',
    netMargin: 0.358,
    beta: 0.94,
    week52Low: 410.0,
    week52High: 525.0,
    asOf: '2026-10-20T20:00:00Z',
  },
  periodReturn: {range: '1Y', change: 0.241},
};

const SPACEX: ComparedStock = {
  company: {
    ticker: 'SPCX',
    name: 'Space Exploration Technologies Corp.',
    exchange: 'NASDAQ',
  },
  overview: {
    price: 158.4,
    eps: -0.42,
    netMargin: -0.045,
    asOf: '2026-10-20T20:00:00Z',
  },
};

const CONNECTION: AiConnection = {
  provider: 'anthropic',
  apiKey: 'sk-ant-test',
  model: 'claude-opus-5-5',
  persistence: 'device',
};

describe('buildCompareSystemPrompt', () => {
  it('injects figures, period returns, analyst views and profit reports', () => {
    const prompt = buildCompareSystemPrompt({
      stocks: [APPLE, MICROSOFT],
      usesSampleData: true,
    });

    expect(prompt).toContain('Apple (AAPL) and Microsoft (MSFT)');
    expect(prompt).toContain('illustrative sample data');
    expect(prompt).toContain('not financial advice');
    expect(prompt).toContain('$231.45');
    expect(prompt).toContain('1Y window +10.9%');
    expect(prompt).toContain('1Y window +24.1%');
    expect(prompt).toContain(
      '72% positive (33 positive, 10 neutral, 3 cautious',
    );
    expect(prompt).toContain('Q4 2026: $1.64 vs $1.60 expected (+2.5%)');
    expect(prompt).toContain('35.8%');
    expect(prompt).toContain('0.94×');
  });

  it('uses live data wording and handles loss-making companies cleanly', () => {
    const prompt = buildCompareSystemPrompt({
      stocks: [APPLE, SPACEX],
      usesSampleData: false,
    });

    expect(prompt).toContain('Live company data provided by TickerLens');
    expect(prompt).toContain('n/a (company lost money over the past year)');
    expect(prompt).toContain('−4.5%');
  });
});

describe('buildCompareUserPrompt', () => {
  it('creates plain-language prompts for all three beginner angles', () => {
    expect(COMPARE_ANGLES.map(angle => angle.label)).toEqual([
      'Big-picture differences',
      'Which is steadier vs. faster-growing?',
      'What a beginner should weigh',
    ]);

    const overview = buildCompareUserPrompt('overview', [APPLE, MICROSOFT]);
    expect(overview).toContain('Apple (AAPL) and Microsoft (MSFT)');
    expect(overview).toMatch(/plain everyday English/i);

    const stability = buildCompareUserPrompt('stability', [
      APPLE,
      MICROSOFT,
      SPACEX,
    ]);
    expect(stability).toContain('Apple (AAPL)');
    expect(stability).toContain('Microsoft (MSFT)');
    expect(stability).toContain('Space Exploration Technologies (SPCX)');
    expect(stability).toMatch(/steadier/i);

    const beginner = buildCompareUserPrompt('beginner', [APPLE, MICROSOFT]);
    expect(beginner).toMatch(/Do not tell me what to buy or sell/i);
  });
});

describe('streamCompareSummary', () => {
  it('streams chunks through the provided chat function', async () => {
    const chat = vi.fn(async ({onText}: ChatRequest) => {
      onText('**Quick takeaway:** ');
      onText('Microsoft is growing faster.');
      return 'complete' as const;
    });

    const received: string[] = [];
    const ending = await streamCompareSummary({
      connection: CONNECTION,
      context: {stocks: [APPLE, MICROSOFT], usesSampleData: true},
      angleId: 'stability',
      onText: chunk => received.push(chunk),
      chat,
    });

    expect(ending).toBe('complete');
    expect(received.join('')).toBe(
      '**Quick takeaway:** Microsoft is growing faster.',
    );
    const request = chat.mock.calls[0]?.[0] as ChatRequest;
    expect(request.connection).toBe(CONNECTION);
    expect(request.system).toContain('Microsoft Corporation (MSFT');
    expect(request.messages).toHaveLength(1);
    expect(request.messages[0].content).toMatch(/steadier/i);
  });
});
