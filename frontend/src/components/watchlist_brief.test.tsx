import {screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {AiError} from '../lib/ai/chat';
import type {ChatRequest} from '../lib/ai/chat';
import {AI_CONNECTION_KEY} from '../lib/ai/connection';
import {renderWithProviders} from '../test/render';
import {WatchlistBrief} from './watchlist_brief';
import type {WatchlistBriefEntry} from './watchlist_brief';

const streamChat = vi.hoisted(() => vi.fn());

vi.mock('../lib/ai/chat', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/ai/chat')>()),
  streamChat,
}));

function connectAi() {
  localStorage.setItem(
    AI_CONNECTION_KEY,
    JSON.stringify({
      provider: 'anthropic',
      apiKey: 'sk-ant-test',
      model: 'claude-haiku-5-5',
      persistence: 'device',
    }),
  );
}

const ENTRIES: WatchlistBriefEntry[] = [
  {
    item: {
      ticker: 'AAPL',
      note: 'Watching services revenue.',
      addedAt: '2026-10-10T10:00:00.000Z',
    },
    company: {ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ'},
    overview: {
      price: 231.45,
      dayChange: 0.012,
      weekChange: 0.025,
      industry: 'Consumer Electronics',
      asOf: '2026-10-20T20:00:00Z',
    },
  },
  {
    item: {
      ticker: 'NKE',
      note: '',
      addedAt: '2026-10-11T10:00:00.000Z',
    },
    company: {ticker: 'NKE', name: 'Nike, Inc.', exchange: 'NYSE'},
    overview: {
      price: 82.1,
      dayChange: -0.008,
      weekChange: -0.021,
      industry: 'Footwear & Apparel',
      asOf: '2026-10-20T20:00:00Z',
    },
  },
];

describe('WatchlistBrief', () => {
  beforeEach(() => {
    streamChat.mockReset();
  });

  it('offers to connect an AI when none is connected and never auto-runs', () => {
    renderWithProviders(<WatchlistBrief entries={ENTRIES} />);
    expect(screen.getByRole('link', {name: 'Connect your AI'})).toHaveAttribute(
      'href',
      '/settings',
    );
    expect(streamChat).not.toHaveBeenCalled();
  });

  it('runs only on demand, streams the plain-English briefing, and caches it', async () => {
    connectAi();
    streamChat.mockImplementation(async ({onText}: ChatRequest) => {
      onText('Mixed day across your two watched companies.\n\n');
      onText('- **AAPL (Apple):** Edged up on steady demand.\n');
      onText('- **NKE (Nike):** Slipped slightly after a lower outlook.');
      return 'complete';
    });

    const user = userEvent.setup();
    const first = renderWithProviders(<WatchlistBrief entries={ENTRIES} />);
    expect(streamChat).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', {name: 'Write today’s briefing'}),
    );

    expect(
      await screen.findByText(/Mixed day across your two watched companies/),
    ).toBeVisible();
    expect(screen.getByText(/Edged up on steady demand/)).toBeVisible();
    expect(screen.getByText(/Written by Claude Haiku 5\.5/)).toBeVisible();
    expect(screen.getByRole('button', {name: 'Regenerate'})).toBeVisible();

    // Prompt included both stocks, user note and sample headlines.
    const sent = streamChat.mock.calls[0]?.[0] as ChatRequest;
    expect(sent.messages[0]?.content).toContain('Watching services revenue.');
    expect(sent.messages[0]?.content).toContain('NKE (Nike, Inc.)');

    // Remounting with the same ticker set uses the cache without re-calling AI.
    first.unmount();
    renderWithProviders(<WatchlistBrief entries={[...ENTRIES].reverse()} />);
    expect(
      screen.getByText(/Mixed day across your two watched companies/),
    ).toBeVisible();
    expect(streamChat).toHaveBeenCalledTimes(1);
  });

  it('invalidates the cached briefing when the watched ticker set changes', async () => {
    connectAi();
    streamChat.mockImplementation(async ({onText}: ChatRequest) => {
      onText('Briefing for two companies.');
      return 'complete';
    });

    const user = userEvent.setup();
    const first = renderWithProviders(<WatchlistBrief entries={ENTRIES} />);
    await user.click(
      screen.getByRole('button', {name: 'Write today’s briefing'}),
    );
    expect(
      await screen.findByText('Briefing for two companies.'),
    ).toBeVisible();

    first.unmount();
    renderWithProviders(<WatchlistBrief entries={[ENTRIES[0]]} />);
    expect(
      screen.getByRole('button', {name: 'Write today’s briefing'}),
    ).toBeVisible();
    expect(
      screen.queryByText('Briefing for two companies.'),
    ).not.toBeInTheDocument();
  });

  it('supports stopping an in-flight briefing', async () => {
    connectAi();
    streamChat.mockImplementation(
      ({signal, onText}: ChatRequest) =>
        new Promise((_resolve, reject) => {
          onText('Starting your briefing…');
          signal?.addEventListener('abort', () => {
            reject(new AiError('aborted', 'Aborted'));
          });
        }),
    );

    const user = userEvent.setup();
    renderWithProviders(<WatchlistBrief entries={ENTRIES} />);
    await user.click(
      screen.getByRole('button', {name: 'Write today’s briefing'}),
    );

    expect(await screen.findByText('Starting your briefing…')).toBeVisible();
    await user.click(screen.getByRole('button', {name: 'Stop'}));

    expect(
      await screen.findByRole('button', {name: 'Write today’s briefing'}),
    ).toBeVisible();
  });

  it('shows a clear alert and lets the user retry when the AI fails', async () => {
    connectAi();
    streamChat.mockRejectedValueOnce(new AiError('rate-limit', 'Too fast'));
    streamChat.mockImplementationOnce(async ({onText}: ChatRequest) => {
      onText('Recovered briefing.');
      return 'complete';
    });

    const user = userEvent.setup();
    renderWithProviders(<WatchlistBrief entries={ENTRIES} />);
    await user.click(
      screen.getByRole('button', {name: 'Write today’s briefing'}),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Too many questions too quickly/,
    );
    await user.click(screen.getByRole('button', {name: 'Try again'}));
    expect(await screen.findByText('Recovered briefing.')).toBeVisible();
  });
});
