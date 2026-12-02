import {screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it} from 'vitest';
import type {ComparedStock} from '../lib/ai/compare_summary';
import {renderWithProviders} from '../test/render';
import {CompareTable} from './compare_table';

const STOCKS: ComparedStock[] = [
  {
    company: {ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ'},
    overview: {
      price: 231.45,
      dayChange: 0.012,
      weekChange: -0.008,
      marketCap: 3.45e12,
      eps: 6.65,
      peRatio: 34.8,
      revenueGrowth: 0.061,
      netMargin: 0.248,
      beta: 1.18,
      week52Low: 185.0,
      week52High: 245.5,
      asOf: '2026-10-20T20:00:00Z',
    },
    insights: {
      peers: ['MSFT'],
      recommendations: {
        period: '2026-10-01',
        strongBuy: 18,
        buy: 15,
        hold: 10,
        sell: 2,
        strongSell: 1,
      },
      earnings: [],
      asOf: '2026-10-20T20:00:00Z',
    },
  },
  {
    company: {
      ticker: 'MSFT',
      name: 'Microsoft Corporation',
      exchange: 'NASDAQ',
    },
    overview: {
      price: 512.3,
      dayChange: -0.004,
      weekChange: 0.024,
      marketCap: 3.81e12,
      eps: 14.1,
      peRatio: 36.3,
      revenueGrowth: 0.153,
      netMargin: 0.358,
      beta: 0.94,
      week52Low: 410.0,
      week52High: 525.0,
      asOf: '2026-10-20T20:00:00Z',
    },
    insights: {
      peers: ['AAPL'],
      recommendations: {
        period: '2026-10-01',
        strongBuy: 26,
        buy: 20,
        hold: 5,
        sell: 0,
        strongSell: 0,
      },
      earnings: [],
      asOf: '2026-10-20T20:00:00Z',
    },
  },
  {
    company: {
      ticker: 'SPCX',
      name: 'Space Exploration Technologies Corp.',
      exchange: 'NASDAQ',
    },
    overview: {
      price: 158.4,
      eps: -0.42,
      revenueGrowth: 0.348,
      netMargin: -0.045,
      beta: 1.84,
      asOf: '2026-10-20T20:00:00Z',
    },
  },
];

describe('CompareTable', () => {
  it('renders a keyboard-scrollable responsive table with all 10 everyday rows', () => {
    renderWithProviders(<CompareTable stocks={STOCKS} />);

    const region = screen.getByRole('region', {
      name: /Side-by-side key figures comparing Apple vs\. Microsoft vs\. Space Exploration Technologies/,
    });
    expect(region).toHaveAttribute('tabindex', '0');

    const table = within(region).getByRole('table');
    expect(table.style.getPropertyValue('--col-1')).toBe('"AAPL · Apple"');
    expect(table.style.getPropertyValue('--col-2')).toBe('"MSFT · Microsoft"');
    expect(table.style.getPropertyValue('--col-3')).toBe(
      '"SPCX · Space Exploration Technologies"',
    );

    const rowHeaders = within(table)
      .getAllByRole('rowheader')
      .map(cell => cell.textContent);
    expect(rowHeaders).toEqual([
      'Share price',
      'Today’s move',
      'Past week',
      'Company size',
      'Yearly sales growth',
      'Price vs. profit (P/E)',
      'Profit kept per $1 of sales',
      'Price swings vs. market',
      'Past year’s price range',
      'What analysts think',
    ]);

    expect(within(table).getByText('$231.45')).toBeInTheDocument();
    expect(within(table).getByText('72% positive (46)')).toBeInTheDocument();
    expect(within(table).getByText('90% positive (51)')).toBeInTheDocument();
    expect(within(table).getByText('0.94×')).toBeInTheDocument();
    expect(within(table).getByText('n/a')).toBeInTheDocument();
    expect(within(table).getByText('$185.00 – $245.50')).toBeInTheDocument();

    // Non-judgmental factual leader badges.
    expect(within(table).getByText('Largest')).toBeInTheDocument();
    expect(within(table).getByText('Fastest')).toBeInTheDocument();
    expect(within(table).getByText('Most kept')).toBeInTheDocument();
    expect(within(table).getByText('Calmest')).toBeInTheDocument();

    expect(within(table).getByRole('link', {name: /AAPL/})).toHaveAttribute(
      'href',
      '/company/AAPL',
    );
  });

  it('opens a plain-English explanation when tapping a row label and closes on Escape or Close', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CompareTable stocks={STOCKS.slice(0, 2)} />);

    const betaBtn = screen.getByRole('button', {
      name: 'Price swings vs. market',
    });
    expect(betaBtn).toHaveAttribute('aria-expanded', 'false');

    await user.click(betaBtn);
    expect(betaBtn).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByText(/Beta compares how bumpy a stock is/i),
    ).toBeVisible();

    await user.click(screen.getByRole('button', {name: 'Company size'}));
    expect(betaBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(/Market capitalisation:/i)).toBeVisible();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', {name: 'Company size'})).toHaveAttribute(
      'aria-expanded',
      'false',
    );

    await user.click(screen.getByRole('button', {name: 'What analysts think'}));
    await user.click(screen.getByRole('button', {name: 'Close'}));
    expect(
      screen.queryByText(/Share of professional analysts/i),
    ).not.toBeInTheDocument();
  });
});
