import {screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {AiError} from '../lib/ai/chat';
import type {ChatRequest} from '../lib/ai/chat';
import type {ComparedStock} from '../lib/ai/compare_summary';
import {saveConnection} from '../lib/ai/connection';
import type {AiConnection} from '../lib/ai/connection';
import {renderWithProviders} from '../test/render';
import {CompareAi} from './compare_ai';

const streamChat = vi.hoisted(() => vi.fn());

vi.mock('../lib/ai/chat', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/ai/chat')>()),
  streamChat,
}));

const CONNECTION: AiConnection = {
  provider: 'anthropic',
  apiKey: 'sk-ant-test',
  model: 'claude-opus-5-5',
  persistence: 'device',
};

const STOCKS: ComparedStock[] = [
  {
    company: {ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ'},
    overview: {price: 231.45, asOf: '2026-10-20T20:00:00Z'},
  },
  {
    company: {
      ticker: 'MSFT',
      name: 'Microsoft Corporation',
      exchange: 'NASDAQ',
    },
    overview: {price: 512.3, asOf: '2026-10-20T20:00:00Z'},
  },
];

describe('CompareAi', () => {
  beforeEach(() => {
    streamChat.mockReset();
  });

  it('shows a calm connect card when no AI provider is connected', () => {
    renderWithProviders(<CompareAi stocks={STOCKS} usesSampleData />);

    expect(
      screen.getByRole('heading', {name: /Want a plain-English AI comparison/}),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', {name: 'Connect your AI'})).toHaveAttribute(
      'href',
      '/settings',
    );
    expect(streamChat).not.toHaveBeenCalled();
  });

  it('runs only on demand, streams markdown answer, and shows the AI disclaimer', async () => {
    saveConnection(CONNECTION);
    streamChat.mockImplementation(async ({onText}: ChatRequest) => {
      onText(
        '**Bottom line:** Microsoft is growing faster.\n\n- **Apple** is steady.',
      );
      return 'complete';
    });
    const user = userEvent.setup();
    renderWithProviders(<CompareAi stocks={STOCKS} usesSampleData />);

    // Never spends credits automatically on render.
    expect(streamChat).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', {
        name: 'Which is steadier vs. faster-growing?',
      }),
    );

    expect(await screen.findByText('Bottom line:')).toHaveProperty(
      'tagName',
      'STRONG',
    );
    expect(screen.getByText(/Microsoft is growing faster\./)).toBeVisible();
    expect(screen.getByText(/not investment advice/i)).toBeVisible();

    const [request] = streamChat.mock.calls[0] as [ChatRequest];
    expect(request.system).toContain('Apple Inc. (AAPL');
    expect(request.system).toContain('Microsoft Corporation (MSFT');
    expect(request.messages[0].content).toMatch(/steadier/i);
  });

  it('supports stopping an in-flight comparison and retrying after an error', async () => {
    saveConnection(CONNECTION);
    streamChat.mockImplementationOnce(async ({onText}: ChatRequest) => {
      onText('Partial comparison');
      throw new AiError('aborted', 'stopped');
    });
    const user = userEvent.setup();
    renderWithProviders(<CompareAi stocks={STOCKS} />);

    await user.click(screen.getByRole('button', {name: 'Compare with AI'}));
    expect(
      await screen.findByText('You stopped this comparison.'),
    ).toBeVisible();

    streamChat.mockRejectedValueOnce(new AiError('quota', 'out of credit'));
    await user.click(screen.getByRole('button', {name: 'Try again'}));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/out of API credit/i);
    expect(
      screen.getByRole('link', {name: /Open Anthropic billing/i}),
    ).toBeVisible();
  });
});
