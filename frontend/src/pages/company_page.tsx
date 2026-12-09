import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {Link, Navigate, useParams} from 'react-router';
import {AiCopilot} from '../components/ai_copilot';
import {CompanyInsightsPanel} from '../components/company_insights';
import {CompanySearch} from '../components/company_search';
import {NewsList} from '../components/news_list';
import {OverviewFigures} from '../components/overview_figures';
import {PriceChart} from '../components/price_chart';
import {QuoteHeader} from '../components/quote_header';
import type {PendingChatPrompt} from '../components/research_chat';
import {ResearchDisclaimer} from '../components/research_disclaimer';
import {SampleDataNotice} from '../components/sample_data_notice';
import {FiguresSkeleton, QuoteSkeleton} from '../components/skeleton';
import {StaleDataNotice} from '../components/stale_data_notice';
import {WatchButton} from '../components/watch_button';
import type {ChartRange, Company, NewsSummary} from '../data/research';
import {useResearchClient} from '../data/research_context';
import {
  buildResearchMarkdown,
  downloadMarkdownFile,
} from '../lib/export_markdown';
import {useDocumentTitle} from '../lib/hooks';
import {recordRecentTicker} from '../lib/recent_tickers';
import type {ResearchContext} from '../lib/research_prompt';
import {shortName} from '../lib/text';
import {normalizeTicker} from '../lib/ticker';
import {useAsync} from '../lib/use_async';
import {analyzeWeeklyVolatility} from '../lib/volatility';
import {ResearchLayout} from '../sections/research_layout';

/**
 * One company's research workbench, at /company/:ticker. Pairs the price
 * chart, plain-language key figures, analyst/profit highlights and news on
 * the left with a sticky AI Research Copilot on the right.
 */
export function CompanyPage() {
  const {ticker = ''} = useParams();
  const symbol = normalizeTicker(ticker);
  const client = useResearchClient();
  const loadCompany = useCallback(
    () => client.getCompany(symbol),
    [client, symbol],
  );
  const company = useAsync(loadCompany);

  if (ticker !== symbol) {
    // /company/aapl and /company/$AAPL both lead to /company/AAPL.
    return <Navigate replace to={`/company/${encodeURIComponent(symbol)}`} />;
  }

  let body: ReactNode;
  if (company.status === 'loading') {
    body = <QuoteSkeleton label={`Loading ${symbol}…`} />;
  } else if (company.status === 'error') {
    body = <LoadFailed symbol={symbol} />;
  } else if (!company.value) {
    body = <CompanyNotFound symbol={symbol} />;
  } else {
    body = (
      <CompanyResearch key={company.value.ticker} company={company.value} />
    );
  }

  return <ResearchLayout>{body}</ResearchLayout>;
}

