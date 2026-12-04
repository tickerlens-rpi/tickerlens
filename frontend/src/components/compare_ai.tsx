import {useEffect, useId, useRef, useState} from 'react';
import {Link} from 'react-router';
import {AiError, describeAiError} from '../lib/ai/chat';
import type {ChatEnding} from '../lib/ai/chat';
import {COMPARE_ANGLES, streamCompareSummary} from '../lib/ai/compare_summary';
import type {CompareAngleId, ComparedStock} from '../lib/ai/compare_summary';
import {PROVIDERS, modelDisplayName} from '../lib/ai/connection';
import {useAiConnection} from '../lib/ai/use_connection';
import {shortName} from '../lib/text';
import {AiAnswer} from './ai_answer';
import {ResearchDisclaimer} from './research_disclaimer';

interface CompareAiProps {
  /** Loaded companies included in the comparison. */
  stocks: readonly ComparedStock[];
  /** True while figures come from illustrative sample data. */
  usesSampleData?: boolean;
}

type CompareAiStatus =
  | {kind: 'idle'}
  | {kind: 'streaming'}
  | {kind: 'ended'; ending: ChatEnding}
  | {kind: 'stopped'}
  | {kind: 'error'; message: string; quota: boolean};

const ENDING_NOTES: Record<ChatEnding, string> = {
  complete: '',
  truncated: 'This comparison hit its length limit and was cut short.',
  refused: 'The AI declined to answer this one. Try another angle.',
};

/**
 * On-demand plain-English AI comparison card. Never runs automatically so it
 * never spends the user's credits unasked; feeds all selected companies'
 * figures, period returns, analyst views, and recent profit reports behind the
 * scenes.
 */
export function CompareAi({stocks, usesSampleData = false}: CompareAiProps) {
  const connection = useAiConnection();
  const titleId = useId();
  const [selectedAngle, setSelectedAngle] =
    useState<CompareAngleId>('overview');
  const [answer, setAnswer] = useState('');
  const [status, setStatus] = useState<CompareAiStatus>({kind: 'idle'});
  const abortRef = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => abortRef.current?.abort(), []);

  const names = stocks.map(item => shortName(item.company)).join(' vs. ');

  if (!connection) {
    return (
      <section className="compare-ai" aria-labelledby={titleId}>
        <div className="compare-ai__connect">
          <h2 className="research__heading" id={titleId}>
            Want a plain-English AI comparison?
          </h2>
          <p className="compare-ai__lede">
            Connect your own Claude, ChatGPT or Gemini account once and
            TickerLens will share {names}’s numbers, price moves, analyst views,
            and profit reports behind the scenes — then explain the real
            trade-offs without finance jargon.
          </p>
          <Link className="button button--primary" to="/settings">
            Connect your AI
          </Link>
        </div>
      </section>
    );
  }

  const provider = PROVIDERS[connection.provider];
  const modelName = modelDisplayName(connection.model);
  const streaming = status.kind === 'streaming';

  async function runComparison(angleId: CompareAngleId) {
    if (!connection) {
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSelectedAngle(angleId);
    setAnswer('');
    setStatus({kind: 'streaming'});

    let reply = '';
    try {
      const ending = await streamCompareSummary({
        connection,
        context: {stocks, usesSampleData},
        angleId,
        signal: controller.signal,
        onText: chunk => {
          reply += chunk;
          setAnswer(reply);
        },
      });
      if (!controller.signal.aborted) {
        setStatus({kind: 'ended', ending});
      }
    } catch (error) {
      if (error instanceof AiError && error.kind === 'aborted') {
        setStatus({kind: 'stopped'});
      } else if (!controller.signal.aborted) {
        setStatus({
          kind: 'error',
          message: describeAiError(error, connection.provider),
          quota:
            error instanceof AiError &&
            error.kind === 'quota' &&
            connection.provider !== 'codex',
        });
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = undefined;
      }
    }
  }

  function stop() {
    abortRef.current?.abort();
    setStatus({kind: 'stopped'});
  }

  return (
    <section className="compare-ai" aria-labelledby={titleId}>
      <div className="compare-ai__head">
        <div>
          <h2 className="research__heading" id={titleId}>
            Plain-English AI comparison
          </h2>
          <p className="compare-ai__lede">
            Ask {provider.product} to walk through how {names} compare in
            everyday words. Runs only when you click.
          </p>
        </div>
        <p className="chat__model">
          Using {modelName} · <Link to="/settings">Change</Link>
        </p>
      </div>

      <p className="chat__disclaimer chat__disclaimer--live">
        <span className="chat__context-badge">
          {usesSampleData
            ? 'Using sample figures & insights'
            : 'Using live figures & insights'}
        </span>{' '}
        {provider.product} receives each company’s numbers, chart returns,
        analyst views, and recent profit reports behind the scenes.
      </p>

      <div className="compare-ai__controls">
        <div
          className="compare-ai__angles"
          role="group"
          aria-label="Comparison angles"
        >
          {COMPARE_ANGLES.map(angle => (
            <button
              key={angle.id}
              type="button"
              className="chip compare-ai__angle"
              aria-pressed={
                selectedAngle === angle.id && status.kind !== 'idle'
              }
              disabled={streaming}
              onClick={() => void runComparison(angle.id)}
            >
              {angle.label}
            </button>
          ))}
        </div>

        <div className="compare-ai__cta-row">
          {streaming ? (
            <button type="button" className="button" onClick={stop}>
              Stop
            </button>
          ) : (
            <button
              type="button"
              className="button button--primary"
              onClick={() => void runComparison(selectedAngle)}
            >
              {status.kind === 'error' || status.kind === 'stopped'
                ? 'Try again'
                : status.kind === 'ended'
                  ? 'Compare again'
                  : 'Compare with AI'}
            </button>
          )}
        </div>
      </div>

      <p className="visually-hidden" role="status" aria-live="polite">
        {announcement(status, provider.product)}
      </p>

      {(streaming || answer !== '') && (
        <div className="compare-ai__response" aria-busy={streaming}>
          {answer === '' ? (
            <p className="chat__thinking">Comparing {names}…</p>
          ) : (
            <AiAnswer text={answer} />
          )}
          <ResearchDisclaimer context="ai" />
        </div>
      )}

      {status.kind === 'error' && (
        <div className="chat__error" role="alert">
          <p>{status.message}</p>
          {status.quota && (
            <a href={provider.billingUrl} target="_blank" rel="noreferrer">
              Open {provider.label} billing
            </a>
          )}
        </div>
      )}

      {status.kind === 'ended' && ENDING_NOTES[status.ending] !== '' && (
        <p className="chat__note">{ENDING_NOTES[status.ending]}</p>
      )}

      {status.kind === 'stopped' && (
        <p className="chat__note">You stopped this comparison.</p>
      )}
    </section>
  );
}

function announcement(status: CompareAiStatus, product: string): string {
  switch (status.kind) {
    case 'idle':
      return '';
    case 'streaming':
      return `${product} is comparing these companies…`;
    case 'ended':
      return status.ending === 'complete'
        ? 'Comparison finished.'
        : ENDING_NOTES[status.ending];
    case 'stopped':
      return 'Comparison stopped.';
    case 'error':
      return '';
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}
