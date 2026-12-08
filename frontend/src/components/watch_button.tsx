import {useState} from 'react';
import {useWatchlist} from '../lib/use_watchlist';
import {
  WATCHLIST_FULL_MESSAGE,
  addToWatchlist,
  removeFromWatchlist,
} from '../lib/watchlist';

/** Toggles a ticker on the locally stored watchlist. */
export function WatchButton({ticker}: {ticker: string}) {
  const watching = useWatchlist().some(item => item.ticker === ticker);
  const [refused, setRefused] = useState(false);

  function handleClick() {
    if (watching) {
      removeFromWatchlist(ticker);
      setRefused(false);
      return;
    }
    const items = addToWatchlist(ticker);
    setRefused(!items.some(item => item.ticker === ticker));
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
        {refused && !watching ? WATCHLIST_FULL_MESSAGE : ''}
      </span>
    </>
  );
}
