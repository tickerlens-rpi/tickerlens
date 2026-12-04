import {useId, useState} from 'react';
import type {CSSProperties, KeyboardEvent} from 'react';
import {Link} from 'react-router';
import type {ComparedStock} from '../lib/ai/compare_summary';
import {
  formatChange,
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatRatio,
} from '../lib/format';
import {shortName} from '../lib/text';

interface CompareTableProps {
  /** Two or three loaded companies to compare side by side. */
  stocks: readonly ComparedStock[];
}

interface CompareTableStyle extends CSSProperties {
  '--col-1'?: string;
  '--col-2'?: string;
  '--col-3'?: string;
}

type MetricId =
  | 'price'
  | 'dayChange'
  | 'weekChange'
  | 'marketCap'
  | 'revenueGrowth'
  | 'peRatio'
  | 'netMargin'
  | 'beta'
  | 'yearRange'
  | 'analysts';

interface CellDisplay {
  text: string;
  tone?: 'up' | 'down';
  /** Optional numeric value used only for neutral factual callout badges. */
  numeric?: number;
}

interface MetricRow {
  id: MetricId;
  label: string;
  explanation: string;
  cell(stock: ComparedStock): CellDisplay;
  /** Optional factual, non-judgmental badge for clear single-leader rows. */
  leaderBadge?: {
    label: string;
    mode: 'max-positive' | 'min-positive';
  };
}

const NOT_AVAILABLE = '—';

const METRIC_ROWS: readonly MetricRow[] = [
  {
    id: 'price',
    label: 'Share price',
    explanation:
      'What one share costs right now. A higher share price does not mean a bigger or pricier company on its own — check “Company size” and “Price vs. profit” to compare fairly.',
    cell: ({overview}) => ({
      text: overview ? formatPrice(overview.price) : NOT_AVAILABLE,
    }),
  },
  {
    id: 'dayChange',
    label: 'Today’s move',
    explanation:
      'How much each stock moved since the previous trading day ended. Daily moves are noisy, so one up or down day rarely tells the whole story.',
    cell: ({overview}) => formatSignedMove(overview?.dayChange),
  },
  {
    id: 'weekChange',
    label: 'Past week',
    explanation:
      'How much each stock moved over the last five trading days. A week smooths out single-day bumps and shows recent momentum.',
    cell: ({overview}) => formatSignedMove(overview?.weekChange),
  },
  {
    id: 'marketCap',
    label: 'Company size',
    explanation:
      'Market capitalisation: share price times total shares, or what the market values the whole company at. Larger companies tend to be steadier, while smaller ones can swing more.',
    cell: ({overview}) => ({
      text:
        overview?.marketCap !== undefined
          ? formatCompactUsd(overview.marketCap)
          : NOT_AVAILABLE,
      numeric: overview?.marketCap,
    }),
    leaderBadge: {label: 'Largest', mode: 'max-positive'},
  },
  {
    id: 'revenueGrowth',
    label: 'Yearly sales growth',
    explanation:
      'How fast total sales grew or shrank compared with a year earlier. Faster sales growth often brings excitement — and bigger price swings if growth slows.',
    cell: ({overview}) => ({
      ...formatSignedMove(overview?.revenueGrowth),
      numeric: overview?.revenueGrowth,
    }),
    leaderBadge: {label: 'Fastest', mode: 'max-positive'},
  },
  {
    id: 'peRatio',
    label: 'Price vs. profit (P/E)',
    explanation:
      'Roughly how many dollars investors pay for every $1 of yearly profit. A higher number usually means investors expect faster future growth; “n/a” means the company had a net loss.',
    cell: ({overview}) => {
      if (!overview) {
        return {text: NOT_AVAILABLE};
      }
      if (overview.peRatio !== undefined) {
        return {text: formatRatio(overview.peRatio)};
      }
      if (overview.eps !== undefined && overview.eps <= 0) {
        return {text: 'n/a'};
      }
      return {text: NOT_AVAILABLE};
    },
  },
  {
    id: 'netMargin',
    label: 'Profit kept per $1 of sales',
    explanation:
      'Net profit margin: out of every $1 customers spend, how much the company keeps as profit after paying costs and taxes. Keeping more gives extra cushion during slow periods.',
    cell: ({overview}) => {
      if (overview?.netMargin === undefined) {
        return {text: NOT_AVAILABLE};
      }
      const sign = overview.netMargin < 0 ? '−' : '';
      return {
        text: `${sign}${formatPercent(overview.netMargin)}`,
        tone: overview.netMargin < 0 ? 'down' : undefined,
        numeric: overview.netMargin,
      };
    },
    leaderBadge: {label: 'Most kept', mode: 'max-positive'},
  },
  {
    id: 'beta',
    label: 'Price swings vs. market',
    explanation:
      'Beta compares how bumpy a stock is with the overall US market (1.00×). Numbers below 1.00× tend to move more calmly; higher numbers tend to swing harder in both directions.',
    cell: ({overview}) => ({
      text:
        overview?.beta !== undefined
          ? `${overview.beta.toFixed(2)}×`
          : NOT_AVAILABLE,
      numeric: overview?.beta,
    }),
    leaderBadge: {label: 'Calmest', mode: 'min-positive'},
  },
  {
    id: 'yearRange',
    label: 'Past year’s price range',
    explanation:
      'The lowest and highest prices each stock traded at over the past 52 weeks. Comparing today’s price to this range shows whether a stock sits near a recent high or low.',
    cell: ({overview}) => ({
      text:
        overview?.week52Low !== undefined && overview.week52High !== undefined
          ? `${formatPrice(overview.week52Low)} – ${formatPrice(overview.week52High)}`
          : NOT_AVAILABLE,
    }),
  },
  {
    id: 'analysts',
    label: 'What analysts think',
    explanation:
      'Share of professional analysts who currently rate the stock positively, with the total analyst count in parentheses. Analysts get things wrong too — treat this as one viewpoint, not a guarantee.',
    cell: ({insights}) => {
      const rec = insights?.recommendations;
      if (!rec) {
        return {text: NOT_AVAILABLE};
      }
      const positive = rec.strongBuy + rec.buy;
      const total = positive + rec.hold + rec.sell + rec.strongSell;
      if (total <= 0) {
        return {text: NOT_AVAILABLE};
      }
      const pct = Math.round((positive / total) * 100);
      return {text: `${pct}% positive (${total})`};
    },
  },
];

