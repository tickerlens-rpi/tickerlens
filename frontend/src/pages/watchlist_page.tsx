import '../styles/watchlist.css';
import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {Link} from 'react-router';
import {CompanySearch} from '../components/company_search';
import {PageHeading} from '../components/page_heading';
import {SampleDataNotice} from '../components/sample_data_notice';
import {WatchlistBrief} from '../components/watchlist_brief';
import type {WatchlistBriefEntry} from '../components/watchlist_brief';
import type {
  Company,
  Overview,
  PricePoint,
  ResearchClient,
} from '../data/research';
import {useResearchClient} from '../data/research_context';
import {formatChange, formatPrice} from '../lib/format';
import {useDocumentTitle} from '../lib/hooks';
import {changeAcross} from '../lib/price_history';
import {sparklinePath, sparklinePoints} from '../lib/sparkline';
import {useWatchlist} from '../lib/use_watchlist';
import {
  MAX_NOTE_LENGTH,
  addRefusal,
  addRefusalMessage,
  addToWatchlist,
  exportWatchlistJson,
  importWatchlistJson,
  removeFromWatchlist,
  updateWatchlistNote,
} from '../lib/watchlist';
import type {WatchlistAddRefusal, WatchlistItem} from '../lib/watchlist';

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium'});

/** How long typing must pause before a note is saved. */
const NOTE_SAVE_DELAY_MS = 600;

/** Maximum companies that can be selected together for side-by-side compare. */
const MAX_COMPARE = 3;

/** Popular starter companies offered as one-click chips when the list is empty. */
const STARTER_COMPANIES: ReadonlyArray<{ticker: string; label: string}> = [
  {ticker: 'AAPL', label: 'Apple'},
  {ticker: 'MSFT', label: 'Microsoft'},
  {ticker: 'NVDA', label: 'NVIDIA'},
  {ticker: 'NKE', label: 'Nike'},
];

type SortOrder = 'recent' | 'day' | 'week' | 'name';
type Direction = 'up' | 'down' | 'flat';
type NoteState = 'idle' | 'typing' | 'saved';

const ARROWS: Record<Direction, string> = {up: '▲', down: '▼', flat: '■'};

function isSortOrder(value: string): value is SortOrder {
  return (
    value === 'recent' ||
    value === 'day' ||
    value === 'week' ||
    value === 'name'
  );
}

interface TickerSnapshot {
  status: 'loading' | 'ready';
  company?: Company;
  overview?: Overview;
  history: PricePoint[];
}

interface SnapshotCache {
  client: ResearchClient;
  byTicker: Record<string, TickerSnapshot>;
}

interface BackupMessage {
  kind: 'ok' | 'error';
  text: string;
}

function formatAdded(addedAt: string): string {
  const date = new Date(addedAt);
  return Number.isNaN(date.getTime()) ? '' : DATE_FORMAT.format(date);
}

function directionOf(fraction: number): Direction {
  const formatted = formatChange(fraction);
  if (formatted.startsWith('+')) {
    return 'up';
  }
  return formatted === '0.0%' ? 'flat' : 'down';
}

function weekMoveOf(snapshot?: TickerSnapshot): number | undefined {
  if (!snapshot || snapshot.status !== 'ready') {
    return undefined;
  }
  if (snapshot.overview?.weekChange !== undefined) {
    return snapshot.overview.weekChange;
  }
  return snapshot.history.length >= 2
    ? changeAcross(snapshot.history)
    : undefined;
}

