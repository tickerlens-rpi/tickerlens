import {Link} from 'react-router';
import {CompanySearch} from '../components/company_search';
import {SampleOverview} from '../components/sample_overview';
import {POPULAR_TICKERS} from '../content/popular_tickers';
import {useResearchClient} from '../data/research_context';
import {useRecentTickers} from '../lib/use_recent_tickers';
import {useWatchlist} from '../lib/use_watchlist';

/** Top band of the landing page: headline, company search, quick jumps and live sample card. */
export function Hero() {
  const client = useResearchClient();
  const recent = useRecentTickers();
  const watchlist = useWatchlist();
  const personal = uniqueTickers([
    ...recent,
    ...watchlist.map(item => item.ticker),
  ]).slice(0, 6);

  return (
    <section className="hero" id="top" aria-labelledby="hero-title">
      <div className="hero__inner container">
        <div className="hero__copy">
          <p className="eyebrow">AI-assisted stock research · Built at RPI</p>
          <h1 className="hero__title" id="hero-title">
            Stock research that <em>explains itself.</em>
          </h1>
          <p className="hero__lede">
            TickerLens turns market data, financial metrics and company news
            into plain-language research you can actually read, with the source
            behind every claim.
          </p>
          <div id="search" className="hero__search">
            <CompanySearch />
          </div>
          <nav className="hero__shortcuts" aria-label="Popular companies">
            <span className="hero__shortcuts-label">Popular:</span>
            <ul className="chip-list">
              {POPULAR_TICKERS.map(item => (
                <li key={item.ticker}>
                  <Link
                    className="chip chip--mono"
                    to={`/company/${encodeURIComponent(item.ticker)}`}
                  >
                    {item.ticker}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {personal.length > 0 && (
            <nav
              className="hero__shortcuts"
              aria-label="Your recent and watched companies"
            >
              <span className="hero__shortcuts-label">Jump back in:</span>
              <ul className="chip-list">
                {personal.map(ticker => (
                  <li key={ticker}>
                    <Link
                      className="chip chip--mono"
                      to={`/company/${encodeURIComponent(ticker)}`}
                    >
                      {ticker}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <p className="hero__hint">
            Try Apple or NKE, or press <kbd>⌘K</kbd> anytime to search.
            {client.usesSampleData &&
              ' Until real market data is connected, every company page uses sample data.'}{' '}
            For AI news summaries and answers,{' '}
            <Link to="/settings">connect your AI</Link>.
          </p>
        </div>
        <div className="hero__visual">
          <SampleOverview />
        </div>
      </div>
    </section>
  );
}

function uniqueTickers(tickers: readonly string[]): string[] {
  return [...new Set(tickers)];
}
