import {screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {useLocation} from 'react-router';
import {describe, expect, it} from 'vitest';
import {SampleResearchClient} from '../data/sample_research_client';
import {addToWatchlist} from '../lib/watchlist';
import {renderWithProviders} from '../test/render';
import {ComparePage} from './compare_page';

function SearchProbe() {
  const {search} = useLocation();
  return <div data-testid="current-search">{search}</div>;
}

function renderCompare(
  route = '/compare',
  client = new SampleResearchClient(),
) {
  return renderWithProviders(
    <>
      <ComparePage />
      <SearchProbe />
    </>,
    {
      client,
      route,
      path: '/compare',
    },
  );
}

describe('ComparePage', () => {
  it('shows starter matchups when no stocks are selected and loads a matchup on click', async () => {
    const user = userEvent.setup();
    renderCompare();

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Compare companies side by side',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/made up for the prototype/)).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {name: /Apple vs\. Microsoft/i}),
    );

    const pills = await screen.findByRole('list', {name: 'Selected companies'});
    expect(within(pills).getByText('AAPL')).toBeInTheDocument();
    expect(within(pills).getByText('MSFT')).toBeInTheDocument();
    expect(
      new URLSearchParams(
        screen.getByTestId('current-search').textContent ?? '',
      ).get('tickers'),
    ).toBe('AAPL,MSFT');

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'How their prices moved',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Side-by-side numbers',
      }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Compare AAPL vs. MSFT · TickerLens');
  });

  it('normalizes, deduplicates, and caps URL tickers at 3 companies', async () => {
    renderCompare('/compare?tickers=aapl,msft,AAPL,nvda,tsla');

    const pills = await screen.findByRole('list', {name: 'Selected companies'});
    expect(within(pills).getAllByRole('listitem')).toHaveLength(3);
    expect(within(pills).getByText('AAPL')).toBeInTheDocument();
    expect(within(pills).getByText('MSFT')).toBeInTheDocument();
    expect(within(pills).getByText('NVDA')).toBeInTheDocument();
    expect(within(pills).queryByText('TSLA')).not.toBeInTheDocument();

    // Search input is hidden once 3 companies are selected.
    expect(
      screen.queryByRole('combobox', {name: 'Add a company to compare'}),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Comparing 3 companies \(maximum\)/),
    ).toBeInTheDocument();
  });

  it('lets the user add a company via search and remove a selected company', async () => {
    const user = userEvent.setup();
    renderCompare('/compare?tickers=AAPL');

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: /Add one more company to compare with Apple/,
      }),
    ).toBeInTheDocument();

    const search = screen.getByRole('combobox', {
      name: 'Add a company to compare',
    });
    await user.type(search, 'nike{Enter}');

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Side-by-side numbers',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {name: 'Remove NKE from comparison'}),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {name: 'Remove NKE from comparison'}),
    );
    expect(
      screen.queryByRole('heading', {level: 2, name: 'Side-by-side numbers'}),
    ).not.toBeInTheDocument();
  });

  it('offers a 1-click Compare your watchlist chip when at least 2 tickers are watched', async () => {
    addToWatchlist('KO');
    addToWatchlist('NKE');
    addToWatchlist('SBUX');
    const user = userEvent.setup();
    renderCompare();

    const chip = screen.getByRole('button', {name: /Compare your watchlist/i});
    expect(chip).toBeVisible();

    await user.click(chip);

    const pills = await screen.findByRole('list', {name: 'Selected companies'});
    expect(within(pills).getByText('SBUX')).toBeInTheDocument();
    expect(within(pills).getByText('NKE')).toBeInTheDocument();
    expect(within(pills).getByText('KO')).toBeInTheDocument();
  });

  it('notes an unknown ticker without crashing the page', async () => {
    renderCompare('/compare?tickers=AAPL,ZZZZ');

    expect(
      await screen.findByText(/No company found for ZZZZ/),
    ).toBeInTheDocument();
  });
});