/** Loads company, overview and 1W price history in parallel per watched ticker. */
function useWatchlistSnapshots(
  client: ResearchClient,
  tickers: readonly string[],
): Record<string, TickerSnapshot> {
  const [cache, setCache] = useState<SnapshotCache>({client, byTicker: {}});
  const requestedRef = useRef<{client: ResearchClient; tickers: Set<string>}>({
    client,
    tickers: new Set(),
  });

  useEffect(() => {
    if (requestedRef.current.client !== client) {
      requestedRef.current = {client, tickers: new Set()};
    }
    const pending = tickers.filter(
      ticker => !requestedRef.current.tickers.has(ticker),
    );
    if (pending.length === 0) {
      return;
    }

    let active = true;
    const inFlight = new Set<string>(pending);
    for (const ticker of pending) {
      requestedRef.current.tickers.add(ticker);
      void Promise.allSettled([
        client.getCompany(ticker),
        client.getOverview(ticker),
        client.getPriceHistory(ticker, '1W'),
      ]).then(([companyRes, overviewRes, historyRes]) => {
        inFlight.delete(ticker);
        if (!active) {
          return;
        }
        const snapshot: TickerSnapshot = {
          status: 'ready',
          company:
            companyRes.status === 'fulfilled' ? companyRes.value : undefined,
          overview:
            overviewRes.status === 'fulfilled' ? overviewRes.value : undefined,
          history: historyRes.status === 'fulfilled' ? historyRes.value : [],
        };
        setCache(prev => {
          const base = prev.client === client ? prev.byTicker : {};
          return {
            client,
            byTicker: {...base, [ticker]: snapshot},
          };
        });
      });
    }

    return () => {
      active = false;
      // Only clear requests that did not settle yet (e.g. StrictMode remount).
      for (const ticker of inFlight) {
        requestedRef.current.tickers.delete(ticker);
      }
    };
  }, [client, tickers]);

  return cache.client === client ? cache.byTicker : {};
}

