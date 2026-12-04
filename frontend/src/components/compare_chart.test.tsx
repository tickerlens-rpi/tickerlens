import {screen, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it, vi} from 'vitest';
import type {Company} from '../data/research';
import {SampleResearchClient} from '../data/sample_research_client';
import {renderWithProviders} from '../test/render';
import {CompareChart} from './compare_chart';

const APPLE: Company = {ticker: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ'};
const MICROSOFT: Company = {
  ticker: 'MSFT',
  name: 'Microsoft Corporation',
  exchange: 'NASDAQ',
};
const GOOGLE: Company = {
  ticker: 'GOOGL',
  name: 'Alphabet Inc.',
  exchange: 'NASDAQ',
};
const SPACEX: Company = {
  ticker: 'SPCX',
  name: 'Space Exploration Technologies Corp.',
  exchange: 'NASDAQ',
};

describe('CompareChart', () => {
  it('defaults to 1Y, renders normalized lines with 0% baseline, takeaway and $1,000 split', async () => {
    const onPeriodReturnsChange = vi.fn();
    const {container} = renderWithProviders(
      <CompareChart
        companies={[APPLE, MICROSOFT]}
        onPeriodReturnsChange={onPeriodReturnsChange}
      />,
    );

    const ranges = screen.getByRole('group', {name: 'Comparison chart range'});
    expect(
      within(ranges)
        .getAllByRole('button')
        .map(button => button.textContent),
    ).toEqual(['1W', '1M', '1Y', '5Y']);
    expect(within(ranges).getByRole('button', {name: '1Y'})).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    expect(
      await screen.findByRole('img', {
        name: /Normalized percentage return comparison/,
      }),
    ).toBeInTheDocument();

    expect(
      container.querySelectorAll('svg path.compare-chart__line'),
    ).toHaveLength(2);
    expect(
      container.querySelector('svg path.compare-chart__line--0'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('svg path.compare-chart__line--1'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('svg line.compare-chart__baseline'),
    ).toBeInTheDocument();

    expect(screen.getByText(/Over the past year,/)).toBeVisible();
    const split = screen.getByLabelText('$1,000 split comparison');
    expect(within(split).getByText('Apple')).toBeVisible();
    expect(within(split).getByText('Microsoft')).toBeVisible();

    expect(onPeriodReturnsChange).toHaveBeenCalledWith(
      expect.objectContaining({
        range: '1Y',
        returns: expect.objectContaining({
          AAPL: expect.any(Number),
          MSFT: expect.any(Number),
        }),
      }),
    );
  });

  it('draws three distinct lines for a three-stock comparison and switches ranges', async () => {
    const user = userEvent.setup();
    const {container} = renderWithProviders(
      <CompareChart companies={[APPLE, MICROSOFT, GOOGLE]} />,
    );

    await screen.findByRole('img', {
      name: /Normalized percentage return comparison/,
    });
    expect(
      container.querySelectorAll('svg path.compare-chart__line'),
    ).toHaveLength(3);
    expect(
      container.querySelector('svg path.compare-chart__line--2'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', {name: '5Y'}));
    expect(await screen.findByText(/Over the past five years,/)).toBeVisible();
  });

  it('reads out every company return and price via keyboard slider', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CompareChart companies={[APPLE, MICROSOFT]} />);

    await screen.findByRole('img', {
      name: /Normalized percentage return comparison/,
    });
    await user.click(screen.getByRole('button', {name: '1W'}));
    await screen.findByText(/Over the past week,/);

    const slider = screen.getByRole('slider', {
      name: 'Compared returns by day',
    });
    slider.focus();
    expect(slider.getAttribute('aria-valuetext')).toMatch(
      /Tue, Oct 20, 2026: AAPL .* \(\$231\.45\), MSFT .* \(\$512\.30\)/,
    );

    await user.keyboard('{Home}');
    expect(slider.getAttribute('aria-valuetext')).toMatch(
      /^Tue, Oct 13, 2026: AAPL 0\.0% .*, MSFT 0\.0% /,
    );

    await user.keyboard('{ArrowRight}');
    expect(slider.getAttribute('aria-valuetext')).toMatch(/^Wed, Oct 14, 2026/);

    await user.keyboard('{End}');
    expect(slider.getAttribute('aria-valuetext')).toMatch(/^Tue, Oct 20, 2026/);
  });

  it('aligns to the common start date when one company listed recently', async () => {
    renderWithProviders(<CompareChart companies={[APPLE, SPACEX]} />);

    expect(await screen.findByText(/Since Jun 12, 2026,/)).toBeInTheDocument();
  });

  it('explains when price histories cannot be loaded', async () => {
    const client = new SampleResearchClient();
    vi.spyOn(client, 'getPriceHistory').mockRejectedValue(new Error('offline'));
    renderWithProviders(<CompareChart companies={[APPLE, MICROSOFT]} />, {
      client,
    });

    expect(
      await screen.findByText(/comparison chart could not be loaded/),
    ).toBeInTheDocument();
  });
});
