import {useState} from 'react';
import {useWatchlist} from '../lib/use_watchlist';
import {
  addRefusal,
  addRefusalMessage,
  addToWatchlist,
  removeFromWatchlist,
} from '../lib/watchlist';
import type {WatchlistAddRefusal} from '../lib/watchlist';

/** Toggles a ticker on the locally stored watchlist. */
export function WatchButton({ticker}: {ticker: string}) {
  const watchlist = useWatchlist();
  const watching = watchlist.some(item => item.ticker === ticker);
  const [refusal, setRefusal] = useState<WatchlistAddRefusal>();

  function handleClick() {
    if (watching) {
      removeFromWatchlist(ticker);
      setRefusal(undefined);
      return;
    }
    setRefusal(addRefusal(ticker, addToWatchlist(ticker)));
  }

  return (
    <>
      <button
        type="button"
        className={`button watch-button${watching ? ' watch-button--on' : ''}`}
        aria-pressed={watching}
        onClick={handleClick}
      >
        <span aria-hidden="true">{watching ? '★' : '☆'}</span>
        {watching ? 'On your watchlist' : 'Add to watchlist'}
      </button>
      <span className="watch-button__limit" role="status" aria-live="polite">
        {watching ? '' : addRefusalMessage(refusal, watchlist)}
      </span>
    </>
  );
}
