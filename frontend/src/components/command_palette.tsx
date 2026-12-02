import {useCallback, useEffect, useId, useMemo, useRef, useState} from 'react';
import type {KeyboardEvent} from 'react';
import {useNavigate} from 'react-router';
import {POPULAR_TICKERS} from '../content/popular_tickers';
import type {Company} from '../data/research';
import {useResearchClient} from '../data/research_context';
import {useDebouncedValue} from '../lib/hooks';
import {useAsync} from '../lib/use_async';
import {useRecentTickers} from '../lib/use_recent_tickers';
import {useWatchlist} from '../lib/use_watchlist';

const SUGGESTION_DELAY_MS = 120;

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteItem {
  ticker: string;
  subtitle: string;
  badge?: string;
}

/**
 * Global quick-jump dialog opened with Cmd/Ctrl+K, `/` or the header Search
 * button. Uses the native `<dialog>` element with `showModal()`, `closedby="any"`
 * and a pointer bounding-box fallback where `closedby` is unsupported.
 */
export function CommandPalette({open, onClose}: CommandPaletteProps) {
  const client = useResearchClient();
  const navigate = useNavigate();
  const recent = useRecentTickers();
  const watchlist = useWatchlist();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const trimmed = query.trim();
  const debounced = useDebouncedValue(trimmed, SUGGESTION_DELAY_MS);
  const loadMatches = useCallback(
    () =>
      !open || debounced === ''
        ? Promise.resolve<Company[]>([])
        : client.searchCompanies(debounced),
    [client, debounced, open],
  );
  const matches = useAsync(loadMatches);

  const searchItems: PaletteItem[] = useMemo(() => {
    const list =
      matches.status === 'ready'
        ? matches.value
        : matches.status === 'loading'
          ? (matches.previous ?? [])
          : [];
    return list.map(company => ({
      ticker: company.ticker,
      subtitle: company.name,
      badge: company.exchange,
    }));
  }, [matches]);

  const browseSections = useMemo(() => {
    const raw: Array<{title: string; items: PaletteItem[]}> = [];
    if (recent.length > 0) {
      raw.push({
        title: 'Recently viewed',
        items: recent.map(ticker => ({ticker, subtitle: 'Recent'})),
      });
    }
    if (watchlist.length > 0) {
      raw.push({
        title: 'Your watchlist',
        items: watchlist.slice(0, 6).map(item => ({
          ticker: item.ticker,
          subtitle: item.note ? item.note.slice(0, 48) : 'Saved on watchlist',
        })),
      });
    }
    raw.push({
      title: 'Popular companies',
      items: POPULAR_TICKERS.map(item => ({
        ticker: item.ticker,
        subtitle: item.label,
      })),
    });
    let offset = 0;
    return raw.map(section => {
      const startIndex = offset;
      offset += section.items.length;
      return {...section, startIndex};
    });
  }, [recent, watchlist]);

  const flatItems: PaletteItem[] = useMemo(
    () =>
      trimmed !== ''
        ? searchItems
        : browseSections.flatMap(section => section.items),
    [browseSections, searchItems, trimmed],
  );

  const clampedIndex =
    flatItems.length === 0 ? -1 : Math.min(activeIndex, flatItems.length - 1);

  const dismiss = useCallback(() => {
    setQuery('');
    setActiveIndex(0);
    onClose();
  }, [onClose]);

  // Synchronise the native `<dialog>` open state and light-dismiss attribute.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    dialog.setAttribute('closedby', 'any');
    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
      inputRef.current?.focus();
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
      dialog.returnValue = '';
    }
  }, [open]);

  // Listen for native close (Esc, closedby="any", form method="dialog").
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    function handleClose() {
      if (dialog) {
        dialog.returnValue = '';
      }
      setQuery('');
      setActiveIndex(0);
      onClose();
    }
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  // Fallback for browsers that do not yet support `<dialog closedby="any">`.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    const isOutside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    let pressedOutside = false;
    const onPointerDown = (event: PointerEvent) => {
      pressedOutside = isOutside(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutside(event) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };
    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  function openCompany(ticker: string) {
    setQuery('');
    setActiveIndex(0);
    dismiss();
    void navigate(`/company/${encodeURIComponent(ticker)}`);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (flatItems.length > 0) {
          setActiveIndex(current => (current + 1) % flatItems.length);
        }
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (flatItems.length > 0) {
          setActiveIndex(
            current => (current - 1 + flatItems.length) % flatItems.length,
          );
        }
        break;
      case 'Enter': {
        const target = clampedIndex >= 0 ? flatItems[clampedIndex] : undefined;
        if (target) {
          event.preventDefault();
          openCompany(target.ticker);
        }
        break;
      }
      case 'Escape':
        // In jsdom tests where native dialog Esc handling does not fire close,
        // make sure Escape dismisses cleanly when the dialog is open.
        if (open && !('showModal' in HTMLDialogElement.prototype)) {
          event.preventDefault();
          dismiss();
        }
        break;
      default:
        break;
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="palette"
      aria-labelledby={open ? titleId : undefined}
      aria-label={open ? undefined : 'Jump to a company'}
    >
      {open && (
        <div className="palette__inner">
          <div className="palette__head">
            <h1 id={titleId} className="palette__title">
              Jump to a company
            </h1>
            <button
              type="button"
              className="palette__close"
              onClick={dismiss}
              aria-label="Close quick search"
            >
              Close
            </button>
          </div>
          <div className="palette__search">
            <label className="visually-hidden" htmlFor={inputId}>
              Search by company name or ticker
            </label>
            <input
              id={inputId}
              ref={inputRef}
              className="palette__input"
              type="search"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              placeholder="Type a company name or ticker (e.g. Apple or NKE)…"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
            />
          </div>

          <div className="palette__body">
            {trimmed !== '' ? (
              matches.status === 'loading' && searchItems.length === 0 ? (
                <p className="palette__empty" role="status">
                  Searching companies…
                </p>
              ) : searchItems.length === 0 ? (
                <p className="palette__empty" role="status">
                  No companies match “{trimmed}”. Try a name like Apple or a
                  ticker like AAPL.
                </p>
              ) : (
                <ul className="palette__list" aria-label="Search results">
                  {searchItems.map((item, index) => (
                    <li key={item.ticker}>
                      <button
                        type="button"
                        className="palette__item"
                        data-active={index === clampedIndex || undefined}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => openCompany(item.ticker)}
                      >
                        <span className="palette__ticker">{item.ticker}</span>
                        <span className="palette__subtitle">
                          {item.subtitle}
                        </span>
                        {item.badge && (
                          <span className="palette__badge">{item.badge}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              browseSections.map(section => (
                <div key={section.title} className="palette__group">
                  <p className="palette__group-title">{section.title}</p>
                  <ul className="palette__list" aria-label={section.title}>
                    {section.items.map((item, idx) => {
                      const itemIndex = section.startIndex + idx;
                      return (
                        <li key={`${section.title}-${item.ticker}`}>
                          <button
                            type="button"
                            className="palette__item"
                            data-active={
                              itemIndex === clampedIndex || undefined
                            }
                            onMouseEnter={() => setActiveIndex(itemIndex)}
                            onClick={() => openCompany(item.ticker)}
                          >
                            <span className="palette__ticker">
                              {item.ticker}
                            </span>
                            <span className="palette__subtitle">
                              {item.subtitle}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </div>

          <p className="palette__footer">
            <span>↑↓ to move</span>
            <span>Enter to open</span>
            <span>Esc to close</span>
          </p>
        </div>
      )}
    </dialog>
  );
}
