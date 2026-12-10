import {describe, expect, it, vi} from 'vitest';
import type {NewsArticle, Overview} from '../../data/research';
import {clearAllLocalData} from '../local_data';
import {AiError} from './chat';
import type {ChatRequest} from './chat';
import type {AiConnection} from './connection';
import {
  BRIEF_CACHE_LIFETIME_MS,
  WATCHLIST_BRIEF_KEY,
  WATCHLIST_BRIEF_SYSTEM_PROMPT,
  buildWatchlistBriefPrompt,
  generateWatchlistBrief,
  readCachedWatchlistBrief,
  saveCachedWatchlistBrief,
  watchlistBriefSignature,
} from './watchlist_brief';
import type {WatchlistBriefStock} from './watchlist_brief';

const CONNECTION: AiConnection = {
  provider: 'anthropic',
  apiKey: 'sk-ant-test',
  model: 'claude-haiku-5-5',
  persistence: 'device',
};

const APPLE_OVERVIEW: Overview = {
  price: 231.45,
  dayChange: 0.014,
  weekChange: 0.032,
  marketCap: 3_450_000_000_000,
  peRatio: 34.8,
  revenueGrowth: 0.061,
  industry: 'Consumer Electronics',
  asOf: '2026-10-20T20:00:00Z',
};

const HEADLINES: NewsArticle[] = [
  {
    id: '1',
    headline: 'Apple launches faster Mac chips',
    publisher: 'Reuters',
    publishedAt: '2026-10-20T14:00:00Z',
    url: 'https://example.com/1',
  },
  {
    id: '2',
    headline: 'Services revenue hits new high',
    publisher: 'CNBC',
    publishedAt: '2026-10-19T12:00:00Z',
    url: 'https://example.com/2',
  },
  {
    id: '3',
    headline: 'Third headline should be trimmed out',
    publisher: 'Bloomberg',
    publishedAt: '2026-10-18T10:00:00Z',
    url: 'https://example.com/3',
  },
];

describe('watchlistBriefSignature', () => {
  it('is order-independent and deduplicates tickers', () => {
    expect(watchlistBriefSignature(['MSFT', 'AAPL'])).toBe('AAPL,MSFT');
    expect(watchlistBriefSignature(['aapl', 'MSFT', 'AAPL'])).toBe('AAPL,MSFT');
    expect(watchlistBriefSignature(['AAPL', 'MSFT', 'NVDA'])).toBe(
      'AAPL,MSFT,NVDA',
    );
  });
});

describe('buildWatchlistBriefPrompt', () => {
  it('injects prices, moves, highlights, notes, and at most 2 headlines per stock', () => {
    const stocks: WatchlistBriefStock[] = [
      {
        ticker: 'AAPL',
        name: 'Apple Inc.',
        overview: APPLE_OVERVIEW,
        note: 'Watching services growth before next earnings.',
        headlines: HEADLINES,
      },
      {
        ticker: 'RIVN',
        name: 'Rivian Automotive',
      },
    ];

    const prompt = buildWatchlistBriefPrompt(stocks, true);
    expect(prompt).toContain('illustrative sample data');
    expect(prompt).toContain('### AAPL (Apple Inc.)');
    expect(prompt).toContain('$231.45 (today +1.4%, past week +3.2%)');
    expect(prompt).toContain('Consumer Electronics');
    expect(prompt).toContain('P/E 34.8');
    expect(prompt).toContain('Watching services growth before next earnings.');
    expect(prompt).toContain('Apple launches faster Mac chips');
    expect(prompt).toContain('Services revenue hits new high');
    expect(prompt).not.toContain('Third headline should be trimmed out');
    expect(prompt).toContain('### RIVN (Rivian Automotive)');
    expect(prompt).toContain('Latest price: not available right now');
  });
});

