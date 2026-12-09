import {formatUpdatedAt} from '../lib/format';

/**
 * Says plainly that the figures are an old saved copy: the data service could
 * not reach its providers, so the page shows what it saved last (US-13).
 */
export function StaleDataNotice({asOf}: {asOf: string}) {
  return (
    <p className="stale-notice" role="status">
      <strong>These figures may be out of date.</strong> TickerLens could not
      reach its data provider just now, so it is showing the last figures it
      saved, from <time dateTime={asOf}>{formatUpdatedAt(asOf)}</time>. Reload
      the page later to get fresh ones.
    </p>
  );
}
