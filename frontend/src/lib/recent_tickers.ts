/**
 * @fileoverview Tracks the most recently viewed company tickers in browser
 * storage so quick jumps and the command palette stay relevant.
 */

import {STORAGE_PREFIX, readJson, writeJson} from './local_data';
import {isValidTicker, normalizeTicker} from './ticker';

/** Storage key for recently viewed tickers (wiped by clearAllLocalData). */
export const RECENT_TICKERS_KEY = `${STORAGE_PREFIX}recentTickers`;

/** Maximum number of recent tickers remembered at once. */
export const MAX_RECENT_TICKERS = 6;

/** Parses stored recent tickers, deduplicating and dropping invalid items. */
export function parseRecentTickers(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const tickers: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      continue;
    }
    const symbol = normalizeTicker(item);
    if (!isValidTicker(symbol) || seen.has(symbol)) {
      continue;
    }
    seen.add(symbol);
    tickers.push(symbol);
    if (tickers.length >= MAX_RECENT_TICKERS) {
      break;
    }
  }
  return tickers;
}

/** Reads the user's recently viewed tickers, most recent first. */
export function readRecentTickers(
  storage: Pick<Storage, 'getItem'> = localStorage,
): string[] {
  return parseRecentTickers(readJson(RECENT_TICKERS_KEY, storage));
}

/**
 * Records `ticker` at the front of the recent list, keeping at most
 * `MAX_RECENT_TICKERS` unique valid symbols.
 */
export function recordRecentTicker(
  ticker: string,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage,
): string[] {
  const symbol = normalizeTicker(ticker);
  const current = readRecentTickers(storage);
  if (!isValidTicker(symbol)) {
    return current;
  }
  const next = [symbol, ...current.filter(item => item !== symbol)].slice(
    0,
    MAX_RECENT_TICKERS,
  );
  writeJson(RECENT_TICKERS_KEY, next, storage);
  return next;
}
