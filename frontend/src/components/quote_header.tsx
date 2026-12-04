import {useState} from 'react';
import type {ReactNode} from 'react';
import type {Company, Overview} from '../data/research';
import {formatChange, formatPrice, formatUpdatedAt} from '../lib/format';

interface QuoteHeaderProps {
  company: Company;
  /** Absent while the figures load or when there are none. */
  overview?: Overview;
  /** Optional workbench action controls rendered neatly inside the header band. */
  actions?: ReactNode;
}

type Direction = 'up' | 'down' | 'flat';

const ARROWS: Record<Direction, string> = {up: '▲', down: '▼', flat: '■'};

/**
 * The top of a company page: identity badge, name, ticker and exchange,
 * optional industry and website, latest price, day/week changes, past-year
 * price range bar, and integrated workbench actions.
 */
export function QuoteHeader({company, overview, actions}: QuoteHeaderProps) {
  const showYearRange =
    overview !== undefined &&
    overview.week52Low !== undefined &&
    overview.week52High !== undefined &&
    overview.week52High > overview.week52Low;

  return (
    <header className="quote">
      <div className="quote__top">
        <div className="quote__identity">
          <CompanyMark
            key={overview?.logo ?? company.ticker}
            ticker={company.ticker}
            name={company.name}
            logo={overview?.logo}
          />
          <div className="quote__meta">
            <div className="quote__symbol-row">
              <p className="quote__symbol">
                {company.ticker} · {company.exchange}
              </p>
              {overview?.industry && (
                <span className="quote__industry">{overview.industry}</span>
              )}
              {overview?.website && (
                <a
                  className="quote__website"
                  href={overview.website}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Website
                  <span aria-hidden="true"> ↗</span>
                  <span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              )}
            </div>
            <h1 className="quote__name">{company.name}</h1>
          </div>
        </div>
        {overview && (
          <div className="quote__price">
            <p className="quote__value">{formatPrice(overview.price)}</p>
            {(overview.dayChange !== undefined ||
              overview.weekChange !== undefined) && (
              <ul className="quote__changes" aria-label="Price changes">
                {overview.dayChange !== undefined && (
                  <li>
                    <Change value={overview.dayChange} period="today" />
                  </li>
                )}
                {overview.weekChange !== undefined && (
                  <li>
                    <Change value={overview.weekChange} period="this week" />
                  </li>
                )}
              </ul>
            )}
            <p className="quote__updated">
              Last updated{' '}
              <time dateTime={overview.asOf}>
                {formatUpdatedAt(overview.asOf)}
              </time>
            </p>
          </div>
        )}
      </div>

      {(showYearRange || actions) && (
        <div className="quote__bar">
          {showYearRange &&
            overview.week52Low !== undefined &&
            overview.week52High !== undefined && (
              <YearRangeBar
                price={overview.price}
                low={overview.week52Low}
                high={overview.week52High}
              />
            )}
          {actions && <div className="quote__actions">{actions}</div>}
        </div>
      )}
    </header>
  );
}

/** Displays the company logo when provided, falling back to an ink monogram. */
function CompanyMark({
  ticker,
  name,
  logo,
}: {
  ticker: string;
  name: string;
  logo?: string;
}) {
  const [failed, setFailed] = useState(false);
  const monogram = ticker.replace(/[^A-Z0-9]/gi, '').slice(0, 4);

  if (logo && !failed) {
    return (
      <span className="quote__mark quote__mark--image">
        <img
          src={logo}
          alt={`${name} logo`}
          width={44}
          height={44}
          onError={() => setFailed(true)}
        />
      </span>
    );
  }

  return (
    <span className="quote__mark" aria-hidden="true">
      {monogram}
    </span>
  );
}

/** Plain-language indicator showing where today's price sits in the past year. */
function YearRangeBar({
  price,
  low,
  high,
}: {
  price: number;
  low: number;
  high: number;
}) {
  const rawPct = ((price - low) / (high - low)) * 100;
  const pct = Math.max(0, Math.min(100, rawPct));
  const positionLabel =
    pct <= 25
      ? 'Near the lower end'
      : pct >= 75
        ? 'Near the higher end'
        : 'Near the middle';

  return (
    <div className="year-range" aria-label="Past year’s price range">
      <div className="year-range__head">
        <span className="year-range__label">Past year’s price range</span>
        <span className="year-range__position">{positionLabel}</span>
      </div>
      <div className="year-range__track-row">
        <span className="year-range__bound">{formatPrice(low)}</span>
        <div className="year-range__track" aria-hidden="true">
          <span className="year-range__fill" style={{width: `${pct}%`}} />
          <span className="year-range__dot" style={{left: `${pct}%`}} />
        </div>
        <span className="year-range__bound">{formatPrice(high)}</span>
      </div>
    </div>
  );
}

/** A change chip. The arrow and sign repeat what the colour says. */
function Change({value, period}: {value: number; period: string}) {
  const formatted = formatChange(value);
  let direction: Direction = 'flat';
  if (formatted.startsWith('+')) {
    direction = 'up';
  } else if (formatted !== '0.0%') {
    direction = 'down';
  }
  return (
    <span className={`change change--${direction}`}>
      <span aria-hidden="true">{ARROWS[direction]}</span> {formatted} {period}
    </span>
  );
}
