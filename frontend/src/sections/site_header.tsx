import {useEffect, useState} from 'react';
import {Link, useLocation} from 'react-router';
import {CommandPalette} from '../components/command_palette';
import {LensMark} from '../components/lens_mark';
import {TextSizeControl} from '../components/text_size_control';
import {PROVIDERS} from '../lib/ai/connection';
import {useAiConnection} from '../lib/ai/use_connection';

interface NavItem {
  to: string;
  label: string;
  /** Other address prefixes that count as this section. */
  alsoActiveUnder?: readonly string[];
}

const NAV_ITEMS: readonly NavItem[] = [
  {to: '/', label: 'Research', alsoActiveUnder: ['/company/', '/research/']},
  {to: '/compare', label: 'Compare'},
  {to: '/watchlist', label: 'Watchlist'},
  {to: '/settings', label: 'Settings'},
];

/** Header on every page: home link, navigation, quick search, AI status and text size. */
export function SiteHeader() {
  const connection = useAiConnection();
  const {pathname} = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(current => !current);
        return;
      }
      if (
        event.key === '/' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isEditableTarget(event.target)
      ) {
        event.preventDefault();
        setPaletteOpen(true);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      <header className="site-header">
        <div className="site-header__inner container">
          <Link className="wordmark" to="/">
            <LensMark className="wordmark__mark" />
            <span>
              Ticker<em>Lens</em>
            </span>
          </Link>
          <nav className="site-nav" aria-label="Primary">
            <ul>
              {NAV_ITEMS.map(item => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={isActive(item, pathname) ? 'page' : undefined}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="site-header__actions">
            <button
              type="button"
              className="quick-search-trigger"
              onClick={() => setPaletteOpen(true)}
              aria-label="Quick search companies"
            >
              <span className="quick-search-trigger__label">Search…</span>
              <kbd className="quick-search-trigger__kbd" aria-hidden="true">
                ⌘K
              </kbd>
            </button>
            <Link
              className={`ai-status${connection ? ' ai-status--on' : ''}`}
              to="/settings"
            >
              <span className="ai-status__dot" aria-hidden="true" />
              {connection ? (
                <span>
                  {PROVIDERS[connection.provider].product}
                  <span className="ai-status__long"> connected</span>
                </span>
              ) : (
                'Connect AI'
              )}
            </Link>
            <TextSizeControl />
          </div>
        </div>
      </header>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
    </>
  );
}

function isActive(item: NavItem, pathname: string): boolean {
  const prefixes = [item.to, ...(item.alsoActiveUnder ?? [])];
  return prefixes.some(prefix => {
    if (prefix === '/') {
      return pathname === '/';
    }
    return (
      pathname === prefix ||
      pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)
    );
  });
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}