/**
 * Plain-English side-by-side comparison table following responsive-table
 * guidance: sticky column and row headers on desktop, container-query stacked
 * cards with injected CSS variable labels below 600px, and tap-to-explain
 * metric definitions underneath.
 */
export function CompareTable({stocks}: CompareTableProps) {
  const [openId, setOpenId] = useState<MetricId>();
  const titleId = useId();
  const captionId = useId();
  const explainerId = useId();

  const openMetric = METRIC_ROWS.find(row => row.id === openId);

  const tableStyle: CompareTableStyle = {
    '--col-1': cssString(columnLabel(stocks[0])),
    '--col-2': cssString(columnLabel(stocks[1])),
    '--col-3': cssString(columnLabel(stocks[2])),
  };

  const companyNames = stocks
    .map(item => shortName(item.company))
    .join(' vs. ');

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && openMetric) {
      event.stopPropagation();
      setOpenId(undefined);
    }
  }

  return (
    <section
      className="compare-section"
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
    >
      <div className="compare-section__head">
        <h2 className="research__heading" id={titleId}>
          Side-by-side numbers
        </h2>
        <span className="figures__hint">
          Tap any row label to see what it means
        </span>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="compare-table-wrap"
      >
        <table className="compare-table" style={tableStyle}>
          <caption id={captionId} className="compare-table__caption">
            Side-by-side key figures comparing {companyNames}
          </caption>
          <thead>
            <tr>
              <th scope="col" className="compare-table__corner">
                What you’re comparing
              </th>
              {stocks.map((stock, index) => (
                <th
                  key={stock.company.ticker}
                  scope="col"
                  className="compare-table__col-head"
                >
                  <Link
                    className="compare-table__company-link"
                    to={`/company/${encodeURIComponent(stock.company.ticker)}`}
                  >
                    <span className="compare-table__company-top">
                      <span
                        className={`compare-line-swatch compare-line-swatch--${index}`}
                        aria-hidden="true"
                      />
                      <span className="compare-table__ticker">
                        {stock.company.ticker}
                      </span>
                    </span>
                    <span className="compare-table__company-name">
                      {shortName(stock.company)}
                    </span>
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {METRIC_ROWS.map(row => {
              const cells = stocks.map(stock => row.cell(stock));
              const leaderIndex = findLeaderIndex(cells, row.leaderBadge);
              const isOpen = openId === row.id;
              return (
                <tr key={row.id} data-open={isOpen || undefined}>
                  <th scope="row" className="compare-table__row-head">
                    <button
                      type="button"
                      className="compare-table__label"
                      aria-expanded={isOpen}
                      aria-controls={explainerId}
                      onClick={() =>
                        setOpenId(current =>
                          current === row.id ? undefined : row.id,
                        )
                      }
                    >
                      {row.label}
                    </button>
                  </th>
                  {cells.map((cell, index) => (
                    <td
                      key={stocks[index].company.ticker}
                      className={`compare-table__cell${cell.tone ? ` compare-table__cell--${cell.tone}` : ''}`}
                    >
                      <span className="compare-table__cell-inner">
                        <span className="compare-table__value">
                          {cell.text}
                        </span>
                        {leaderIndex === index && row.leaderBadge && (
                          <span className="compare-table__badge">
                            {row.leaderBadge.label}
                          </span>
                        )}
                      </span>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div id={explainerId} className="figures__explainer" hidden={!openMetric}>
        {openMetric && (
          <>
            <div className="figures__explainer-body">
              <p>
                <strong className="figures__explainer-title">
                  {openMetric.label}
                </strong>{' '}
                {openMetric.explanation}
              </p>
            </div>
            <button
              type="button"
              className="figures__close"
              onClick={() => setOpenId(undefined)}
            >
              Close
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function formatSignedMove(value: number | undefined): CellDisplay {
  if (value === undefined) {
    return {text: NOT_AVAILABLE};
  }
  const text = formatChange(value);
  if (text === '0.0%') {
    return {text};
  }
  return {text, tone: value > 0 ? 'up' : 'down'};
}

function findLeaderIndex(
  cells: readonly CellDisplay[],
  config: MetricRow['leaderBadge'],
): number | undefined {
  if (!config) {
    return undefined;
  }
  const candidates = cells
    .map((cell, index) => ({index, value: cell.numeric}))
    .filter(
      (entry): entry is {index: number; value: number} =>
        entry.value !== undefined && Number.isFinite(entry.value),
    );
  if (candidates.length < 2) {
    return undefined;
  }
  const sorted = [...candidates].sort((a, b) =>
    config.mode === 'max-positive' ? b.value - a.value : a.value - b.value,
  );
  const best = sorted[0];
  const second = sorted[1];
  if (best.value <= 0) {
    return undefined;
  }
  if (Math.abs(best.value - second.value) < 1e-6) {
    return undefined;
  }
  return best.index;
}

function columnLabel(stock: ComparedStock | undefined): string {
  if (!stock) {
    return '';
  }
  return `${stock.company.ticker} · ${shortName(stock.company)}`;
}

function cssString(value: string): string {
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}