function CompanyResearch({company}: {company: Company}) {
  const client = useResearchClient();
  useDocumentTitle(`${company.name} (${company.ticker}) · TickerLens`);

  useEffect(() => {
    recordRecentTicker(company.ticker);
  }, [company.ticker]);

  const loadOverview = useCallback(
    () => client.getOverview(company.ticker),
    [client, company.ticker],
  );
  const loadYearHistory = useCallback(
    () => client.getPriceHistory(company.ticker, '1Y'),
    [client, company.ticker],
  );
  const loadInsights = useCallback(
    () =>
      client.getInsights
        ? client.getInsights(company.ticker)
        : Promise.resolve(undefined),
    [client, company.ticker],
  );
  const loadNews = useCallback(
    () => client.getNews(company.ticker),
    [client, company.ticker],
  );

  const overview = useAsync(loadOverview);
  const yearHistory = useAsync(loadYearHistory);
  const insights = useAsync(loadInsights);
  const news = useAsync(loadNews);

  const [periodChange, setPeriodChange] = useState<{
    range: ChartRange;
    change: number;
  }>();
  const [loadedSummary, setLoadedSummary] = useState<NewsSummary>();
  const [pendingPrompt, setPendingPrompt] = useState<PendingChatPrompt>();
  const promptCounterRef = useRef(0);

  const figures = overview.status === 'ready' ? overview.value : undefined;
  const insightsData = insights.status === 'ready' ? insights.value : undefined;
  const articles = news.status === 'ready' ? news.value : undefined;

  const volatility = useMemo(() => {
    if (yearHistory.status !== 'ready') {
      return undefined;
    }
    return analyzeWeeklyVolatility(
      yearHistory.value,
      shortName(company),
      figures?.weekChange,
    );
  }, [company, figures?.weekChange, yearHistory]);

  const researchContext: ResearchContext = useMemo(
    () => ({
      company,
      overview: figures,
      insights: insightsData,
      periodReturn: periodChange,
      volatility,
      news: articles,
      usesSampleData: client.usesSampleData,
    }),
    [
      articles,
      client.usesSampleData,
      company,
      figures,
      insightsData,
      periodChange,
      volatility,
    ],
  );

  const askCopilot = useCallback((text: string) => {
    promptCounterRef.current += 1;
    setPendingPrompt({id: promptCounterRef.current, text});
  }, []);

  function exportBrief() {
    const markdown = buildResearchMarkdown({
      company,
      overview: figures,
      periodChange,
      volatility,
      summary: loadedSummary,
      insights: insightsData,
      news: articles,
      usesSampleData: client.usesSampleData,
    });
    downloadMarkdownFile(
      `${company.ticker.toLowerCase()}-research-brief.md`,
      markdown,
    );
  }

  let overviewBody: ReactNode;
  if (figures) {
    overviewBody = (
      <OverviewFigures
        company={company}
        overview={figures}
        onAskAi={askCopilot}
      />
    );
  } else if (overview.status === 'loading') {
    overviewBody = <FiguresSkeleton />;
  } else if (overview.status === 'error') {
    overviewBody = (
      <p className="research__empty">
        The key figures could not be loaded. Reload the page to try again.
      </p>
    );
  } else {
    overviewBody = (
      <p className="research__empty">
        Key figures for {company.name} are not available yet.
      </p>
    );
  }

  return (
    <>
      {client.usesSampleData && <SampleDataNotice />}
      {figures?.stale && <StaleDataNotice asOf={figures.asOf} />}
      <QuoteHeader
        company={company}
        overview={figures}
        actions={
          <div className="research__actions">
            <WatchButton ticker={company.ticker} />
            <Link
              className="button"
              to={`/compare?tickers=${encodeURIComponent(company.ticker)}`}
            >
              Compare
            </Link>
            <Link
              className="button"
              to={`/research/${encodeURIComponent(company.ticker)}`}
            >
              Ask AI about {company.ticker}
            </Link>
            <button type="button" className="button" onClick={exportBrief}>
              Export brief
            </button>
          </div>
        }
      />
      <ResearchDisclaimer />
      <div className="workbench">
        <div className="workbench__main">
          <PriceChart
            ticker={company.ticker}
            companyName={company.name}
            onPeriodChange={setPeriodChange}
          />
          {overviewBody}
          <CompanyInsightsPanel
            company={company}
            insights={insightsData}
            loading={insights.status === 'loading'}
            onAskAi={askCopilot}
          />
          <NewsList company={company} onAskAi={askCopilot} />
        </div>
        <div className="workbench__aside">
          <AiCopilot
            company={company}
            context={researchContext}
            volatility={volatility}
            pendingPrompt={pendingPrompt}
            onSummaryLoaded={setLoadedSummary}
          />
        </div>
      </div>
    </>
  );
}

function CompanyNotFound({symbol}: {symbol: string}) {
  useDocumentTitle('Company not found · TickerLens');
  return (
    <div className="research__missing">
      <h1 className="research__missing-title">
        No company found for “{symbol}”
      </h1>
      <p>
        TickerLens covers companies listed on the NYSE and NASDAQ. Search by
        company name or ticker instead.
      </p>
      <CompanySearch />
    </div>
  );
}

function LoadFailed({symbol}: {symbol: string}) {
  useDocumentTitle('TickerLens');
  return (
    <div className="research__missing">
      <h1 className="research__missing-title">{symbol} could not be loaded</h1>
      <p>
        TickerLens could not reach its data service. Reload the page to try
        again.
      </p>
    </div>
  );
}
