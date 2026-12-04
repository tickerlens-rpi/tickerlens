import {useCallback, useMemo, useState} from 'react';
import {Link, Navigate, useNavigate, useParams} from 'react-router';
import {AiConnectionForm} from '../components/ai_connection_form';
import {CompanySearch} from '../components/company_search';
import {PageHeading} from '../components/page_heading';
import {ResearchChat} from '../components/research_chat';
import {WatchButton} from '../components/watch_button';
import {useResearchClient} from '../data/research_context';
import {useAiConnection} from '../lib/ai/use_connection';
import {useDocumentTitle} from '../lib/hooks';
import {hasResearchContext} from '../lib/research_prompt';
import type {ResearchContext} from '../lib/research_prompt';
import {parseTickerInput} from '../lib/ticker';
import {useAsync} from '../lib/use_async';

/**
 * Full-page AI research chat at `/research/:ticker`. Visiting `/research`
 * without a ticker redirects to the home page, which serves as the Research
 * starting hub.
 */
export function ResearchPage() {
  const {ticker: raw} = useParams();
  if (raw === undefined) {
    return <Navigate replace to="/" />;
  }
  const {ticker, error} = parseTickerInput(raw);
  if (error) {
    return <Navigate replace to="/" />;
  }
  if (ticker !== raw) {
    // /research/aapl and /research/$AAPL both lead to /research/AAPL.
    return <Navigate replace to={`/research/${encodeURIComponent(ticker)}`} />;
  }
  return <TickerResearch ticker={ticker} />;
}

/** One ticker: context-aware full-page chat, or connecting an AI first. */
function TickerResearch({ticker}: {ticker: string}) {
  useDocumentTitle(`${ticker} · Ask AI · TickerLens`);
  const client = useResearchClient();
  const connection = useAiConnection();
  const navigate = useNavigate();
  // If the user connects on this page, put them straight into the chat box.
  const [connectedOnArrival] = useState(connection !== undefined);
  const companyHref = `/company/${encodeURIComponent(ticker)}`;

  const loadContext = useCallback(async (): Promise<ResearchContext> => {
    const [company, overview, insights, news] = await Promise.all([
      client.getCompany(ticker).catch(() => undefined),
      client.getOverview(ticker).catch(() => undefined),
      client.getInsights
        ? client.getInsights(ticker).catch(() => undefined)
        : Promise.resolve(undefined),
      client.getNews(ticker).catch(() => []),
    ]);
    return {
      company,
      overview,
      insights,
      news,
      usesSampleData: client.usesSampleData,
    };
  }, [client, ticker]);
  const loaded = useAsync(loadContext);
  const context = useMemo(
    () => (loaded.status === 'ready' ? loaded.value : undefined),
    [loaded],
  );
  const contextAvailable = hasResearchContext(context);

  return (
    <div className="app-page container">
      <div className="research__head">
        <PageHeading
          eyebrow="Ask AI"
          title={<span className="ticker-title">${ticker}</span>}
        >
          <WatchButton ticker={ticker} />
        </PageHeading>
        <CompanySearch
          key={ticker}
          variant="compact"
          label="Ask about another company"
          onChoose={company => {
            if (company.ticker !== ticker) {
              void navigate(`/research/${encodeURIComponent(company.ticker)}`);
            }
          }}
        />
      </div>

      <div className="research__body">
        <aside className="notice" aria-labelledby="notice-title">
          <p className="notice__tag" id="notice-title">
            {contextAvailable
              ? context?.usesSampleData
                ? 'Using sample figures & news'
                : 'Using live figures & news'
              : 'Answers come from the AI’s training'}
          </p>
          {contextAvailable ? (
            <p>
              TickerLens shares {ticker}’s current figures, recent profit
              reports and latest headlines with your AI behind the scenes so it
              can explain them in plain English. View the full chart and sources
              on the <Link to={companyHref}>{ticker} company page</Link>.
            </p>
          ) : (
            <p>
              This chat answers from what the AI learned during training, which
              can be a year or more out of date. For today’s price, key figures
              and news, open the{' '}
              <Link to={companyHref}>{ticker} company page</Link>.
            </p>
          )}
          <p>
            For learning and research only — always verify figures on your
            brokerage before making any financial decision.
          </p>
        </aside>
        {connection ? (
          <ResearchChat
            key={`${ticker}:${connection.provider}:${connection.model}`}
            ticker={ticker}
            connection={connection}
            context={context}
            autoFocus={!connectedOnArrival}
          />
        ) : (
          <section className="connect-card" aria-labelledby="connect-title">
            <h2 className="connect-card__title" id="connect-title">
              Connect an AI to ask about {ticker}
            </h2>
            <p className="connect-card__lede">
              TickerLens uses your own Claude, ChatGPT or Gemini account. Your
              sign-in stays on this computer. You only need to do this once.
            </p>
            <AiConnectionForm />
          </section>
        )}
      </div>
    </div>
  );
}