describe('generateWatchlistBrief', () => {
  it('streams chunks, passes the beginner system prompt, and returns a cacheable brief', async () => {
    const chunks: string[] = [];
    const chat = vi.fn(async ({onText}: ChatRequest) => {
      onText('Most of your watched companies edged higher today.\n\n');
      onText('- **AAPL (Apple):** Up gently on steady demand.');
      return 'complete' as const;
    });

    const result = await generateWatchlistBrief({
      connection: CONNECTION,
      stocks: [
        {ticker: 'MSFT', name: 'Microsoft Corporation'},
        {ticker: 'AAPL', name: 'Apple Inc.', overview: APPLE_OVERVIEW},
      ],
      onText: (_chunk, full) => chunks.push(full),
      chat,
    });

    expect(chunks).toHaveLength(2);
    expect(result.signature).toBe('AAPL,MSFT');
    expect(result.model).toBe('claude-haiku-5-5');
    expect(result.text).toContain('**AAPL (Apple):**');
    expect(Date.parse(result.generatedAt)).not.toBeNaN();

    const sent = chat.mock.calls[0]?.[0];
    expect(sent?.system).toBe(WATCHLIST_BRIEF_SYSTEM_PROMPT);
    expect(sent?.connection).toBe(CONNECTION);
  });

  it('credits the model that actually wrote the briefing', async () => {
    const chat = vi.fn(async ({onText, onModel}: ChatRequest) => {
      onModel?.('gemini-3.1-flash-lite');
      onText('A quiet day.');
      return 'complete' as const;
    });

    const result = await generateWatchlistBrief({
      connection: CONNECTION,
      stocks: [{ticker: 'AAPL', name: 'Apple Inc.'}],
      chat,
    });

    expect(result.model).toBe('gemini-3.1-flash-lite');
  });

  it('throws AiError when the model returns only whitespace', async () => {
    const chat = vi.fn(async ({onText}: ChatRequest) => {
      onText('   ');
      return 'complete' as const;
    });

    await expect(
      generateWatchlistBrief({
        connection: CONNECTION,
        stocks: [{ticker: 'AAPL'}],
        chat,
      }),
    ).rejects.toThrow(AiError);
  });
});

describe('watchlist brief cache', () => {
  const generatedAt = '2026-10-20T15:00:00.000Z';
  const generatedMs = Date.parse(generatedAt);

  it('reuses a cached brief within 4 hours regardless of ticker order', () => {
    const brief = {
      signature: watchlistBriefSignature(['AAPL', 'MSFT']),
      text: 'Calm day across your watchlist.',
      model: 'claude-haiku-5-5',
      generatedAt,
    };
    saveCachedWatchlistBrief(brief);

    expect(WATCHLIST_BRIEF_KEY).toBe('tickerlens.watchlistBrief');
    expect(
      readCachedWatchlistBrief(['MSFT', 'AAPL'], generatedMs + 60_000),
    ).toEqual(brief);
  });

  it('invalidates the cache after 4 hours or when the watched ticker set changes', () => {
    const brief = {
      signature: watchlistBriefSignature(['AAPL', 'MSFT']),
      text: 'Calm day across your watchlist.',
      model: 'claude-haiku-5-5',
      generatedAt,
    };
    saveCachedWatchlistBrief(brief);

    // Expired after 4 hours.
    expect(
      readCachedWatchlistBrief(
        ['AAPL', 'MSFT'],
        generatedMs + BRIEF_CACHE_LIFETIME_MS,
      ),
    ).toBeUndefined();

    // Ticker added -> invalidated.
    expect(
      readCachedWatchlistBrief(['AAPL', 'MSFT', 'NVDA'], generatedMs + 60_000),
    ).toBeUndefined();

    // Ticker removed -> invalidated.
    expect(
      readCachedWatchlistBrief(['AAPL'], generatedMs + 60_000),
    ).toBeUndefined();
  });

  it('is cleared automatically by clearAllLocalData()', () => {
    saveCachedWatchlistBrief({
      signature: 'AAPL',
      text: 'Apple had a steady week.',
      model: 'gpt-6-luna',
      generatedAt,
    });
    expect(
      readCachedWatchlistBrief(['AAPL'], generatedMs + 1000),
    ).toBeDefined();

    clearAllLocalData();
    expect(
      readCachedWatchlistBrief(['AAPL'], generatedMs + 1000),
    ).toBeUndefined();
  });
});
