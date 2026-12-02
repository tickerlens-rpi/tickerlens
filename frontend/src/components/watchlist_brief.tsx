import {useEffect, useId, useRef, useState} from 'react';
import {Link} from 'react-router';
import type {Company, Overview} from '../data/research';
import {useResearchClient} from '../data/research_context';
import {AiError, describeAiError} from '../lib/ai/chat';
import {PROVIDERS, modelDisplayName} from '../lib/ai/connection';
import {useAiConnection} from '../lib/ai/use_connection';
import {
  generateWatchlistBrief,
  readCachedWatchlistBrief,
  saveCachedWatchlistBrief,
  watchlistBriefSignature,
} from '../lib/ai/watchlist_brief';
import type {
  CachedWatchlistBrief,
  WatchlistBriefStock,
} from '../lib/ai/watchlist_brief';
import {formatUpdatedAt} from '../lib/format';
import type {WatchlistItem} from '../lib/watchlist';
import {AiAnswer} from './ai_answer';
import {SkeletonBlock} from './skeleton';

/** One watched company plus whatever live/sample snapshot has already loaded. */
export interface WatchlistBriefEntry {
  item: WatchlistItem;
  company?: Company;
  overview?: Overview;
}

interface WatchlistBriefProps {
  entries: readonly WatchlistBriefEntry[];
}

type BriefState =
  | {kind: 'idle'}
  | {kind: 'working'; text: string; previous?: CachedWatchlistBrief}
  | {kind: 'ready'; brief: CachedWatchlistBrief}
  | {kind: 'error'; message: string; previous?: CachedWatchlistBrief};

/**
 * On-demand plain-English daily catch-up across the user's watchlist.
 * Never runs automatically so it never spends the reader's AI credits unasked.
 */
export function WatchlistBrief({entries}: WatchlistBriefProps) {
  if (entries.length === 0) {
    return null;
  }
  const signature = watchlistBriefSignature(
    entries.map(entry => entry.item.ticker),
  );
  return <WatchlistBriefCard key={signature} entries={entries} />;
}

