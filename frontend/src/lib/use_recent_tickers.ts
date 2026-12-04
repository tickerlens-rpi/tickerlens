import {useMemo, useSyncExternalStore} from 'react';
import {readJson, subscribeToLocalData} from './local_data';
import {RECENT_TICKERS_KEY, parseRecentTickers} from './recent_tickers';

function getSnapshot(): string {
  try {
    return localStorage.getItem(RECENT_TICKERS_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Returns recently viewed tickers and re-renders when storage updates. */
export function useRecentTickers(): string[] {
  const snapshot = useSyncExternalStore(
    subscribeToLocalData,
    getSnapshot,
    () => '',
  );
  return useMemo(
    () =>
      parseRecentTickers(
        snapshot === ''
          ? undefined
          : readJson(RECENT_TICKERS_KEY, {getItem: () => snapshot}),
      ),
    [snapshot],
  );
}
