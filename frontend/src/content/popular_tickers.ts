/**
 * @fileoverview Well-known starting companies offered as one-click shortcuts
 * on the landing page, the research start page and the command palette.
 */

/** A starter company shortcut shown as a quick-jump pill. */
export interface PopularTicker {
  ticker: string;
  label: string;
}

export const POPULAR_TICKERS: readonly PopularTicker[] = [
  {ticker: 'AAPL', label: 'Apple'},
  {ticker: 'MSFT', label: 'Microsoft'},
  {ticker: 'NVDA', label: 'NVIDIA'},
  {ticker: 'NKE', label: 'Nike'},
  {ticker: 'TSLA', label: 'Tesla'},
  {ticker: 'AMZN', label: 'Amazon'},
];