function WatchlistBriefCard({
  entries,
}: {
  entries: readonly WatchlistBriefEntry[];
}) {
  const client = useResearchClient();
  const connection = useAiConnection();
  const headingId = useId();
  const [state, setState] = useState<BriefState>(() => {
    const cached = readCachedWatchlistBrief(
      entries.map(entry => entry.item.ticker),
    );
    return cached ? {kind: 'ready', brief: cached} : {kind: 'idle'};
  });
  const abortRef = useRef<AbortController | undefined>(undefined);

  // Stop an in-flight briefing when the user leaves or the ticker set changes.
  useEffect(() => () => abortRef.current?.abort(), []);

  async function runBriefing() {
    if (!connection) {
      return;
    }
    const previous =
      state.kind === 'ready'
        ? state.brief
        : state.kind === 'error'
          ? state.previous
          : undefined;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({kind: 'working', text: '', previous});

    try {
      const stocks = await Promise.all(
        entries.map(async (entry): Promise<WatchlistBriefStock> => {
          const ticker = entry.item.ticker;
          const [company, overview, headlines] = await Promise.all([
            entry.company
              ? Promise.resolve(entry.company)
              : client.getCompany(ticker).catch(() => undefined),
            entry.overview
              ? Promise.resolve(entry.overview)
              : client.getOverview(ticker).catch(() => undefined),
            client.getNews(ticker).catch(() => []),
          ]);
          return {
            ticker,
            name: company?.name,
            overview,
            note: entry.item.note,
            headlines,
          };
        }),
      );

      if (controller.signal.aborted) {
        return;
      }

      const brief = await generateWatchlistBrief({
        connection,
        stocks,
        usesSampleData: client.usesSampleData,
        signal: controller.signal,
        onText: (_chunk, fullText) => {
          if (!controller.signal.aborted) {
            setState({kind: 'working', text: fullText, previous});
          }
        },
      });

      if (controller.signal.aborted) {
        return;
      }
      saveCachedWatchlistBrief(brief);
      setState({kind: 'ready', brief});
    } catch (error) {
      if (
        (error instanceof AiError && error.kind === 'aborted') ||
        controller.signal.aborted
      ) {
        setState(previous ? {kind: 'ready', brief: previous} : {kind: 'idle'});
        return;
      }
      setState({
        kind: 'error',
        message: describeAiError(error, connection.provider),
        previous,
      });
    }
  }

  function stop() {
    const previous = state.kind === 'working' ? state.previous : undefined;
    abortRef.current?.abort();
    setState(previous ? {kind: 'ready', brief: previous} : {kind: 'idle'});
  }

  const count = entries.length;
  const countLabel =
    count === 1 ? 'your 1 watched company' : `all ${count} watched companies`;

  return (
    <aside className="watch-brief" aria-labelledby={headingId}>
      <div className="watch-brief__head">
        <div>
          <p className="eyebrow">Daily catch-up</p>
          <h2 className="watch-brief__title" id={headingId}>
            Plain-English briefing
          </h2>
        </div>
        <span className="watch-brief__count">
          {count} {count === 1 ? 'stock' : 'stocks'}
        </span>
      </div>

      {state.kind === 'working' ? (
        <div className="watch-brief__working">
          <div className="watch-brief__status-row">
            <p className="watch-brief__status" role="status">
              {state.text
                ? 'Writing your catch-up…'
                : 'Reading latest prices and headlines…'}
            </p>
            <button type="button" className="button" onClick={stop}>
              Stop
            </button>
          </div>
          {state.text ? (
            <AiAnswer text={state.text} />
          ) : (
            <SkeletonBlock
              lines={4}
              label="Preparing your watchlist briefing…"
            />
          )}
        </div>
      ) : state.kind === 'ready' ? (
        <div className="watch-brief__body">
          <AiAnswer text={state.brief.text} />
          <p className="watch-brief__meta">
            Written by {modelDisplayName(state.brief.model)} ·{' '}
            <time dateTime={state.brief.generatedAt}>
              {formatUpdatedAt(state.brief.generatedAt)}
            </time>
            {connection && (
              <>
                {' · '}
                <button
                  type="button"
                  className="link-button"
                  onClick={() => void runBriefing()}
                >
                  Regenerate
                </button>
              </>
            )}
          </p>
          <p className="research-disclaimer research-disclaimer--ai">
            Written by AI from your watchlist prices, notes and recent
            headlines. It can be wrong — for research and education only, not
            investment advice.
          </p>
        </div>
      ) : !connection ? (
        <div className="watch-brief__connect">
          <p className="watch-brief__copy">
            Connect your own AI to get a calm, jargon-free daily catch-up on
            what moved across {countLabel} and why.
          </p>
          <Link className="button" to="/settings">
            Connect your AI
          </Link>
        </div>
      ) : (
        <div className="watch-brief__idle">
          {state.kind === 'error' && (
            <p className="watch-brief__error" role="alert">
              {state.message}
            </p>
          )}
          <p className="watch-brief__copy">
            {PROVIDERS[connection.provider].product} can look at today’s moves,
            your notes and the latest headlines for {countLabel} and explain
            what’s happening in everyday English.
          </p>
          <div className="watch-brief__actions">
            <button
              type="button"
              className="button button--primary"
              onClick={() => void runBriefing()}
            >
              {state.kind === 'error' ? 'Try again' : 'Write today’s briefing'}
            </button>
            {state.kind === 'error' && state.previous && (
              <button
                type="button"
                className="button button--quiet"
                onClick={() => {
                  if (state.previous) {
                    setState({kind: 'ready', brief: state.previous});
                  }
                }}
              >
                Show previous briefing
              </button>
            )}
          </div>
          <p className="watch-brief__fineprint">
            Runs only when you click — never spends your credits automatically.
          </p>
        </div>
      )}
    </aside>
  );
}
