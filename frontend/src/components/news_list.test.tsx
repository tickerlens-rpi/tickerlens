import {screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it, vi} from 'vitest';
import type {Company, NewsArticle} from '../data/research';
import {SampleResearchClient} from '../data/sample_research_client';
import {renderWithProviders} from '../test/render';
import {NewsList} from './news_list';

const MICROSOFT: Company = {
  ticker: 'MSFT',
  name: 'Microsoft Corporation',
  exchange: 'NASDAQ',
};

function listItemOf(element: HTMLElement): HTMLElement {
  const item = element.closest('li');
  if (!item) {
    throw new Error('Expected the element to sit in a list item');
  }
  return item;
}

describe('NewsList', () => {
  it('lists five articles from at least two publishers (F5)', async () => {
    renderWithProviders(<NewsList company={MICROSOFT} />);

    const items = within(await screen.findByRole('list')).getAllByRole(
      'listitem',
    );
    expect(items).toHaveLength(5);
    const publishers = new Set(
      items.map(
        item => item.querySelector('.news__meta')?.textContent?.split(' ·')[0],
      ),
    );
    expect(publishers.size).toBeGreaterThan(1);
  });

  it('links each headline to the original article in a new tab', async () => {
    renderWithProviders(<NewsList company={MICROSOFT} />);

    const link = await screen.findByRole('link', {
      name: /Microsoft’s cloud revenue keeps climbing/,
    });
    expect(link).toHaveAttribute(
      'href',
      'https://example.com/sample-news/msft-cloud-ai',
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAccessibleName(/opens in a new tab/);
    expect(
      within(listItemOf(link)).getByText(/Demo Daily ·/),
    ).toHaveTextContent('Demo Daily · Oct 15, 2026');
  });

  it('says when there is no news', async () => {
    const client = new SampleResearchClient();
    vi.spyOn(client, 'getNews').mockResolvedValue([]);
    renderWithProviders(<NewsList company={MICROSOFT} />, {client});

    expect(
      await screen.findByText('No recent news about Microsoft yet.'),
    ).toBeInTheDocument();
  });

  it('shows summary snippets, expands beyond five articles and wires Ask AI', async () => {
    const user = userEvent.setup();
    const onAskAi = vi.fn();
    const extraArticles: NewsArticle[] = Array.from({length: 7}, (_, i) => ({
      id: `https://example.com/a-${i}`,
      headline: `Story ${i + 1}`,
      publisher: i % 2 === 0 ? 'Reuters' : 'CNBC',
      publishedAt: `2026-10-1${i}`,
      url: `https://example.com/a-${i}`,
      summary: `Short summary for story ${i + 1}.`,
    }));
    const client = new SampleResearchClient();
    vi.spyOn(client, 'getNews').mockResolvedValue(extraArticles);

    renderWithProviders(<NewsList company={MICROSOFT} onAskAi={onAskAi} />, {
      client,
    });

    const list = await screen.findByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('Short summary for story 1.')).toBeVisible();

    await user.click(
      screen.getByRole('button', {name: 'Show 2 more articles'}),
    );
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);

    const askButtons = screen.getAllByRole('button', {name: 'Ask AI'});
    await user.click(askButtons[0]);
    expect(onAskAi).toHaveBeenCalledWith(expect.stringContaining('Story 1'));
  });
});
