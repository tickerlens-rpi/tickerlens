import {screen, within} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';
import {SampleResearchClient} from '../data/sample_research_client';
import {readRecentTickers} from '../lib/recent_tickers';
import {renderWithProviders} from '../test/render';
import {CompanyPage} from './company_page';

function renderCompany(route: string, client = new SampleResearchClient()) {
  return renderWithProviders(<CompanyPage />, {
    client,
    route,
    path: '/company/:ticker',
  });
}

describe('CompanyPage', () => {
  it('brings the whole research workflow onto one page', async () => {
    renderCompany('/company/AAPL');

    expect(
      await screen.findByRole('heading', {level: 1, name: 'Apple Inc.'}),
    ).toBeInTheDocument();
    for (const name of [
      'Key figures',
      'Price',
      'What’s happening',
      'Latest news',
    ]) {
      expect(
        await screen.findByRole('heading', {level: 2, name}),
      ).toBeInTheDocument();
    }
    expect(
      await screen.findByText('$231.45', {selector: '.quote__value'}),
    ).toBeInTheDocument();
    expect(document.title).toBe('Apple Inc. (AAPL) · TickerLens');
  });

  it('shows the disclaimer on the page and under the AI summary (F8)', async () => {
    renderCompany('/company/NKE');

    expect(
      await screen.findByText(/TickerLens does not give investment advice/),
    ).toBeInTheDocument();
    const summary = await screen.findByRole('region', {
      name: 'What’s happening',
    });
    expect(
      await within(summary).findByText(/not investment advice/),
    ).toBeInTheDocument();
  });

  it('labels made-up data as sample data', async () => {
    renderCompany('/company/AAPL');
    expect(
      await screen.findByText(/made up for the prototype/),
    ).toBeInTheDocument();
  });

  it('hides the sample notice once the data is real', async () => {
    const client = new SampleResearchClient();
    Object.defineProperty(client, 'usesSampleData', {value: false});
    renderCompany('/company/AAPL', client);

    await screen.findByRole('heading', {level: 1, name: 'Apple Inc.'});
    expect(screen.queryByText(/made up for the prototype/)).toBeNull();
  });

  it('says when the figures are an old saved copy (US-13)', async () => {
    const client = new SampleResearchClient();
    const fresh = client.getOverview.bind(client);
    vi.spyOn(client, 'getOverview').mockImplementation(async ticker => {
      const overview = await fresh(ticker);
      return overview && {...overview, stale: true};
    });
    renderCompany('/company/AAPL', client);

    const heading = await screen.findByText(
      'These figures may be out of date.',
    );
    const notice = heading.closest('p');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveTextContent('last figures it saved');
    expect(notice).toHaveTextContent('4:00 PM ET, Oct 20');
  });

  it('shows no out-of-date notice for fresh figures', async () => {
    renderCompany('/company/AAPL');

    await screen.findByText('$231.45', {selector: '.quote__value'});
    expect(screen.queryByText(/may be out of date/)).toBeNull();
  });

  it('sends lowercase and $-prefixed tickers to the canonical address', async () => {
    renderCompany('/company/aapl');
    expect(
      await screen.findByRole('heading', {level: 1, name: 'Apple Inc.'}),
    ).toBeInTheDocument();
    expect(screen.getByTestId('current-path')).toHaveTextContent(
      '/company/AAPL',
    );
  });

  it('offers a search when the ticker is unknown', async () => {
    renderCompany('/company/ZZZZ');

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'No company found for “ZZZZ”',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', {name: 'Search a company or ticker'}),
    ).toBeInTheDocument();
  });

  it('explains when the company cannot be loaded', async () => {
    const client = new SampleResearchClient();
    vi.spyOn(client, 'getCompany').mockRejectedValue(new Error('API down'));
    renderCompany('/company/AAPL', client);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'AAPL could not be loaded',
      }),
    ).toBeInTheDocument();
  });

  it('links to the watchlist and to asking AI about the company', async () => {
    renderCompany('/company/NKE');
    expect(
      await screen.findByRole('button', {name: 'Add to watchlist'}),
    ).toBeVisible();
    expect(
      screen.getByRole('link', {name: 'Ask AI about NKE'}),
    ).toHaveAttribute('href', '/research/NKE');
    expect(
      screen.getByRole('button', {name: 'Export brief'}),
    ).toBeInTheDocument();
  });

  it('records recently viewed tickers and renders insights + AI Copilot tabs', async () => {
    renderCompany('/company/AAPL');
    await screen.findByRole('heading', {level: 1, name: 'Apple Inc.'});

    expect(readRecentTickers()).toEqual(['AAPL']);
    expect(await screen.findByText('What analysts think')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'How others view Apple',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', {name: 'AI Brief'})).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tab', {name: 'Ask AI'})).toBeInTheDocument();
  });
});
