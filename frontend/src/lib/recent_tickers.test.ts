import {describe, expect, it} from 'vitest';
import {clearAllLocalData} from './local_data';
import {
  MAX_RECENT_TICKERS,
  RECENT_TICKERS_KEY,
  parseRecentTickers,
  readRecentTickers,
  recordRecentTicker,
} from './recent_tickers';

describe('recent tickers', () => {
  it('records valid tickers most-recent-first without duplicates', () => {
    recordRecentTicker('aapl');
    recordRecentTicker('$msft');
    recordRecentTicker('NVDA');
    recordRecentTicker('AAPL');

    expect(readRecentTickers()).toEqual(['AAPL', 'NVDA', 'MSFT']);
  });

  it('caps the list at MAX_RECENT_TICKERS', () => {
    const symbols = ['AAPL', 'MSFT', 'NVDA', 'NKE', 'TSLA', 'AMZN', 'GOOGL'];
    for (const symbol of symbols) {
      recordRecentTicker(symbol);
    }
    const recent = readRecentTickers();
    expect(recent).toHaveLength(MAX_RECENT_TICKERS);
    expect(recent).toEqual(['GOOGL', 'AMZN', 'TSLA', 'NKE', 'NVDA', 'MSFT']);
  });

  it('ignores invalid symbols and corrupted stored values', () => {
    recordRecentTicker('AAPL');
    recordRecentTicker('not valid!!!');
    expect(readRecentTickers()).toEqual(['AAPL']);

    expect(parseRecentTickers('bad')).toEqual([]);
    expect(parseRecentTickers([123, 'aapl', 'bad ticker', 'AAPL'])).toEqual([
      'AAPL',
    ]);
  });

  it('is wiped by clearAllLocalData', () => {
    recordRecentTicker('AAPL');
    expect(localStorage.getItem(RECENT_TICKERS_KEY)).not.toBeNull();
    clearAllLocalData();
    expect(readRecentTickers()).toEqual([]);
  });
});
