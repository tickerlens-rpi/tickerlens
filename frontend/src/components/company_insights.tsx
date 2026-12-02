import {useId} from 'react';
import {Link} from 'react-router';
import type {
  AnalystConsensus,
  Company,
  CompanyInsights,
  EarningsQuarter,
} from '../data/research';
import {formatChange, formatPrice} from '../lib/format';
import {shortName} from '../lib/text';
import {SkeletonBlock} from './skeleton';

interface CompanyInsightsPanelProps {
  company: Company;
  insights?: CompanyInsights;
  loading?: boolean;
  /** Optional callback to ask the AI copilot to explain these signals. */
  onAskAi?: (prompt: string) => void;
}

/**
 * Beginner-friendly breakdown of analyst views, recent quarterly profit
 * reports, and similar companies — written in plain everyday English without
 * Wall Street jargon.
 */
export function CompanyInsightsPanel({
  company,
  insights,
  loading = false,
  onAskAi,
}: CompanyInsightsPanelProps) {
  const titleId = useId();
  const name = shortName(company);

  if (loading) {
    return (
      <section className="insights" aria-labelledby={titleId}>
        <div className="insights__head">
          <h2 className="research__heading" id={titleId}>
            How others view {name}
          </h2>
        </div>
        <SkeletonBlock lines={4} label={`Loading insights for ${name}…`} />
      </section>
    );
  }

  if (!insights) {
    return null;
  }

  const hasRecommendations = insights.recommendations !== undefined;
  const hasEarnings = insights.earnings.length > 0;
  const hasPeers = insights.peers.length > 0;
  if (!hasRecommendations && !hasEarnings && !hasPeers) {
    return null;
  }

  return (
    <section className="insights" aria-labelledby={titleId}>
      <div className="insights__head">
        <h2 className="research__heading" id={titleId}>
          How others view {name}
        </h2>
        {onAskAi && (
          <button
            type="button"
            className="insights__ask"
            onClick={() =>
              onAskAi(
                `In plain English, what do ${name}’s recent profit reports and analyst views tell a beginner investor — and what should I keep in mind?`,
              )
            }
          >
            Ask AI what this means →
          </button>
        )}
      </div>

      <div className="insights__grid">
        {insights.recommendations && (
          <AnalystCard
            companyName={name}
            consensus={insights.recommendations}
          />
        )}
        {hasEarnings && (
          <ProfitReportsCard quarters={insights.earnings.slice(0, 4)} />
        )}
      </div>

      {hasPeers && (
        <div className="insights__peers">
          <div className="insights__head">
            <h3 className="insights__card-title">Similar companies</h3>
            <Link
              className="insights__ask"
              to={`/compare?tickers=${[
                company.ticker,
                ...insights.peers
                  .filter(peer => peer !== company.ticker)
                  .slice(0, 2),
              ]
                .map(encodeURIComponent)
                .join(',')}`}
            >
              Compare with similar companies →
            </Link>
          </div>
          <p className="insights__caption">
            Explore related businesses to see how {name} stacks up.
          </p>
          <ul className="chip-list" aria-label="Similar companies">
            {insights.peers.slice(0, 8).map(peer => (
              <li key={peer}>
                <Link
                  className="chip chip--mono"
                  to={`/company/${encodeURIComponent(peer)}`}
                >
                  {peer}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function AnalystCard({
  companyName,
  consensus,
}: {
  companyName: string;
  consensus: AnalystConsensus;
}) {
  const positive = consensus.strongBuy + consensus.buy;
  const neutral = consensus.hold;
  const cautious = consensus.sell + consensus.strongSell;
  const total = positive + neutral + cautious;
  if (total <= 0) {
    return null;
  }

  const posPct = Math.round((positive / total) * 100);
  const neuPct = Math.round((neutral / total) * 100);
  const cauPct = Math.max(0, 100 - posPct - neuPct);

  return (
    <article className="insights__card">
      <div className="insights__card-head">
        <h3 className="insights__card-title">What analysts think</h3>
        <span className="insights__count">{total} analysts</span>
      </div>
      <div
        className="consensus-bar"
        role="img"
        aria-label={`${positive} positive, ${neutral} neutral, and ${cautious} cautious analyst views out of ${total}`}
      >
        {positive > 0 && (
          <span
            className="consensus-bar__seg consensus-bar__seg--positive"
            style={{width: `${(positive / total) * 100}%`}}
          />
        )}
        {neutral > 0 && (
          <span
            className="consensus-bar__seg consensus-bar__seg--neutral"
            style={{width: `${(neutral / total) * 100}%`}}
          />
        )}
        {cautious > 0 && (
          <span
            className="consensus-bar__seg consensus-bar__seg--cautious"
            style={{width: `${(cautious / total) * 100}%`}}
          />
        )}
      </div>
      <dl className="consensus-legend">
        <div className="consensus-legend__item">
          <dt>
            <span
              className="consensus-dot consensus-dot--positive"
              aria-hidden="true"
            />
            Positive
          </dt>
          <dd>
            {positive} ({posPct}%)
          </dd>
        </div>
        <div className="consensus-legend__item">
          <dt>
            <span
              className="consensus-dot consensus-dot--neutral"
              aria-hidden="true"
            />
            Neutral
          </dt>
          <dd>
            {neutral} ({neuPct}%)
          </dd>
        </div>
        <div className="consensus-legend__item">
          <dt>
            <span
              className="consensus-dot consensus-dot--cautious"
              aria-hidden="true"
            />
            Cautious
          </dt>
          <dd>
            {cautious} ({cauPct}%)
          </dd>
        </div>
      </dl>
      <p className="insights__note">
        Analysts are professionals who follow {companyName} and share opinions —
        they get things wrong too, so treat this as one viewpoint, not a
        guarantee.
      </p>
    </article>
  );
}

function ProfitReportsCard({quarters}: {quarters: readonly EarningsQuarter[]}) {
  return (
    <article className="insights__card">
      <div className="insights__card-head">
        <h3 className="insights__card-title">Recent profit reports</h3>
        <span className="insights__count">Last {quarters.length} quarters</span>
      </div>
      <ul className="earnings-list" aria-label="Recent profit reports">
        {quarters.map(quarter => {
          const label =
            quarter.quarter !== undefined && quarter.year !== undefined
              ? `Q${quarter.quarter} ${quarter.year}`
              : quarter.period;
          const verdict = verdictFor(quarter);
          return (
            <li key={quarter.period} className="earnings-row">
              <div className="earnings-row__top">
                <span className="earnings-row__period">{label}</span>
                {verdict && (
                  <span
                    className={`earnings-badge earnings-badge--${verdict.tone}`}
                  >
                    {verdict.label}
                  </span>
                )}
              </div>
              <p className="earnings-row__detail">
                {quarter.actual !== undefined
                  ? `Reported ${formatPrice(quarter.actual)}/share`
                  : 'Profit not reported'}
                {quarter.estimate !== undefined &&
                  ` vs. ${formatPrice(quarter.estimate)} expected`}
                {quarter.surprisePct !== undefined &&
                  ` (${formatChange(quarter.surprisePct)})`}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="insights__note">
        Companies share profit results every three months. Beating or missing
        expectations often explains sudden stock moves.
      </p>
    </article>
  );
}

function verdictFor(
  quarter: EarningsQuarter,
): {label: string; tone: 'up' | 'down' | 'flat'} | undefined {
  if (quarter.actual === undefined || quarter.estimate === undefined) {
    return undefined;
  }
  const diff = quarter.actual - quarter.estimate;
  if (Math.abs(diff) < 0.005) {
    return {label: 'Met expectations', tone: 'flat'};
  }
  return diff > 0
    ? {label: 'Beat expectations', tone: 'up'}
    : {label: 'Missed expectations', tone: 'down'};
}
