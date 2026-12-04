import {screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, describe, expect, it, vi} from 'vitest';
import type {
  Company,
  Overview,
  PricePoint,
  ResearchClient,
} from '../data/research';
import {SampleResearchClient} from '../data/sample_research_client';
import {
  addToWatchlist,
  exportWatchlistJson,
  readWatchlist,
} from '../lib/watchlist';
import {renderWithProviders} from '../test/render';
import {WatchlistPage} from './watchlist_page';

interface FakeCompanyEntry {
  company: Company;
  overview: Overview;
  history: PricePoint[];
}

const FAKE_DATA: Record<string, FakeCompanyEntry> = {
  AAPL: {
    company: {ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ'},
    overview: {
      price: 230.5,
      dayChange: 0.015,
      weekChange: 0.032,
      industry: 'Consumer Electronics',
      asOf: '2026-10-20T20:00:00Z',
    },
    history: [
      {date: '2026-10-14', close: 223.4},
      {date: '2026-10-15', close: 225.1},
      {date: '2026-10-16', close: 227.0},
      {date: '2026-10-19', close: 227.1},
      {date: '2026-10-20', close: 230.5},
    ],
  },
  MSFT: {
    company: {
      ticker: 'MSFT',
      name: 'Microsoft Corporation',
      exchange: 'NASDAQ',
    },
    overview: {
      price: 420.0,
      dayChange: 0.031,
      weekChange: 0.012,
      industry: 'Software',
      asOf: '2026-10-20T20:00:00Z',
    },
    history: [
      {date: '2026-10-14', close: 415.0},
      {date: '2026-10-15', close: 417.0},
      {date: '2026-10-16', close: 418.2},
      {date: '2026-10-19', close: 407.4},
      {date: '2026-10-20', close: 420.0},
    ],
  },
  NKE: {
    company: {ticker: 'NKE', name: 'Nike, Inc.', exchange: 'NYSE'},
    overview: {
      price: 81.2,
      dayChange: -0.024,
      weekChange: -0.045,
      industry: 'Footwear & Apparel',
      asOf: '2026-10-20T20:00:00Z',
    },
    history: [
      {date: '2026-10-14', close: 85.0},
      {date: '2026-10-15', close: 84.1},
      {date: '2026-10-16', close: 83.4},
      {date: '2026-10-19', close: 83.2},
      {date: '2026-10-20', close: 81.2},
    ],
  },
  NVDA: {
    company: {ticker: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ'},
    overview: {
      price: 138.0,
      dayChange: 0.004,
      weekChange: 0.068,
      industry: 'Semiconductors',
      asOf: '2026-10-20T20:00:00Z',
    },
    history: [
      {date: '2026-10-14', close: 129.2},
      {date: '2026-10-15', close: 131.5},
      {date: '2026-10-16', close: 134.0},
      {date: '2026-10-19', close: 137.4},
      {date: '2026-10-20', close: 138.0},
    ],
  },
};

function makeFakeClient(usesSampleData = false): ResearchClient {
  const sample = new SampleResearchClient();
  return {
    usesSampleData,
    searchCompanies: query => sample.searchCompanies(query),
    getCompany: async ticker => FAKE_DATA[ticker]?.company,
    getOverview: async ticker => FAKE_DATA[ticker]?.overview,
    getPriceHistory: async ticker => FAKE_DATA[ticker]?.history ?? [],
    getNews: async () => [],
    getNewsSummary: async () => undefined,
  };
}

describe('WatchlistPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows starter popular chips when empty and populates the dashboard in one click', async () => {
    const user = userEvent.setup();
    renderWithProviders(<WatchlistPage />, {client: makeFakeClient(true)});

    expect(
      screen.getByRole('heading', {name: /stocks you’re watching/i}),
    ).toBeInTheDocument();
    expect(screen.getByText('Add popular companies to try')).toBeVisible();

    const starters = screen.getByRole('list', {
      name: 'Popular companies to add',
    });
    expect(within(starters).getAllByRole('button')).toHaveLength(4);

    await user.click(within(starters).getByRole('button', {name: /AAPL/}));

    const list = await screen.findByRole('list', {name: 'Watchlist'});
    expect(within(list).getByRole('link', {name: 'AAPL'})).toHaveAttribute(
      'href',
      '/company/AAPL',
    );
    expect(await within(list).findByText('Apple Inc.')).toBeVisible();
    expect(within(list).getByText('Consumer Electronics')).toBeVisible();
    expect(within(list).getByText('$230.50')).toBeVisible();
    expect(within(list).getByText(/\+1\.5% today/)).toBeVisible();
    expect(within(list).getByText(/\+3\.2% this week/)).toBeVisible();
    expect(
      within(list).getByRole('img', {name: /AAPL 7-day price trend/i}),
    ).toHaveClass('watch-sparkline--up');
    expect(screen.getByText(/Sample data\./)).toBeVisible();
  });

  it('shows loading placeholders before live snapshots resolve', async () => {
    addToWatchlist('AAPL');
    let resolveAll: (() => void) | undefined;
    const gate = new Promise<void>(resolve => {
      resolveAll = resolve;
    });
    const base = makeFakeClient(false);
    const slowClient: ResearchClient = {
      ...base,
      getCompany: async ticker => {
        await gate;
        return base.getCompany(ticker);
      },
      getOverview: async ticker => {
        await gate;
        return base.getOverview(ticker);
      },
      getPriceHistory: async (ticker, range) => {
        await gate;
        return base.getPriceHistory(ticker, range);
      },
    };

    renderWithProviders(<WatchlistPage />, {client: slowClient});

    expect(
      screen.getByText('Loading latest price for AAPL'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Watching 1 company · Loading today’s prices/),
    ).toBeVisible();

    resolveAll?.();

    expect(await screen.findByText('Apple Inc.')).toBeVisible();
    expect(screen.getByText('Watching 1 company · 1 up today')).toBeVisible();
    expect(screen.queryByText(/Sample data\./)).not.toBeInTheDocument();
  });

  it('summarizes up/down moves and sorts by recent, day move, week move, and name', async () => {
    addToWatchlist('NKE');
    addToWatchlist('AAPL');
    addToWatchlist('MSFT');
    addToWatchlist('NVDA');

    const user = userEvent.setup();
    renderWithProviders(<WatchlistPage />, {client: makeFakeClient(false)});

    expect(
      await screen.findByText('Watching 4 companies · 3 up today, 1 down'),
    ).toBeVisible();

    const list = screen.getByRole('list', {name: 'Watchlist'});
    const readOrder = () =>
      within(list)
        .getAllByRole('listitem')
        .map(row => within(row).getAllByRole('link')[0].textContent);

    // Default: most recently added first.
    expect(readOrder()).toEqual(['NVDA', 'MSFT', 'AAPL', 'NKE']);

    // Check negative sparkline styling on NKE.
    expect(
      within(list).getByRole('img', {name: /NKE 7-day price trend/i}),
    ).toHaveClass('watch-sparkline--down');

    const sort = screen.getByLabelText('Sort by');

    await user.selectOptions(sort, 'day');
    expect(readOrder()).toEqual(['MSFT', 'AAPL', 'NVDA', 'NKE']);

    await user.selectOptions(sort, 'week');
    expect(readOrder()).toEqual(['NVDA', 'AAPL', 'MSFT', 'NKE']);

    await user.selectOptions(sort, 'name');
    expect(readOrder()).toEqual(['AAPL', 'MSFT', 'NKE', 'NVDA']);
  });

  it('selects 2 to 3 companies to compare and links to /compare?tickers=...', async () => {
    addToWatchlist('NVDA');
    addToWatchlist('NKE');
    addToWatchlist('MSFT');
    addToWatchlist('AAPL');

    const user = userEvent.setup();
    renderWithProviders(<WatchlistPage />, {client: makeFakeClient(false)});

    await screen.findByText('Apple Inc.');

    // No compare CTA until 2 stocks are selected.
    expect(
      screen.queryByRole('link', {name: /Compare selected/}),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('checkbox', {name: 'Select AAPL to compare'}),
    );
    expect(
      screen.queryByRole('link', {name: /Compare selected/}),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole('checkbox', {name: 'Select MSFT to compare'}),
    );
    const compareTwo = screen.getByRole('link', {
      name: 'Compare selected (2) →',
    });
    expect(compareTwo).toHaveAttribute('href', '/compare?tickers=AAPL,MSFT');

    await user.click(
      screen.getByRole('checkbox', {name: 'Select NVDA to compare'}),
    );
    expect(
      screen.getByRole('link', {name: 'Compare selected (3) →'}),
    ).toHaveAttribute('href', '/compare?tickers=AAPL,MSFT,NVDA');

    // Fourth checkbox is disabled at max 3 selected.
    expect(
      screen.getByRole('checkbox', {name: 'Select NKE to compare'}),
    ).toBeDisabled();
  });

  it('exports and imports watchlist JSON backups with accessible status feedback', async () => {
    addToWatchlist('AAPL');

    const createObjectUrl = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:mock-backup');
    const revokeObjectUrl = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const user = userEvent.setup();
    renderWithProviders(<WatchlistPage />, {client: makeFakeClient(false)});
    await screen.findByText('Apple Inc.');

    // Export JSON
    await user.click(screen.getByRole('button', {name: 'Export JSON'}));
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:mock-backup');
    expect(
      screen.getByText('Exported 1 company to a JSON backup file.'),
    ).toBeVisible();

    // Import JSON that adds MSFT and fills AAPL's empty note
    const backupText = exportWatchlistJson([
      {
        ticker: 'AAPL',
        note: 'Restored Apple note.',
        addedAt: '2026-10-01T00:00:00.000Z',
      },
      {
        ticker: 'MSFT',
        note: 'Restored Microsoft note.',
        addedAt: '2026-10-02T00:00:00.000Z',
      },
    ]);
    const validFile = new File([backupText], 'watchlist.json', {
      type: 'application/json',
    });
    await user.upload(screen.getByLabelText('Import JSON'), validFile);

    expect(
      await screen.findByText('Imported 1 new company and filled 1 note.'),
    ).toBeVisible();
    expect(screen.getByLabelText('Your notes on AAPL')).toHaveValue(
      'Restored Apple note.',
    );
    expect(screen.getByLabelText('Your notes on MSFT')).toHaveValue(
      'Restored Microsoft note.',
    );

    // Import malformed JSON shows clear status error
    const badFile = new File(['{broken'], 'bad.json', {
      type: 'application/json',
    });
    await user.upload(screen.getByLabelText('Import JSON'), badFile);
    expect(await screen.findByText(/not valid JSON/i)).toBeVisible();
  });

  it('saves notes on blur and restores keyboard focus after removing rows', async () => {
    addToWatchlist('MSFT');
    addToWatchlist('AAPL');

    const user = userEvent.setup();
    renderWithProviders(<WatchlistPage />, {client: makeFakeClient(false)});
    await screen.findByText('Apple Inc.');

    const noteField = screen.getByLabelText('Your notes on AAPL');
    await user.type(noteField, 'Strong brand loyalty.');
    await user.tab();

    expect(screen.getByText('Note saved on this computer.')).toBeVisible();
    expect(readWatchlist().find(i => i.ticker === 'AAPL')?.note).toBe(
      'Strong brand loyalty.',
    );

    // Removing AAPL focuses the next remaining row's ticker link (MSFT).
    await user.click(
      screen.getByRole('button', {name: 'Remove AAPL from watchlist'}),
    );
    expect(screen.getByRole('link', {name: 'MSFT'})).toHaveFocus();

    // Removing the last row returns focus to the Add a company search input.
    await user.click(
      screen.getByRole('button', {name: 'Remove MSFT from watchlist'}),
    );
    expect(screen.getByRole('combobox', {name: 'Add a company'})).toHaveFocus();
  });
});
