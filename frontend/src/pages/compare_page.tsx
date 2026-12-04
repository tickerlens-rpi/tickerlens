import {useCallback, useMemo, useState} from 'react';
import {Navigate, useSearchParams} from 'react-router';
import {CompanySearch} from '../components/company_search';
import {CompareAi} from '../components/compare_ai';
import {CompareChart} from '../components/compare_chart';
import {CompareTable} from '../components/compare_table';
import {PageHeading} from '../components/page_heading';
import {ResearchDisclaimer} from '../components/research_disclaimer';
import {SampleDataNotice} from '../components/sample_data_notice';
import {ChartSkeleton, SkeletonBlock} from '../components/skeleton';
import type {ChartRange, Company} from '../data/research';
import {useResearchClient} from '../data/research_context';
import {MAX_COMPARE_STOCKS} from '../lib/ai/compare_summary';
import type {ComparedStock} from '../lib/ai/compare_summary';
import {useDocumentTitle} from '../lib/hooks';
import {shortName} from '../lib/text';
import {isValidTicker, normalizeTicker} from '../lib/ticker';
import {useAsync} from '../lib/use_async';
import {useWatchlist} from '../lib/use_watchlist';
import '../styles/compare.css';

interface StarterMatchup {
  label: string;
  note: string;
  tickers: readonly string[];
}

const STARTER_MATCHUPS: readonly StarterMatchup[] = [
  {
    label: 'Apple vs. Microsoft',
    note: 'Two everyday tech giants with different businesses',
    tickers: ['AAPL', 'MSFT'],
  },
  {
    label: 'Nike vs. Starbucks',
    note: 'Familiar consumer brands compared side by side',
    tickers: ['NKE', 'SBUX'],
  },
  {
    label: 'Nvidia vs. Tesla',
    note: 'Two faster-moving, higher-swing growth stories',
    tickers: ['NVDA', 'TSLA'],
  },
  {
    label: 'Big Tech trio',
    note: 'Apple, Microsoft, and Alphabet all on one chart',
    tickers: ['AAPL', 'MSFT', 'GOOGL'],
  },
];

interface LoadedEntry {
  ticker: string;
  stock?: ComparedStock;
}

/**
 * Multi-stock side-by-side comparison workbench at `/compare` and
 * `/compare?tickers=AAPL,MSFT`. Syncs up to 3 companies to the URL so every
 * comparison can be shared or reloaded cleanly.
 */
