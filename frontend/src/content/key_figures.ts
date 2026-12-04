/**
 * @fileoverview The seven key figures on the company overview (requirement
 * F2) and their plain-language explanations (F3). Each explanation says what
 * the number means for this company and why it might matter, in 60 words or
 * fewer.
 */

import type {Company, Overview} from '../data/research';
import {shortName} from '../lib/text';
import {
  formatChange,
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatRatio,
} from '../lib/format';

/** The longest an explanation may be (acceptance test for F3). */
export const MAX_EXPLANATION_WORDS = 60;

export type KeyFigureId =
  | 'price'
  | 'dayChange'
  | 'weekChange'
  | 'marketCap'
  | 'peRatio'
  | 'eps'
  | 'revenueGrowth';

export type ExtendedFigureId =
  'yearRange' | 'netMargin' | 'dividendYield' | 'beta' | 'debtToEquity';

export type AnyFigureId = KeyFigureId | ExtendedFigureId;

/** How one figure is labelled, shown and explained. */
export interface FigureDefinition<Id extends string = KeyFigureId> {
  id: Id;
  label: string;
  /** The value as the tile shows it. */
  value(overview: Overview): string;
  /** What the value means for this company, in 60 words or fewer. */
  explain(overview: Overview, company: Company): string;
}

/** How one key figure is labelled, shown and explained. */
export type KeyFigure = FigureDefinition<KeyFigureId>;

/** Optional everyday-language detail figure tucked under "More financial details". */
export interface ExtendedFigure extends FigureDefinition<ExtendedFigureId> {
  /** Only shown when the data provider supplied this figure. */
  isAvailable(overview: Overview): boolean;
}

/** What a tile shows when the data providers do not have the figure. */
export const NOT_AVAILABLE = '—';

function missing(company: Company): string {
  return `The data providers do not have this figure for ${shortName(company)} right now.`;
}

export const KEY_FIGURES: readonly KeyFigure[] = [
  {
    id: 'price',
    label: 'Price',
    value: overview => formatPrice(overview.price),
    explain: () =>
      'What one share cost in the most recent trade, at the time shown under the company name. It is the price of a single share, not the value of the whole company: market cap shows that.',
  },
  {
    id: 'dayChange',
    label: '1-day change',
    value: ({dayChange}) =>
      dayChange === undefined ? NOT_AVAILABLE : formatChange(dayChange),
    explain: ({dayChange}, company) =>
      dayChange === undefined
        ? `How much the price moved since the previous trading day ended. ${missing(company)}`
        : `How much the price moved since the previous trading day ended. ${shortName(company)} moved ${formatChange(dayChange)}. Prices bounce around every day, so a small daily move on its own rarely means much.`,
  },
  {
    id: 'weekChange',
    label: '1-week change',
    value: ({weekChange}) =>
      weekChange === undefined ? NOT_AVAILABLE : formatChange(weekChange),
    explain: ({weekChange}, company) =>
      weekChange === undefined
        ? `How much the price moved over the last five trading days. ${missing(company)}`
        : `How much the price moved over the last five trading days. ${shortName(company)} moved ${formatChange(weekChange)}. A week smooths out some of the daily noise, so a large weekly move deserves a closer look.`,
  },
  {
    id: 'marketCap',
    label: 'Market cap',
    value: ({marketCap}) =>
      marketCap === undefined ? NOT_AVAILABLE : formatCompactUsd(marketCap),
    explain: ({marketCap}, company) =>
      marketCap === undefined
        ? `Market capitalisation: the share price times the number of shares, or what the market values the whole company at. ${missing(company)}`
        : `Market capitalisation: the share price times the number of shares, or what the market values the whole company at. For ${shortName(company)} that is ${formatCompactUsd(marketCap)}. Larger companies tend to move less on any single piece of news.`,
  },
  {
    id: 'peRatio',
    label: 'P/E ratio',
    value: ({peRatio, eps}) => {
      if (peRatio !== undefined) {
        return formatRatio(peRatio);
      }
      return eps !== undefined && eps <= 0 ? 'n/a' : NOT_AVAILABLE;
    },
    explain: ({peRatio, eps}, company) => {
      const definition =
        'Price-to-earnings ratio: the share price divided by yearly earnings per share.';
      if (peRatio !== undefined) {
        return `${definition} Investors are paying about ${formatPrice(peRatio)} for every $1 of profit ${shortName(company)} earned over the past year. A higher P/E usually means investors expect strong growth.`;
      }
      return eps !== undefined && eps <= 0
        ? `${definition} ${shortName(company)} lost money over the past year, so the ratio would be meaningless and is not shown.`
        : `${definition} ${missing(company)}`;
    },
  },
  {
    id: 'eps',
    label: 'EPS',
    value: ({eps}) => (eps === undefined ? NOT_AVAILABLE : formatPrice(eps)),
    explain: ({eps}, company) =>
      eps === undefined
        ? `Earnings per share: the company’s profit over the past year divided by its number of shares. ${missing(company)}`
        : `Earnings per share: the company’s profit over the past year divided by its number of shares. ${shortName(company)} ${eps < 0 ? 'lost' : 'earned'} ${formatPrice(Math.abs(eps))} per share. Rising EPS usually means the business is earning more for each owner.`,
  },
  {
    id: 'revenueGrowth',
    label: 'Revenue growth',
    value: ({revenueGrowth}) =>
      revenueGrowth === undefined ? NOT_AVAILABLE : formatChange(revenueGrowth),
    explain: ({revenueGrowth}, company) =>
      revenueGrowth === undefined
        ? `How much sales changed compared with a year earlier. ${missing(company)}`
        : `How much sales changed compared with a year earlier. Sales at ${shortName(company)} ${revenueGrowth < 0 ? 'fell' : 'grew'} ${formatPercent(revenueGrowth)}. Growing sales can support a higher share price; shrinking sales are worth a closer look.`,
  },
];

