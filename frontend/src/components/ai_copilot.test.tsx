import {screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {Company} from '../data/research';
import type {ChatRequest} from '../lib/ai/chat';
import {AI_CONNECTION_KEY} from '../lib/ai/connection';
import {renderWithProviders} from '../test/render';
import {AiCopilot} from './ai_copilot';

const streamChat = vi.hoisted(() => vi.fn());

vi.mock('../lib/ai/chat', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/ai/chat')>()),
  streamChat,
}));

const APPLE: Company = {ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ'};

function connect() {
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

describe('AiCopilot', () => {
  beforeEach(() => {
    streamChat.mockReset();
  });

  it('shows AI Brief by default and switches tabs with keyboard arrows', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AiCopilot
        company={APPLE}
        context={{
          company: APPLE,
          overview: {price: 231.45, asOf: '2026-10-20T20:00:00Z'},
          usesSampleData: true,
        }}
      />,
    );

    const briefTab = screen.getByRole('tab', {name: 'AI Brief'});
    const askTab = screen.getByRole('tab', {name: 'Ask AI'});
    expect(briefTab).toHaveAttribute('aria-selected', 'true');
    expect(askTab).toHaveAttribute('aria-selected', 'false');
    expect(
      await screen.findByRole('heading', {level: 2, name: 'What’s happening'}),
    ).toBeVisible();

    briefTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(askTab).toHaveAttribute('aria-selected', 'true');
    expect(askTab).toHaveFocus();
    expect(screen.getByRole('link', {name: 'Connect your AI'})).toHaveAttribute(
      'href',
      '/settings',
    );
  });

  it('auto-switches to Ask AI and injects live company context on pendingPrompt', async () => {
    connect();
    streamChat.mockImplementation(async ({onText}: ChatRequest) => {
      onText('Apple keeps about 25 cents per dollar of sales.');
      return 'complete';
    });

    renderWithProviders(
      <AiCopilot
        company={APPLE}
        context={{
          company: APPLE,
          overview: {
            price: 231.45,
            netMargin: 0.248,
            asOf: '2026-10-20T20:00:00Z',
          },
          usesSampleData: false,
        }}
        pendingPrompt={{id: 1, text: 'Explain profit margin for Apple'}}
      />,
    );

    expect(screen.getByRole('tab', {name: 'Ask AI'})).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(
      await screen.findByText(
        'Apple keeps about 25 cents per dollar of sales.',
      ),
    ).toBeVisible();
    const [request] = streamChat.mock.calls[0] as [ChatRequest];
    expect(request.system).toContain('$231.45');
    expect(request.system).toContain('Net profit margin: 24.8%');
  });
});
