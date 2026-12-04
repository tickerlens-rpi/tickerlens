/**
 * @fileoverview Warm-paper skeleton placeholders shown while company figures,
 * charts, insights or news are loading. Respects `prefers-reduced-motion`.
 */

interface SkeletonLinesProps {
  /** Number of placeholder bars to render. */
  lines?: number;
  /** Accessible announcement read out to assistive tech. */
  label: string;
}

/** Generic warm-paper loading placeholder with a screen-reader status label. */
export function SkeletonBlock({lines = 3, label}: SkeletonLinesProps) {
  return (
    <div className="skeleton-card" role="status" aria-live="polite">
      <span className="visually-hidden">{label}</span>
      <div className="skeleton-stack" aria-hidden="true">
        {Array.from({length: lines}, (_, index) => (
          <div
            key={index}
            className={`skeleton-line${
              index === 0
                ? ' skeleton-line--title'
                : index === lines - 1
                  ? ' skeleton-line--short'
                  : ''
            }`}
          />
        ))}
      </div>
    </div>
  );
}

/** Skeleton matching the top quote header band. */
export function QuoteSkeleton({label}: {label: string}) {
  return (
    <div className="skeleton-quote" role="status" aria-live="polite">
      <span className="visually-hidden">{label}</span>
      <div className="skeleton-quote__left" aria-hidden="true">
        <div className="skeleton-avatar" />
        <div className="skeleton-stack">
          <div className="skeleton-line skeleton-line--short" />
          <div className="skeleton-line skeleton-line--hero" />
        </div>
      </div>
      <div className="skeleton-quote__right" aria-hidden="true">
        <div className="skeleton-line skeleton-line--price" />
        <div className="skeleton-line skeleton-line--short" />
      </div>
    </div>
  );
}

/** Skeleton matching the 7-item key figures ledger grid. */
export function FiguresSkeleton() {
  return (
    <div className="skeleton-figures" role="status" aria-live="polite">
      <span className="visually-hidden">Loading key figures…</span>
      <div className="skeleton-figures__grid" aria-hidden="true">
        {Array.from({length: 7}, (_, index) => (
          <div key={index} className="skeleton-figures__cell">
            <div className="skeleton-line skeleton-line--short" />
            <div className="skeleton-line skeleton-line--value" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Skeleton matching the price chart box. */
export function ChartSkeleton() {
  return (
    <div className="skeleton-chart" role="status" aria-live="polite">
      <span className="visually-hidden">Loading price chart…</span>
      <div className="skeleton-chart__canvas" aria-hidden="true" />
    </div>
  );
}
