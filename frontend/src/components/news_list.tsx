import {useCallback, useId, useState} from 'react';
import type {Company} from '../data/research';
import {useResearchClient} from '../data/research_context';
import {formatLongDate} from '../lib/format';
import {shortName} from '../lib/text';
import {useAsync} from '../lib/use_async';
import {SkeletonBlock} from './skeleton';

/** Articles shown at once before expanding (acceptance test for requirement F5). */
export const NEWS_LIMIT = 5;

interface NewsListProps {
  company: Company;
  /** Optional callback to ask the AI copilot about a specific headline. */
  onAskAi?: (prompt: string) => void;
}

/**
 * The latest articles about the company from more than one publisher, each
 * with its headline, optional summary snippet, publisher, date, original link
 * (F5) and an optional "Ask AI" shortcut.
 */
export function NewsList({company, onAskAi}: NewsListProps) {
  const client = useResearchClient();
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const loadNews = useCallback(
    () => client.getNews(company.ticker),
    [client, company.ticker],
  );
  const news = useAsync(loadNews);

  let body;
  if (news.status === 'loading') {
    body = <SkeletonBlock lines={5} label="Loading the latest news…" />;
  } else if (news.status === 'error') {
    body = (
      <p className="research__empty">
        The news could not be loaded. Reload the page to try again.
      </p>
    );
  } else if (news.value.length === 0) {
    body = (
      <p className="research__empty">
        No recent news about {shortName(company)} yet.
      </p>
    );
  } else {
    const visible = expanded ? news.value : news.value.slice(0, NEWS_LIMIT);
    const hiddenCount = news.value.length - NEWS_LIMIT;
    body = (
      <>
        <ul className="news__list">
          {visible.map(article => (
            <li key={article.id} className="news__item">
              <a
                className="news__headline"
                href={article.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {article.headline}
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>
              {article.summary && (
                <p className="news__snippet">{article.summary}</p>
              )}
              <div className="news__footer">
                <p className="news__meta">
                  {article.publisher}
                  {article.publishedAt && (
                    <>
                      {' · '}
                      <time dateTime={article.publishedAt}>
                        {formatLongDate(article.publishedAt)}
                      </time>
                    </>
                  )}
                </p>
                {onAskAi && (
                  <button
                    type="button"
                    className="news__ask"
                    onClick={() =>
                      onAskAi(
                        `In plain English, what does this news story mean for ${shortName(company)} (${company.ticker}): "${article.headline}" (${article.publisher})?`,
                      )
                    }
                  >
                    Ask AI
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {hiddenCount > 0 && (
          <button
            type="button"
            className="news__more"
            onClick={() => setExpanded(current => !current)}
          >
            {expanded
              ? 'Show fewer articles'
              : `Show ${hiddenCount} more ${hiddenCount === 1 ? 'article' : 'articles'}`}
          </button>
        )}
      </>
    );
  }

  return (
    <section className="news" aria-labelledby={titleId}>
      <h2 className="research__heading" id={titleId}>
        Latest news
      </h2>
      {body}
    </section>
  );
}
