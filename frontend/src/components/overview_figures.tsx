import {useId, useState} from 'react';
import type {KeyboardEvent} from 'react';
import {EXTENDED_FIGURES, KEY_FIGURES} from '../content/key_figures';
import type {AnyFigureId, FigureDefinition} from '../content/key_figures';
import type {Company, Overview} from '../data/research';
import {shortName} from '../lib/text';

interface OverviewFiguresProps {
  company: Company;
  overview: Overview;
  /** Optional callback that sends a plain-language metric question to the AI copilot. */
  onAskAi?: (prompt: string) => void;
}

/**
 * The seven key figures (requirement F2) plus an optional collapsed drawer of
 * everyday financial details. Every label opens a plain-language explanation
 * of that number for this company (F3). One explanation shows at a time:
 * opening another closes the first, as use case UC2 describes.
 */
export function OverviewFigures({
  company,
  overview,
  onAskAi,
}: OverviewFiguresProps) {
  const [openId, setOpenId] = useState<AnyFigureId>();
  const [showMore, setShowMore] = useState(false);
  const titleId = useId();
  const explainerId = useId();
  const moreId = useId();

  const availableExtended = EXTENDED_FIGURES.filter(figure =>
    figure.isAvailable(overview),
  );
  const allFigures: ReadonlyArray<FigureDefinition<AnyFigureId>> = [
    ...KEY_FIGURES,
    ...availableExtended,
  ];
  const open = allFigures.find(figure => figure.id === openId);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpenId(undefined);
    }
  }

  function toggleFigure(id: AnyFigureId) {
    setOpenId(current => (current === id ? undefined : id));
  }

  function askAboutOpen(figure: FigureDefinition<AnyFigureId>) {
    if (!onAskAi) {
      return;
    }
    const val = figure.value(overview);
    onAskAi(
      `Can you explain ${shortName(company)}’s ${figure.label.toLowerCase()} (${val}) in plain everyday English, and why it matters for someone new to stocks?`,
    );
  }

  return (
    <section
      className="figures"
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
    >
      <div className="figures__head">
        <h2 className="research__heading" id={titleId}>
          Key figures
        </h2>
        <span className="figures__hint">
          Tap any label to see what it means
        </span>
      </div>
      <dl className="figures__list">
        {KEY_FIGURES.map(figure => (
          <div
            key={figure.id}
            className="figures__item"
            data-open={figure.id === openId || undefined}
          >
            <dt>
              <button
                type="button"
                className="figures__label"
                aria-expanded={figure.id === openId}
                aria-controls={explainerId}
                onClick={() => toggleFigure(figure.id)}
              >
                {figure.label}
              </button>
            </dt>
            <dd className="figures__value">{figure.value(overview)}</dd>
          </div>
        ))}
      </dl>

      {availableExtended.length > 0 && (
        <div className="figures__more">
          <button
            type="button"
            className="figures__more-toggle"
            aria-expanded={showMore}
            aria-controls={moreId}
            onClick={() =>
              setShowMore(current => {
                const next = !current;
                if (
                  !next &&
                  availableExtended.some(figure => figure.id === openId)
                ) {
                  setOpenId(undefined);
                }
                return next;
              })
            }
          >
            <span aria-hidden="true">{showMore ? '−' : '+'}</span>{' '}
            {showMore
              ? 'Hide extra financial details'
              : 'More financial details'}
          </button>
          {showMore && (
            <dl
              id={moreId}
              className="figures__list figures__list--extra"
              aria-label="More financial details"
            >
              {availableExtended.map(figure => (
                <div
                  key={figure.id}
                  className="figures__item"
                  data-open={figure.id === openId || undefined}
                >
                  <dt>
                    <button
                      type="button"
                      className="figures__label"
                      aria-expanded={figure.id === openId}
                      aria-controls={explainerId}
                      onClick={() => toggleFigure(figure.id)}
                    >
                      {figure.label}
                    </button>
                  </dt>
                  <dd className="figures__value">{figure.value(overview)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}

      <div id={explainerId} className="figures__explainer" hidden={!open}>
        {open && (
          <>
            <div className="figures__explainer-body">
              <p>
                <strong className="figures__explainer-title">
                  {open.label}
                </strong>{' '}
                {open.explain(overview, company)}
              </p>
              {onAskAi && (
                <button
                  type="button"
                  className="figures__ask"
                  onClick={() => askAboutOpen(open)}
                >
                  Ask AI to explain this →
                </button>
              )}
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
