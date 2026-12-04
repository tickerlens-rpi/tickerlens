import {screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it, vi} from 'vitest';
import type {Company, CompanyInsights} from '../data/research';
import {renderWithProviders} from '../test/render';
import {CompanyInsightsPanel} from './company_insights';

const APPLE: Company = {ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ'};

const INSIGHTS: CompanyInsights = {
  peers: ['MSFT', 'GOOGL'],
  recommendations: {
    period: '2026-10-01',
    strongBuy: 18,
    buy: 12,
    hold: 8,
    sell: 2,
    strongSell: 0,
  },
  earnings: [
    {
      period: '2026-09-30',
      quarter: 4,
      year: 2026,
      actual: 1.64,
      estimate: 1.6,
      surprisePct: 0.025,
    },
    {
      period: '2026-06-30',
      quarter: 3,
      year: 2026,
      actual: 1.38,
      estimate: 1.45,
      surprisePct: -0.048,
    },
  ],
  asOf: '2026-10-20T20:00:00Z',
};

describe('CompanyInsightsPanel', () => {
  it('presents analyst views, profit reports and similar companies in plain English', async () => {
    const user = userEvent.setup();
    const onAskAi = vi.fn();
    renderWithProviders(
      <CompanyInsightsPanel
        company={APPLE}
        insights={INSIGHTS}
        onAskAi={onAskAi}
      />,
    );

    expect(
      screen.getByRole('heading', {level: 2, name: 'How others view Apple'}),
    ).toBeInTheDocument();
    expect(screen.getByText('What analysts think')).toBeInTheDocument();
    expect(screen.getByText('40 analysts')).toBeInTheDocument();
    expect(screen.getByText('30 (75%)')).toBeInTheDocument();

    const reports = screen.getByRole('list', {name: 'Recent profit reports'});
    expect(within(reports).getByText('Beat expectations')).toBeInTheDocument();
    expect(
      within(reports).getByText('Missed expectations'),
    ).toBeInTheDocument();

    const peers = screen.getByRole('list', {name: 'Similar companies'});
    expect(within(peers).getByRole('link', {name: 'MSFT'})).toHaveAttribute(
      'href',
      '/company/MSFT',
    );

    await user.click(
      screen.getByRole('button', {name: /Ask AI what this means/}),
    );
    expect(onAskAi).toHaveBeenCalledWith(expect.stringContaining('Apple'));
  });

  it('renders nothing when insights are absent', () => {
    const {container} = renderWithProviders(
      <CompanyInsightsPanel company={APPLE} />,
    );
    expect(container.querySelector('.insights')).toBeNull();
  });
});
