import {screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it} from 'vitest';
import {recordRecentTicker} from '../lib/recent_tickers';
import {addToWatchlist} from '../lib/watchlist';
import {SiteHeader} from '../sections/site_header';
import {renderWithProviders} from '../test/render';

describe('CommandPalette via SiteHeader', () => {
  it('stays closed by default and opens from the Search button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SiteHeader />);

    expect(
      screen.queryByRole('heading', {name: 'Jump to a company'}),
    ).toBeNull();

    await user.click(
      screen.getByRole('button', {name: 'Quick search companies'}),
    );

    expect(
      screen.getByRole('heading', {level: 1, name: 'Jump to a company'}),
    ).toBeVisible();
    expect(
      screen.getByRole('list', {name: 'Popular companies'}),
    ).toBeInTheDocument();
  });

  it('opens with Ctrl+K, searches companies and navigates on selection', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SiteHeader />);

    await user.keyboard('{Control>}k{/Control}');
    const input = screen.getByRole('searchbox', {
      name: 'Search by company name or ticker',
    });
    expect(input).toHaveFocus();

    await user.type(input, 'nike');
    const results = await screen.findByRole('list', {name: 'Search results'});
    await user.click(within(results).getByRole('button', {name: /NKE/}));

    expect(screen.getByTestId('current-path')).toHaveTextContent(
      '/company/NKE',
    );
    expect(
      screen.queryByRole('heading', {name: 'Jump to a company'}),
    ).toBeNull();
  });

  it('shows recently viewed and watchlist shortcuts when present', async () => {
    recordRecentTicker('NVDA');
    addToWatchlist('MSFT');
    const user = userEvent.setup();
    renderWithProviders(<SiteHeader />);

    await user.click(
      screen.getByRole('button', {name: 'Quick search companies'}),
    );

    const recent = screen.getByRole('list', {name: 'Recently viewed'});
    expect(within(recent).getByRole('button', {name: /NVDA/})).toBeVisible();
    const watchlist = screen.getByRole('list', {name: 'Your watchlist'});
    expect(within(watchlist).getByRole('button', {name: /MSFT/})).toBeVisible();
  });

  it('closes when Close is clicked or Escape is pressed', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SiteHeader />);

    await user.click(
      screen.getByRole('button', {name: 'Quick search companies'}),
    );
    await user.click(screen.getByRole('button', {name: 'Close quick search'}));
    expect(
      screen.queryByRole('heading', {name: 'Jump to a company'}),
    ).toBeNull();

    await user.keyboard('/');
    expect(
      screen.getByRole('heading', {level: 1, name: 'Jump to a company'}),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('heading', {name: 'Jump to a company'}),
    ).toBeNull();
  });
});