export function ComparePage() {
  const client = useResearchClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const watchlist = useWatchlist();
  const [pickerNotice, setPickerNotice] = useState('');
  const [periodReturns, setPeriodReturns] = useState<{
    key: string;
    range: ChartRange;
    returns: Readonly<Record<string, number>>;
  }>();

  const rawParam = searchParams.get('tickers');
  const selectedTickers = useMemo(
    () => parseTickersParam(rawParam),
    [rawParam],
  );
  const tickersKey = selectedTickers.join(',');

  useDocumentTitle(
    selectedTickers.length >= 2
      ? `Compare ${selectedTickers.join(' vs. ')} · TickerLens`
      : 'Compare companies · TickerLens',
  );

  const loadSelected = useCallback(async (): Promise<LoadedEntry[]> => {
    const tickers = tickersKey === '' ? [] : tickersKey.split(',');
    return Promise.all(
      tickers.map(async ticker => {
        const [company, overview, insights] = await Promise.all([
          client.getCompany(ticker),
          client.getOverview(ticker).catch(() => undefined),
          client.getInsights
            ? client.getInsights(ticker).catch(() => undefined)
            : Promise.resolve(undefined),
        ]);
        if (!company) {
          return {ticker};
        }
        return {ticker, stock: {company, overview, insights}};
      }),
    );
  }, [client, tickersKey]);

  const loaded = useAsync(loadSelected);

  const {entryMap, readyStocks, readyCompanies, missingTickers} =
    useMemo(() => {
      const entries: LoadedEntry[] =
        loaded.status === 'ready'
          ? loaded.value
          : loaded.status === 'loading' && loaded.previous
            ? loaded.previous.filter(entry =>
                selectedTickers.includes(entry.ticker),
              )
            : [];
      const map = new Map(entries.map(entry => [entry.ticker, entry]));
      const stocks: ComparedStock[] = [];
      const missing: string[] = [];

      for (const ticker of selectedTickers) {
        const entry = map.get(ticker);
        if (entry?.stock) {
          stocks.push(entry.stock);
        } else if (loaded.status === 'ready' && entry && !entry.stock) {
          missing.push(ticker);
        }
      }

      return {
        entryMap: map,
        readyStocks: stocks,
        readyCompanies: stocks.map(item => item.company),
        missingTickers: missing,
      };
    }, [loaded, selectedTickers]);
  const readyKey = readyCompanies.map(item => item.ticker).join(',');

  const handlePeriodReturnsChange = useCallback(
    (info: {range: ChartRange; returns: Readonly<Record<string, number>>}) => {
      setPeriodReturns({
        key: readyKey,
        range: info.range,
        returns: info.returns,
      });
    },
    [readyKey],
  );

  const aiStocks: ComparedStock[] = useMemo(
    () =>
      readyStocks.map(stock => {
        const change =
          periodReturns?.key === readyKey
            ? periodReturns.returns[stock.company.ticker]
            : undefined;
        return change !== undefined && periodReturns
          ? {...stock, periodReturn: {range: periodReturns.range, change}}
          : stock;
      }),
    [periodReturns, readyKey, readyStocks],
  );

  // Canonicalize messy URLs (lowercase, duplicates, >3 tickers) in place.
  if (rawParam !== null && rawParam !== tickersKey) {
    const target =
      tickersKey === ''
        ? '/compare'
        : `/compare?tickers=${selectedTickers.map(encodeURIComponent).join(',')}`;
    return <Navigate replace to={target} />;
  }

  function applyTickers(next: readonly string[]) {
    const clean = dedupeTickers(next);
    setPickerNotice('');
    if (clean.length === 0) {
      setSearchParams({});
    } else {
      setSearchParams({tickers: clean.join(',')});
    }
  }

  function addCompany(company: Company) {
    if (selectedTickers.includes(company.ticker)) {
      setPickerNotice(`${company.ticker} is already in this comparison.`);
      return;
    }
    if (selectedTickers.length >= MAX_COMPARE_STOCKS) {
      setPickerNotice(
        `You can compare up to ${MAX_COMPARE_STOCKS} companies at once.`,
      );
      return;
    }
    applyTickers([...selectedTickers, company.ticker]);
  }

  function removeTicker(ticker: string) {
    applyTickers(selectedTickers.filter(item => item !== ticker));
  }

  const watchlistTickers = watchlist
    .slice(0, MAX_COMPARE_STOCKS)
    .map(item => item.ticker);
  const canCompareWatchlist = watchlistTickers.length >= 2;
  const atLimit = selectedTickers.length >= MAX_COMPARE_STOCKS;
  const isInitialLoad =
    loaded.status === 'loading' &&
    selectedTickers.length >= 2 &&
    readyStocks.length < 2;

  return (
    <div className="app-page container compare-page">
      <PageHeading eyebrow="Compare" title="Compare companies side by side">
        <p>
          Pick two or three companies to see how their prices, company size,
          sales growth, and steadiness stack up — explained in plain everyday
          English.
        </p>
      </PageHeading>

      {client.usesSampleData && <SampleDataNotice />}
      <ResearchDisclaimer />

      <section className="compare-picker" aria-label="Choose companies">
        <div className="compare-picker__top">
          <div className="compare-picker__selected">
            <span className="compare-picker__label">
              Selected ({selectedTickers.length} of {MAX_COMPARE_STOCKS})
            </span>
            {selectedTickers.length === 0 ? (
              <p className="compare-picker__empty">
                No companies selected yet. Search for a company or pick a
                starter matchup below.
              </p>
            ) : (
              <ul className="compare-pills" aria-label="Selected companies">
                {selectedTickers.map((ticker, index) => {
                  const company = entryMap.get(ticker)?.stock?.company;
                  return (
                    <li key={ticker} className="compare-pill">
                      <span
                        className={`compare-line-swatch compare-line-swatch--${index}`}
                        aria-hidden="true"
                      />
                      <span className="compare-pill__ticker">{ticker}</span>
                      {company && (
                        <span className="compare-pill__name">
                          {shortName(company)}
                        </span>
                      )}
                      <button
                        type="button"
                        className="compare-pill__remove"
                        aria-label={`Remove ${ticker} from comparison`}
                        onClick={() => removeTicker(ticker)}
                      >
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="compare-picker__search">
            {atLimit ? (
              <p className="compare-picker__limit" role="status">
                Comparing {MAX_COMPARE_STOCKS} companies (maximum). Remove one
                to swap in another.
              </p>
            ) : (
              <CompanySearch
                variant="compact"
                label="Add a company to compare"
                onChoose={addCompany}
              />
            )}
          </div>
        </div>

        <p className="compare-picker__status" role="status" aria-live="polite">
          {pickerNotice}
        </p>

        {missingTickers.length > 0 && (
          <p className="compare-picker__missing" role="status">
            No company found for {missingTickers.join(', ')}. Remove it or pick
            another company above.
          </p>
        )}

        {selectedTickers.length >= 2 && (
          <div className="compare-presets" aria-label="Quick starter matchups">
            <span className="compare-presets__label">Try a matchup:</span>
            {STARTER_MATCHUPS.map(matchup => (
              <button
                key={matchup.label}
                type="button"
                className="chip"
                onClick={() => applyTickers(matchup.tickers)}
              >
                {matchup.label}
              </button>
            ))}
            {canCompareWatchlist && (
              <button
                type="button"
                className="chip chip--watchlist"
                onClick={() => applyTickers(watchlistTickers)}
              >
                Compare your watchlist
              </button>
            )}
          </div>
        )}
      </section>

      {selectedTickers.length < 2 && (
        <section className="compare-starters" aria-label="Starter matchups">
          <h2 className="compare-starters__title">
            {selectedTickers.length === 1
              ? `Add one more company to compare with ${readyStocks[0] ? shortName(readyStocks[0].company) : selectedTickers[0]}`
              : 'Pick a starter matchup or search above'}
          </h2>
          <p className="compare-starters__copy">
            Not sure where to begin? Tap any matchup below to see how two or
            three well-known companies compare over the past year.
          </p>
          <ul className="compare-starters__grid">
            {canCompareWatchlist && (
              <li>
                <button
                  type="button"
                  className="compare-starter-card compare-starter-card--watchlist"
                  onClick={() => applyTickers(watchlistTickers)}
                >
                  <span className="compare-starter-card__title">
                    Compare your watchlist
                  </span>
                  <span className="compare-starter-card__tickers">
                    {watchlistTickers.join(' · ')}
                  </span>
                  <span className="compare-starter-card__note">
                    Your first {watchlistTickers.length} saved companies side by
                    side
                  </span>
                </button>
              </li>
            )}
            {STARTER_MATCHUPS.map(matchup => (
              <li key={matchup.label}>
                <button
                  type="button"
                  className="compare-starter-card"
                  onClick={() => applyTickers(matchup.tickers)}
                >
                  <span className="compare-starter-card__title">
                    {matchup.label}
                  </span>
                  <span className="compare-starter-card__tickers">
                    {matchup.tickers.join(' · ')}
                  </span>
                  <span className="compare-starter-card__note">
                    {matchup.note}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isInitialLoad && (
        <>
          <ChartSkeleton />
          <SkeletonBlock
            lines={6}
            label={`Loading comparison for ${selectedTickers.join(', ')}…`}
          />
        </>
      )}

      {loaded.status === 'error' && selectedTickers.length >= 2 && (
        <p className="research__empty">
          Could not load these companies right now. Reload the page to try
          again.
        </p>
      )}

      {readyStocks.length >= 2 && (
        <>
          <CompareChart
            companies={readyCompanies}
            onPeriodReturnsChange={handlePeriodReturnsChange}
          />
          <CompareTable stocks={readyStocks} />
          <CompareAi
            key={readyKey}
            stocks={aiStocks}
            usesSampleData={client.usesSampleData}
          />
        </>
      )}
    </div>
  );
}

function parseTickersParam(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  return dedupeTickers(raw.split(','));
}

function dedupeTickers(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const symbol = normalizeTicker(raw);
    if (symbol && isValidTicker(symbol) && !seen.has(symbol)) {
      seen.add(symbol);
      result.push(symbol);
      if (result.length === MAX_COMPARE_STOCKS) {
        break;
      }
    }
  }
  return result;
}