function downloadJsonFile(filename: string, content: string): void {
  const blob = new Blob([content], {type: 'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Response(file).text();
}

function buildSummaryLine(
  items: readonly WatchlistItem[],
  snapshots: Record<string, TickerSnapshot>,
): string {
  const total = items.length;
  const base = `Watching ${total} ${total === 1 ? 'company' : 'companies'}`;
  let loadingCount = 0;
  let up = 0;
  let down = 0;
  let flat = 0;

  for (const item of items) {
    const snap = snapshots[item.ticker];
    if (!snap || snap.status === 'loading') {
      loadingCount++;
      continue;
    }
    const move = snap.overview?.dayChange;
    if (move === undefined) {
      continue;
    }
    const dir = directionOf(move);
    if (dir === 'up') {
      up++;
    } else if (dir === 'down') {
      down++;
    } else {
      flat++;
    }
  }

  const parts: string[] = [];
  if (up > 0) {
    parts.push(`${up} up today`);
  }
  if (down > 0) {
    parts.push(up === 0 ? `${down} down today` : `${down} down`);
  }
  if (flat > 0) {
    parts.push(up === 0 && down === 0 ? `${flat} flat today` : `${flat} flat`);
  }

  if (parts.length > 0) {
    return `${base} · ${parts.join(', ')}`;
  }
  if (loadingCount > 0) {
    return `${base} · Loading today’s prices…`;
  }
  return base;
}

function sortWatchlistItems(
  items: readonly WatchlistItem[],
  sortOrder: SortOrder,
  snapshots: Record<string, TickerSnapshot>,
): WatchlistItem[] {
  if (sortOrder === 'recent') {
    return [...items];
  }
  return [...items].sort((a, b) => {
    const snapA = snapshots[a.ticker];
    const snapB = snapshots[b.ticker];
    if (sortOrder === 'name') {
      const nameA = snapA?.company?.name ?? a.ticker;
      const nameB = snapB?.company?.name ?? b.ticker;
      return nameA.localeCompare(nameB);
    }
    const metricA =
      sortOrder === 'day' ? snapA?.overview?.dayChange : weekMoveOf(snapA);
    const metricB =
      sortOrder === 'day' ? snapB?.overview?.dayChange : weekMoveOf(snapB);
    if (metricA === undefined && metricB === undefined) {
      return 0;
    }
    if (metricA === undefined) {
      return 1;
    }
    if (metricB === undefined) {
      return -1;
    }
    return metricB - metricA;
  });
}

function MoveChip({value, period}: {value: number; period: string}) {
  const formatted = formatChange(value);
  const direction = directionOf(value);
  return (
    <span className={`change change--${direction}`}>
      <span aria-hidden="true">{ARROWS[direction]}</span> {formatted} {period}
    </span>
  );
}

const SPARK_WIDTH = 96;
const SPARK_HEIGHT = 34;
const SPARK_PADDING = 4;

/** Compact 7-day trend-colored sparkline for a watchlist row. */
function MiniSparkline({
  ticker,
  values,
  weekMove,
}: {
  ticker: string;
  values: readonly number[];
  weekMove: number;
}) {
  const box = {
    width: SPARK_WIDTH,
    height: SPARK_HEIGHT,
    padding: SPARK_PADDING,
  };
  const points = sparklinePoints(values, box);
  const line = sparklinePath(values, box);
  const first = points[0];
  const last = points[points.length - 1];
  const area =
    first && last
      ? `${line} L${last.x},${SPARK_HEIGHT} L${first.x},${SPARK_HEIGHT} Z`
      : '';
  const trendClass =
    weekMove >= 0 ? 'watch-sparkline--up' : 'watch-sparkline--down';
  const label = `${ticker} 7-day price trend, ${formatChange(weekMove)}`;

  return (
    <svg
      className={`watch-sparkline ${trendClass}`}
      viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
      role="img"
      aria-label={label}
    >
      <path className="watch-sparkline__area" d={area} />
      <path className="watch-sparkline__line" d={line} />
      {last && (
        <circle
          className="watch-sparkline__dot"
          cx={last.x}
          cy={last.y}
          r="2.5"
        />
      )}
    </svg>
  );
}

interface WatchlistRowProps {
  item: WatchlistItem;
  snapshot?: TickerSnapshot;
  showCompare: boolean;
  selected: boolean;
  disableSelect: boolean;
  onToggleSelect: () => void;
  onRemove: () => void;
}

function WatchlistRow({
  item,
  snapshot,
  showCompare,
  selected,
  disableSelect,
  onToggleSelect,
  onRemove,
}: WatchlistRowProps) {
  const noteId = useId();
  const noteStatusId = useId();
  const added = formatAdded(item.addedAt);
  const [draft, setDraft] = useState(item.note);
  const [prevPropNote, setPrevPropNote] = useState(item.note);
  const [noteState, setNoteState] = useState<NoteState>('idle');
  const timerRef = useRef<number | undefined>(undefined);
  const pendingRef = useRef<string | undefined>(undefined);

  // Sync external updates (e.g. restoring notes from a JSON backup).
  if (item.note !== prevPropNote) {
    setPrevPropNote(item.note);
    if (noteState !== 'typing') {
      setDraft(item.note);
    }
  }

  function flush() {
    window.clearTimeout(timerRef.current);
    const pending = pendingRef.current;
    pendingRef.current = undefined;
    if (pending !== undefined) {
      updateWatchlistNote(item.ticker, pending);
      setNoteState('saved');
    }
  }

  // Save anything still waiting if the row goes away (navigation, removal).
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => () => flushRef.current(), []);

  function handleChange(value: string) {
    setDraft(value);
    pendingRef.current = value;
    setNoteState('typing');
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(flush, NOTE_SAVE_DELAY_MS);
  }

  function handleRemoveClick() {
    window.clearTimeout(timerRef.current);
    pendingRef.current = undefined;
    onRemove();
  }

  const isLoading = !snapshot || snapshot.status === 'loading';
  const company = snapshot?.company;
  const overview = snapshot?.overview;
  const weekMove = weekMoveOf(snapshot);
  const sparkValues =
    snapshot && snapshot.history.length >= 2
      ? snapshot.history.map(point => point.close)
      : [];

  return (
    <li className="watch-row watch-row--ledger">
      <div className="watch-row__top">
        <div className="watch-row__identity">
          {showCompare && (
            <label className="watch-row__select">
              <input
                type="checkbox"
                className="watch-row__checkbox"
                checked={selected}
                disabled={disableSelect}
                onChange={onToggleSelect}
                aria-label={`Select ${item.ticker} to compare`}
              />
              <span className="watch-row__checkbox-box" aria-hidden="true" />
            </label>
          )}
          <div className="watch-row__title-block">
            <div className="watch-row__title-line">
              <Link
                className="watch-row__ticker"
                to={`/company/${encodeURIComponent(item.ticker)}`}
              >
                {item.ticker}
              </Link>
              {isLoading ? (
                <span
                  className="skeleton-line watch-row__name-skeleton"
                  aria-hidden="true"
                />
              ) : (
                company && (
                  <span className="watch-row__name">{company.name}</span>
                )
              )}
            </div>
            {(overview?.industry || added) && (
              <div className="watch-row__meta-line">
                {overview?.industry && (
                  <span className="watch-row__industry">
                    {overview.industry}
                  </span>
                )}
                {added && (
                  <span className="watch-row__added">Added {added}</span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="watch-row__market">
          {isLoading ? (
            <div className="watch-row__market-skeleton">
              <span className="visually-hidden">
                Loading latest price for {item.ticker}
              </span>
              <div className="watch-row__numbers-skeleton" aria-hidden="true">
                <div className="skeleton-line watch-row__price-skeleton" />
                <div className="skeleton-line watch-row__chips-skeleton" />
              </div>
              <div
                className="skeleton-line watch-row__spark-skeleton"
                aria-hidden="true"
              />
            </div>
          ) : overview ? (
            <>
              <div className="watch-row__numbers">
                <span className="watch-row__price">
                  {formatPrice(overview.price)}
                </span>
                {(overview.dayChange !== undefined ||
                  weekMove !== undefined) && (
                  <div className="watch-row__chips">
                    {overview.dayChange !== undefined && (
                      <MoveChip value={overview.dayChange} period="today" />
                    )}
                    {weekMove !== undefined && (
                      <MoveChip value={weekMove} period="this week" />
                    )}
                  </div>
                )}
              </div>
              {sparkValues.length >= 2 && (
                <MiniSparkline
                  ticker={item.ticker}
                  values={sparkValues}
                  weekMove={weekMove ?? 0}
                />
              )}
            </>
          ) : (
            <span className="watch-row__unavailable">Price unavailable</span>
          )}
        </div>
      </div>

      <div className="watch-row__bar">
        <div className="watch-row__actions">
          <Link
            className="button"
            to={`/research/${encodeURIComponent(item.ticker)}`}
          >
            Ask AI
            <span className="visually-hidden"> about {item.ticker}</span>
          </Link>
          <button
            type="button"
            className="button button--quiet"
            onClick={handleRemoveClick}
            aria-label={`Remove ${item.ticker} from watchlist`}
          >
            Remove
          </button>
        </div>
      </div>

      <label className="visually-hidden" htmlFor={noteId}>
        Your notes on {item.ticker}
      </label>
      <textarea
        id={noteId}
        className="watch-row__note"
        rows={1}
        maxLength={MAX_NOTE_LENGTH}
        placeholder="Add a note: why are you watching it? What would change your mind?"
        value={draft}
        onChange={event => handleChange(event.target.value)}
        onBlur={flush}
        aria-describedby={noteStatusId}
      />
      <p
        id={noteStatusId}
        className="watch-row__saved"
        role="status"
        aria-live="polite"
      >
        {noteState === 'saved' ? 'Note saved on this computer.' : ''}
      </p>
    </li>
  );
}

/** Real-time annotated-ledger watchlist dashboard at `/watchlist`. */
export function WatchlistPage() {
  useDocumentTitle('Watchlist · TickerLens');
  const client = useResearchClient();
  const watchlist = useWatchlist();
  const sortId = useId();
  const [added, setAdded] = useState<string>();
  const [refusal, setRefusal] = useState<WatchlistAddRefusal>();
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent');
  const [selectedTickers, setSelectedTickers] = useState<string[]>([]);
  const [backupMessage, setBackupMessage] = useState<BackupMessage>();

  const listRef = useRef<HTMLUListElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  // Index of a just-removed row, read once the list has re-rendered.
  const removedIndexRef = useRef<number | undefined>(undefined);

  const tickers = useMemo(
    () => watchlist.map(item => item.ticker),
    [watchlist],
  );
  const snapshots = useWatchlistSnapshots(client, tickers);

  // Drop any compare selection whose ticker was removed from the watchlist.
  const activeSelected = useMemo(() => {
    const valid = new Set(tickers);
    return selectedTickers.filter(ticker => valid.has(ticker));
  }, [selectedTickers, tickers]);

  const sortedWatchlist = useMemo(
    () => sortWatchlistItems(watchlist, sortOrder, snapshots),
    [watchlist, sortOrder, snapshots],
  );

  const briefEntries: WatchlistBriefEntry[] = useMemo(
    () =>
      sortedWatchlist.map(item => {
        const snap = snapshots[item.ticker];
        return {
          item,
          company: snap?.company,
          overview: snap?.overview,
        };
      }),
    [sortedWatchlist, snapshots],
  );

  // After a removal, focus the next row's ticker (or the add box when the
  // list is empty) so keyboard users are not sent back to the top.
  useEffect(() => {
    const focusIndex = removedIndexRef.current;
    if (focusIndex === undefined) {
      return;
    }
    removedIndexRef.current = undefined;
    const links =
      listRef.current?.querySelectorAll<HTMLAnchorElement>(
        '.watch-row__ticker',
      );
    const target =
      links && links.length > 0
        ? links[Math.min(focusIndex, links.length - 1)]
        : formRef.current?.querySelector<HTMLInputElement>('input');
    target?.focus();
  }, [watchlist]);

  // Derived from the live list, so a "full" notice goes once a row is removed.
  const refusalMessage = addRefusalMessage(refusal, watchlist);

  function handleAddTicker(ticker: string) {
    const refused = addRefusal(ticker, addToWatchlist(ticker));
    setRefusal(refused);
    setAdded(refused ? undefined : ticker);
  }

  function handleToggleSelect(ticker: string) {
    setSelectedTickers(prev => {
      const valid = new Set(tickers);
      const current = prev.filter(item => valid.has(item));
      if (current.includes(ticker)) {
        return current.filter(item => item !== ticker);
      }
      if (current.length >= MAX_COMPARE) {
        return current;
      }
      return [...current, ticker];
    });
  }

  function handleExportJson() {
    const json = exportWatchlistJson(watchlist);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJsonFile(`tickerlens-watchlist-${stamp}.json`, json);
    setBackupMessage({
      kind: 'ok',
      text: `Exported ${watchlist.length} ${watchlist.length === 1 ? 'company' : 'companies'} to a JSON backup file.`,
    });
  }

  async function handleImportFile(file: File | undefined) {
    if (!file) {
      return;
    }
    try {
      const raw = await readFileText(file);
      const result = importWatchlistJson(raw);
      if (result.added > 0 && result.updated > 0) {
        setBackupMessage({
          kind: 'ok',
          text: `Imported ${result.added} new ${result.added === 1 ? 'company' : 'companies'} and filled ${result.updated} ${result.updated === 1 ? 'note' : 'notes'}.`,
        });
      } else if (result.added > 0) {
        setBackupMessage({
          kind: 'ok',
          text: `Imported ${result.added} new ${result.added === 1 ? 'company' : 'companies'} to your watchlist.`,
        });
      } else if (result.updated > 0) {
        setBackupMessage({
          kind: 'ok',
          text: `Updated ${result.updated} ${result.updated === 1 ? 'note' : 'notes'} from your backup.`,
        });
      } else {
        setBackupMessage({
          kind: 'ok',
          text: 'Everything in that backup is already on your watchlist.',
        });
      }
    } catch (error) {
      setBackupMessage({
        kind: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Could not read that watchlist backup file.',
      });
    }
  }

  const showCompare = watchlist.length >= 2;
  const compareHref = `/compare?tickers=${activeSelected
    .map(ticker => encodeURIComponent(ticker))
    .join(',')}`;

  return (
    <div className="app-page container">
      <PageHeading eyebrow="Watchlist" title="Stocks you’re watching">
        <p>
          Keep track of companies you are curious about, see how they moved
          today and this week, and jot down your own notes. Everything stays on
          this computer.
        </p>
      </PageHeading>

      <div ref={formRef} className="watch-add">
        <CompanySearch
          label="Add a company"
          buttonLabel="Add"
          onChoose={company => handleAddTicker(company.ticker)}
        />
        <p
          className={`watchlist__added${
            refusalMessage ? ' watchlist__added--error' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          {refusalMessage
            ? refusalMessage
            : added
              ? `${added} is on your watchlist.`
              : ''}
        </p>
      </div>

      {backupMessage && (
        <p
          className={`watch-backup-status${
            backupMessage.kind === 'error' ? ' watch-backup-status--error' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          {backupMessage.text}
        </p>
      )}

      {watchlist.length === 0 ? (
        <div className="watch-empty">
          <p className="empty-state__title">Nothing here yet</p>
          <p className="watch-empty__copy">
            Search for a company above, tap “Add to watchlist” on any company
            page, or pick a few well-known companies below to see how your
            dashboard works.
          </p>
          <div className="watch-empty__starters">
            <p className="watch-empty__label">Add popular companies to try</p>
            <ul
              className="chip-list watch-empty__chips"
              role="list"
              aria-label="Popular companies to add"
            >
              {STARTER_COMPANIES.map(starter => (
                <li key={starter.ticker}>
                  <button
                    type="button"
                    className="chip watch-starter-chip"
                    onClick={() => handleAddTicker(starter.ticker)}
                  >
                    <span aria-hidden="true">+</span>
                    <span className="chip__ticker">{starter.ticker}</span>
                    <span>{starter.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="watch-empty__restore">
            <span>Have a watchlist backup?</span>
            <label className="button button--quiet watch-toolbar__btn watch-toolbar__file-btn">
              Import JSON
              <input
                type="file"
                accept=".json,application/json"
                className="visually-hidden"
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  void handleImportFile(file);
                }}
              />
            </label>
          </div>
        </div>
      ) : (
        <div className="watch-layout">
          <div className="watch-layout__main">
            <div className="watch-summary">
              <div className="watch-summary__top">
                <p className="watch-summary__headline">
                  {buildSummaryLine(watchlist, snapshots)}
                </p>
              </div>

              {client.usesSampleData && <SampleDataNotice />}

              <div className="watch-summary__controls">
                <div className="watch-summary__left-controls">
                  <label className="watch-sort" htmlFor={sortId}>
                    <span>Sort by</span>
                    <select
                      id={sortId}
                      className="watch-sort__select"
                      value={sortOrder}
                      onChange={event => {
                        const value = event.target.value;
                        if (isSortOrder(value)) {
                          setSortOrder(value);
                        }
                      }}
                    >
                      <option value="recent">Recently added</option>
                      <option value="day">Today’s move</option>
                      <option value="week">This week’s move</option>
                      <option value="name">Name (A–Z)</option>
                    </select>
                  </label>
                </div>

                <div className="watch-summary__right-controls">
                  <button
                    type="button"
                    className="button button--quiet watch-toolbar__btn"
                    onClick={handleExportJson}
                  >
                    Export JSON
                  </button>
                  <label className="button button--quiet watch-toolbar__btn watch-toolbar__file-btn">
                    Import JSON
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="visually-hidden"
                      onChange={event => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        void handleImportFile(file);
                      }}
                    />
                  </label>
                </div>
              </div>

              {showCompare && (
                <div className="watch-compare-bar">
                  <span>
                    {activeSelected.length === 0
                      ? 'Tick 2 or 3 companies below to compare them side by side.'
                      : activeSelected.length === 1
                        ? `1 selected (${activeSelected[0]}) — pick 1 or 2 more to compare.`
                        : `${activeSelected.length} of ${MAX_COMPARE} selected to compare.`}
                  </span>
                  <div className="watch-compare-bar__actions">
                    {activeSelected.length >= 1 && (
                      <button
                        type="button"
                        className="button button--quiet watch-toolbar__btn"
                        onClick={() => setSelectedTickers([])}
                      >
                        Clear
                      </button>
                    )}
                    {activeSelected.length >= 2 && (
                      <Link
                        className="button button--primary watch-compare-bar__cta"
                        to={compareHref}
                      >
                        Compare selected ({activeSelected.length}) →
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>

            <ul
              ref={listRef}
              className="watchlist watch-list"
              role="list"
              aria-label="Watchlist"
            >
              {sortedWatchlist.map((item, index) => {
                const isSelected = activeSelected.includes(item.ticker);
                return (
                  <WatchlistRow
                    key={item.ticker}
                    item={item}
                    snapshot={snapshots[item.ticker]}
                    showCompare={showCompare}
                    selected={isSelected}
                    disableSelect={
                      !isSelected && activeSelected.length >= MAX_COMPARE
                    }
                    onToggleSelect={() => handleToggleSelect(item.ticker)}
                    onRemove={() => {
                      removedIndexRef.current = index;
                      removeFromWatchlist(item.ticker);
                    }}
                  />
                );
              })}
            </ul>
          </div>

          <div className="watch-layout__aside">
            <WatchlistBrief entries={briefEntries} />
          </div>
        </div>
      )}
    </div>
  );
}