/**
 * Plain-language extra details kept collapsed by default so beginners are not
 * overwhelmed by Wall Street ratios on first glance.
 */
export const EXTENDED_FIGURES: readonly ExtendedFigure[] = [
  {
    id: 'yearRange',
    label: 'Past year’s range',
    isAvailable: ({week52Low, week52High}) =>
      week52Low !== undefined && week52High !== undefined,
    value: ({week52Low, week52High}) =>
      week52Low !== undefined && week52High !== undefined
        ? `${formatPrice(week52Low)} – ${formatPrice(week52High)}`
        : NOT_AVAILABLE,
    explain: ({week52Low, week52High}, company) =>
      week52Low === undefined || week52High === undefined
        ? `The lowest and highest price over the past year. ${missing(company)}`
        : `The lowest and highest prices ${shortName(company)} traded at over the past year (${formatPrice(week52Low)} to ${formatPrice(week52High)}). Comparing today’s price with that range shows whether it is near a recent high or low.`,
  },
  {
    id: 'netMargin',
    label: 'Profit kept per $1 of sales',
    isAvailable: ({netMargin}) => netMargin !== undefined,
    value: ({netMargin}) =>
      netMargin === undefined
        ? NOT_AVAILABLE
        : `${netMargin < 0 ? '−' : ''}${formatPercent(netMargin)}`,
    explain: ({netMargin}, company) => {
      if (netMargin === undefined) {
        return `How much of each dollar of sales the business keeps as profit after expenses. ${missing(company)}`;
      }
      if (netMargin < 0) {
        return `${shortName(company)} currently spends more than it brings in, losing about ${Math.round(Math.abs(netMargin) * 100)}¢ on every $1 of sales. Many young or fast-growing companies run at a loss while investing heavily.`;
      }
      return `Out of every $1 in sales, ${shortName(company)} keeps about ${Math.round(netMargin * 100)}¢ as profit after costs and taxes. Keeping more per dollar gives a business extra cushion in slower times.`;
    },
  },
  {
    id: 'dividendYield',
    label: 'Yearly cash payout',
    isAvailable: ({dividendYield}) =>
      dividendYield !== undefined && dividendYield > 0,
    value: ({dividendYield}) =>
      dividendYield === undefined
        ? NOT_AVAILABLE
        : formatPercent(dividendYield),
    explain: ({dividendYield}, company) => {
      if (dividendYield === undefined) {
        return `Regular cash payouts (dividends) some companies share with stockholders. ${missing(company)}`;
      }
      const perThousand = Math.round(dividendYield * 1000);
      return `Some companies share profits with owners as regular cash payouts called dividends. At ${formatPercent(dividendYield)}, ${shortName(company)} pays roughly $${perThousand} a year for every $1,000 invested, though payouts can change.`;
    },
  },
  {
    id: 'beta',
    label: 'Price swings vs. the market',
    isAvailable: ({beta}) => beta !== undefined,
    value: ({beta}) =>
      beta === undefined ? NOT_AVAILABLE : `${beta.toFixed(2)}×`,
    explain: ({beta}, company) => {
      if (beta === undefined) {
        return `How much a stock tends to bounce up and down compared with the overall US market. ${missing(company)}`;
      }
      const feel =
        beta >= 1.25
          ? 'swings noticeably more than the overall market'
          : beta <= 0.85
            ? 'tends to move more calmly than the overall market'
            : 'moves roughly in line with the overall market';
      return `Compares how bumpy this stock is with the overall US market (1.00×). At ${beta.toFixed(2)}×, ${shortName(company)} ${feel}.`;
    },
  },
  {
    id: 'debtToEquity',
    label: 'Debt vs. company value',
    isAvailable: ({debtToEquity}) => debtToEquity !== undefined,
    value: ({debtToEquity}) =>
      debtToEquity === undefined
        ? NOT_AVAILABLE
        : `${debtToEquity.toFixed(2)}×`,
    explain: ({debtToEquity}, company) =>
      debtToEquity === undefined
        ? `Compares what a company owes lenders with what shareholders own on paper. ${missing(company)}`
        : `Compares what ${shortName(company)} owes lenders with shareholders’ stake (${debtToEquity.toFixed(2)}×). Lower debt gives a business more breathing room if sales dip or borrowing costs stay high.`,
  },
];
