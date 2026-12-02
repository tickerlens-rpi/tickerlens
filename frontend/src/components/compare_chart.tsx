import {useCallback, useEffect, useId, useMemo, useState} from 'react';
import type {KeyboardEvent, PointerEvent} from 'react';
import {CHART_RANGES} from '../data/research';
import type {ChartRange, Company, PricePoint} from '../data/research';
import {useResearchClient} from '../data/research_context';
import {spreadIndexes, valueAxis} from '../lib/chart_scale';
import {addDays, formatDay, parseDay} from '../lib/dates';
import {
  daysBetween,
  formatAxisDate,
  formatChange,
  formatLongDate,
  formatPrice,
  formatWeekdayDate,
} from '../lib/format';
import {useElementWidth} from '../lib/hooks';
import {rangeStart} from '../lib/price_history';
import {shortName} from '../lib/text';
import {useAsync} from '../lib/use_async';
import {ChartSkeleton} from './skeleton';

interface CompareChartProps {
  /** Two or three companies to compare. Order controls line style & swatch. */
  companies: readonly Company[];
  /** Notifies parent of active window returns so AI comparison can cite them. */
  onPeriodReturnsChange?: (info: {
    range: ChartRange;
    returns: Readonly<Record<string, number>>;
  }) => void;
}

interface LoadedHistories {
  range: ChartRange;
  series: ReadonlyArray<{
    company: Company;
    seriesIndex: number;
    points: PricePoint[];
  }>;
  missingTickers: string[];
}

interface AlignedSeries {
  company: Company;
  seriesIndex: number;
  closes: number[];
  /** Fractional return from the aligned start date (e.g. 0.12 is +12%). */
  returns: number[];
  /** Return in percent points for plotting (e.g. 12 is +12%). */
  percents: number[];
  totalReturn: number;
}

interface AlignedChartData {
  dates: string[];
  series: AlignedSeries[];
}

const RANGE_PHRASES: Record<ChartRange, string> = {
  '1W': 'past week',
  '1M': 'past month',
  '1Y': 'past year',
  '5Y': 'past five years',
};

const COMPARE_INVESTMENT = 1000;

/**
 * Multi-stock normalized return overlay chart. Aligns every selected company
 * to 0% at the start of the chosen window (defaulting to 1Y), distinguishes
 * each line by both colour and dash pattern, and pairs interactive mouse,
 * touch, and keyboard scrubbing with a "$1,000 invested" comparison strip.
 */
export function CompareChart({
  companies,
  onPeriodReturnsChange,
}: CompareChartProps) {
  const client = useResearchClient();
  const [range, setRange] = useState<ChartRange>('1Y');
  const titleId = useId();
  const companiesKey = companies.map(item => item.ticker).join(',');

  const loadHistories = useCallback(async (): Promise<LoadedHistories> => {
    const results = await Promise.allSettled(
      companies.map(company => client.getPriceHistory(company.ticker, range)),
    );
    const series: Array<{
      company: Company;
      seriesIndex: number;
      points: PricePoint[];
    }> = [];
    const missingTickers: string[] = [];

    companies.forEach((company, index) => {
      const outcome = results[index];
      if (outcome.status === 'fulfilled' && outcome.value.length >= 2) {
        series.push({
          company,
          seriesIndex: index,
          points: outcome.value,
        });
      } else {
        missingTickers.push(company.ticker);
      }
    });

    if (
      series.length === 0 &&
      results.every(item => item.status === 'rejected')
    ) {
      throw new Error('Could not load price histories.');
    }

    return {range, series, missingTickers};
  }, [client, companies, range]);

  const loaded = useAsync(loadHistories);

  const shown: LoadedHistories =
    loaded.status === 'ready'
      ? loaded.value
      : loaded.status === 'loading' && loaded.previous
        ? loaded.previous
        : {range, series: [], missingTickers: []};

  const aligned = useMemo(() => alignSeries(shown.series), [shown.series]);

  useEffect(() => {
    if (!onPeriodReturnsChange || !aligned || aligned.series.length === 0) {
      return;
    }
    const returns: Record<string, number> = {};
    for (const item of aligned.series) {
      returns[item.company.ticker] = item.totalReturn;
    }
    onPeriodReturnsChange({range: shown.range, returns});
  }, [aligned, onPeriodReturnsChange, shown.range]);

  const firstDate = aligned?.dates[0];
  const lastDate = aligned?.dates[aligned.dates.length - 1];
  const periodPhrase =
    firstDate && lastDate && startsLate(firstDate, lastDate, shown.range)
      ? `Since ${formatLongDate(firstDate)}`
      : `Over the ${RANGE_PHRASES[shown.range]}`;

  const takeaway = aligned
    ? buildTakeaway(aligned.series, periodPhrase)
    : undefined;

  const description =
    aligned && firstDate && lastDate
      ? `Normalized percentage return comparison from ${formatLongDate(firstDate)} to ${formatLongDate(lastDate)}: ${aligned.series
          .map(item => `${item.company.name} ${formatChange(item.totalReturn)}`)
          .join(', ')}.`
      : '';

  return (
    <section
      className="compare-chart"
      aria-labelledby={titleId}
      data-tickers={companiesKey}
    >
      <div className="compare-chart__head">
        <div className="compare-chart__title-group">
          <h2 className="research__heading" id={titleId}>
            How their prices moved
          </h2>
          <p className="compare-chart__sub">
            Every company starts at 0% so you can compare growth fairly, even
            when share prices are very different.
          </p>
        </div>
        <div className="range" role="group" aria-label="Comparison chart range">
          {CHART_RANGES.map(option => (
            <button
              key={option}
              type="button"
              className="range__option"
              aria-pressed={range === option}
              onClick={() => setRange(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {takeaway && <p className="compare-chart__takeaway">{takeaway}</p>}

      {aligned && (
        <ul className="compare-chart__legend" aria-label="Chart legend">
          {aligned.series.map(item => (
            <li
              key={item.company.ticker}
              className="compare-chart__legend-item"
            >
              <span
                className={`compare-line-swatch compare-line-swatch--${item.seriesIndex}`}
                aria-hidden="true"
              />
              <span className="compare-chart__legend-ticker">
                {item.company.ticker}
              </span>
              <span className="compare-chart__legend-name">
                {shortName(item.company)}
              </span>
              <span
                className={`compare-chart__legend-return compare-chart__legend-return--${returnTone(item.totalReturn)}`}
              >
                {formatChange(item.totalReturn)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {shown.missingTickers.length > 0 && loaded.status === 'ready' && (
        <p className="compare-chart__notice">
          Price history for {shown.missingTickers.join(', ')} is not available
          for this range.
        </p>
      )}

      <div
        className="chart__frame"
        data-loading={loaded.status === 'loading' || undefined}
      >
        {loaded.status === 'loading' && !aligned && <ChartSkeleton />}
        {loaded.status === 'error' && (
          <p className="research__empty">
            The comparison chart could not be loaded right now. Reload the page
            to try again.
          </p>
        )}
        {loaded.status === 'ready' && !aligned && (
          <p className="research__empty">
            There is not enough overlapping price history to draw this range
            yet.
          </p>
        )}
        {aligned && <ComparePlot aligned={aligned} description={description} />}
      </div>

      {aligned && (
        <div className="compare-split" aria-label="$1,000 split comparison">
          <p className="compare-split__heading">
            If you had put <strong>$1,000</strong> into each at the start of
            this {shown.range} window:
          </p>
          <ul className="compare-split__grid">
            {aligned.series.map(item => {
              const finalValue = COMPARE_INVESTMENT * (1 + item.totalReturn);
              const delta = finalValue - COMPARE_INVESTMENT;
              const tone = returnTone(delta);
              return (
                <li key={item.company.ticker} className="compare-split__card">
                  <div className="compare-split__company">
                    <span
                      className={`compare-line-swatch compare-line-swatch--${item.seriesIndex}`}
                      aria-hidden="true"
                    />
                    <span className="compare-split__name">
                      {shortName(item.company)}
                    </span>
                    <span className="compare-split__ticker">
                      {item.company.ticker}
                    </span>
                  </div>
                  <div className="compare-split__values">
                    <strong className="compare-split__final">
                      {formatPrice(finalValue)}
                    </strong>
                    <span
                      className={`compare-split__delta compare-split__delta--${tone}`}
                    >
                      {delta > 0 ? '+' : ''}
                      {formatPrice(delta)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * Aligns all series onto the primary series' trading days starting from the
 * earliest date covered by every loaded stock, and normalizes each series to
 * 0% on that first day.
 */
function alignSeries(
  seriesList: ReadonlyArray<{
    company: Company;
    seriesIndex: number;
    points: PricePoint[];
  }>,
): AlignedChartData | undefined {
  const valid = seriesList.filter(item => item.points.length >= 2);
  if (valid.length === 0) {
    return undefined;
  }

  let commonStart = valid[0].points[0].date;
  for (const item of valid) {
    if (item.points[0].date > commonStart) {
      commonStart = item.points[0].date;
    }
  }

  const primaryDates = valid[0].points
    .map(point => point.date)
    .filter(date => date >= commonStart);

  if (primaryDates.length < 2) {
    return undefined;
  }

  const aligned: AlignedSeries[] = [];
  for (const item of valid) {
    let cursor = 0;
    const closes: number[] = [];
    for (const date of primaryDates) {
      while (
        cursor + 1 < item.points.length &&
        item.points[cursor + 1].date <= date
      ) {
        cursor += 1;
      }
      closes.push(item.points[cursor].close);
    }
    const base = closes[0];
    if (!base || base <= 0) {
      continue;
    }
    const returns = closes.map(close => (close - base) / base);
    const percents = returns.map(value => value * 100);
    aligned.push({
      company: item.company,
      seriesIndex: item.seriesIndex,
      closes,
      returns,
      percents,
      totalReturn: returns[returns.length - 1],
    });
  }

  if (aligned.length === 0) {
    return undefined;
  }
  return {dates: primaryDates, series: aligned};
}

function buildTakeaway(
  series: readonly AlignedSeries[],
  periodPhrase: string,
): string {
  const ranked = [...series].sort((a, b) => b.totalReturn - a.totalReturn);
  if (ranked.length === 1) {
    const only = ranked[0];
    return `${periodPhrase}, ${shortName(only.company)} is ${directionPhrase(only.totalReturn)}.`;
  }
  if (ranked.length === 2) {
    const [first, second] = ranked;
    if (Math.abs(first.totalReturn - second.totalReturn) < 0.005) {
      return `${periodPhrase}, ${shortName(first.company)} and ${shortName(second.company)} are nearly tied (${formatChange(first.totalReturn)} vs. ${formatChange(second.totalReturn)}).`;
    }
    return `${periodPhrase}, ${shortName(first.company)} is ${directionPhrase(first.totalReturn)}, ahead of ${shortName(second.company)} (${formatChange(second.totalReturn)}).`;
  }
  const [first, second, third] = ranked;
  return `${periodPhrase}, ${shortName(first.company)} leads (${formatChange(first.totalReturn)}), ahead of ${shortName(second.company)} (${formatChange(second.totalReturn)}) and ${shortName(third.company)} (${formatChange(third.totalReturn)}).`;
}

function directionPhrase(fraction: number): string {
  const formatted = formatChange(fraction);
  if (formatted === '0.0%') {
    return 'roughly flat (0.0%)';
  }
  return fraction > 0 ? `up ${formatted}` : `down ${formatted}`;
}

function returnTone(value: number): 'up' | 'down' | 'flat' {
  if (Math.abs(value) < 0.0005) {
    return 'flat';
  }
  return value > 0 ? 'up' : 'down';
}

function startsLate(firstDay: string, lastDay: string, range: ChartRange) {
  const expected = parseDay(rangeStart(lastDay, range));
  return firstDay > formatDay(addDays(expected, 7));
}

const PLOT_HEIGHT = 240;
const MARGIN = {top: 16, right: 86, bottom: 30, left: 56};
const FALLBACK_WIDTH = 680;
const MIN_PLOT_WIDTH = 140;
const MIN_LABEL_GAP = 16;

interface ComparePlotProps {
  aligned: AlignedChartData;
  description: string;
}

function ComparePlot({aligned, description}: ComparePlotProps) {
  const [measureRef, width] = useElementWidth<HTMLDivElement>(FALLBACK_WIDTH);
  const [active, setActive] = useState<number>();

  const {dates, series} = aligned;
  const lastIndex = dates.length - 1;
  const plotWidth = Math.max(
    width - MARGIN.left - MARGIN.right,
    MIN_PLOT_WIDTH,
  );
  const height = MARGIN.top + PLOT_HEIGHT + MARGIN.bottom;
  const bottom = MARGIN.top + PLOT_HEIGHT;

  const allPercents = [0, ...series.flatMap(item => item.percents)];
  const axis = valueAxis(Math.min(...allPercents), Math.max(...allPercents));
  const x = (index: number) => MARGIN.left + (index / lastIndex) * plotWidth;
  const y = (value: number) =>
    MARGIN.top + (1 - (value - axis.min) / (axis.max - axis.min)) * PLOT_HEIGHT;

  const dateTicks = spreadIndexes(dates.length, width < 520 ? 3 : 5);
  const spanDays = daysBetween(dates[0], dates[lastIndex]);

  const activeIndex =
    active === undefined ? undefined : Math.min(active, lastIndex);
  const shown = activeIndex ?? lastIndex;
  const shownDate = dates[shown];

  const endLabelYs = spreadLabelPositions(
    series.map(item => y(item.percents[lastIndex])),
    MARGIN.top + 8,
    bottom - 8,
    MIN_LABEL_GAP,
  );

  function move(index: number) {
    setActive(Math.max(0, Math.min(lastIndex, index)));
  }

  function handlePointer(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0) {
      move(Math.round(((event.clientX - box.left) / box.width) * lastIndex));
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const page = Math.max(1, Math.round(dates.length / 10));
    const steps: Record<string, number> = {
      ArrowLeft: shown - 1,
      ArrowDown: shown - 1,
      ArrowRight: shown + 1,
      ArrowUp: shown + 1,
      PageDown: shown - page,
      PageUp: shown + page,
      Home: 0,
      End: lastIndex,
    };
    const next = steps[event.key];
    if (next !== undefined) {
      event.preventDefault();
      move(next);
    }
  }

  const tooltipAlign =
    x(shown) < MARGIN.left + 90
      ? 'start'
      : x(shown) > width - MARGIN.right - 90
        ? 'end'
        : 'middle';

  const valueText = shownDate
    ? `${formatWeekdayDate(shownDate)}: ${series
        .map(
          item =>
            `${item.company.ticker} ${formatChange(item.returns[shown])} (${formatPrice(item.closes[shown])})`,
        )
        .join(', ')}`
    : undefined;

  return (
    <div ref={measureRef} className="chart__plot compare-chart__plot">
      <svg
        className="chart__svg"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={description}
      >
        {axis.ticks.map(tick => (
          <g key={tick}>
            <line
              className="chart__grid"
              x1={MARGIN.left}
              x2={MARGIN.left + plotWidth}
              y1={round(y(tick))}
              y2={round(y(tick))}
            />
            <text
              className="chart__tick"
              x={MARGIN.left - 10}
              y={y(tick)}
              dy="0.32em"
              textAnchor="end"
            >
              {formatAxisPercent(tick)}
            </text>
          </g>
        ))}

        <line
          className="compare-chart__baseline"
          x1={MARGIN.left}
          x2={MARGIN.left + plotWidth}
          y1={round(y(0))}
          y2={round(y(0))}
        />

        {dateTicks.map(index => (
          <text
            key={index}
            className="chart__tick"
            x={x(index)}
            y={bottom + 20}
            textAnchor={
              index === 0 ? 'start' : index === lastIndex ? 'end' : 'middle'
            }
          >
            {formatAxisDate(dates[index], spanDays)}
          </text>
        ))}

        {series.map((item, idx) => {
          const pathD = item.percents
            .map(
              (percent, pointIndex) =>
                `${pointIndex === 0 ? 'M' : 'L'}${round(x(pointIndex))},${round(y(percent))}`,
            )
            .join(' ');
          return (
            <g key={item.company.ticker}>
              <path
                className={`compare-chart__line compare-chart__line--${item.seriesIndex}`}
                d={pathD}
              />
              <circle
                className={`compare-chart__dot compare-chart__dot--${item.seriesIndex}`}
                cx={x(lastIndex)}
                cy={y(item.percents[lastIndex])}
                r={4}
              />
              <text
                className={`compare-chart__end-label compare-chart__end-label--${item.seriesIndex}`}
                x={x(lastIndex) + 10}
                y={endLabelYs[idx]}
                dy="0.32em"
              >
                {item.company.ticker} {formatChange(item.totalReturn)}
              </text>
            </g>
          );
        })}

        {activeIndex !== undefined && (
          <g className="compare-chart__crosshair">
            <line
              x1={x(activeIndex)}
              x2={x(activeIndex)}
              y1={MARGIN.top}
              y2={bottom}
            />
            {series.map(item => (
              <circle
                key={item.company.ticker}
                className={`compare-chart__crosshair-dot compare-chart__crosshair-dot--${item.seriesIndex}`}
                cx={x(activeIndex)}
                cy={y(item.percents[activeIndex])}
                r={4.5}
              />
            ))}
          </g>
        )}
      </svg>

      {activeIndex !== undefined && shownDate && (
        <div
          className={`compare-chart__tooltip compare-chart__tooltip--${tooltipAlign}`}
          style={{left: x(activeIndex), top: MARGIN.top}}
          aria-hidden="true"
        >
          <span className="compare-chart__tooltip-date">
            {formatWeekdayDate(shownDate)}
          </span>
          {series.map(item => (
            <div
              key={item.company.ticker}
              className="compare-chart__tooltip-row"
            >
              <span
                className={`compare-line-swatch compare-line-swatch--${item.seriesIndex}`}
              />
              <span className="compare-chart__tooltip-ticker">
                {item.company.ticker}
              </span>
              <strong>{formatChange(item.returns[activeIndex])}</strong>
              <span className="compare-chart__tooltip-price">
                {formatPrice(item.closes[activeIndex])}
              </span>
            </div>
          ))}
        </div>
      )}

      <div
        className="chart__scrubber"
        style={{
          left: MARGIN.left,
          width: plotWidth,
          top: MARGIN.top,
          height: PLOT_HEIGHT,
        }}
        role="slider"
        tabIndex={0}
        aria-label="Compared returns by day"
        aria-valuemin={0}
        aria-valuemax={lastIndex}
        aria-valuenow={shown}
        aria-valuetext={valueText}
        onPointerMove={handlePointer}
        onPointerDown={handlePointer}
        onPointerLeave={() => setActive(undefined)}
        onFocus={() => setActive(shown)}
        onBlur={() => setActive(undefined)}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
}

/** Prevents overlapping SVG end labels when two stocks end near the same %. */
function spreadLabelPositions(
  targets: readonly number[],
  minY: number,
  maxY: number,
  minGap: number,
): number[] {
  const entries = targets.map((y, index) => ({
    index,
    y: Math.max(minY, Math.min(maxY, y)),
  }));
  entries.sort((a, b) => a.y - b.y);

  for (let i = 1; i < entries.length; i++) {
    if (entries[i].y - entries[i - 1].y < minGap) {
      entries[i].y = entries[i - 1].y + minGap;
    }
  }
  const overflow = entries[entries.length - 1]
    ? entries[entries.length - 1].y - maxY
    : 0;
  if (overflow > 0) {
    for (let i = entries.length - 1; i >= 0; i--) {
      entries[i].y -= overflow;
      if (i > 0 && entries[i].y - entries[i - 1].y < minGap) {
        entries[i - 1].y = entries[i].y - minGap;
      }
    }
  }
  const result = new Array<number>(targets.length);
  for (const entry of entries) {
    result[entry.index] = Math.max(minY, Math.min(maxY, entry.y));
  }
  return result;
}

function formatAxisPercent(percentValue: number): string {
  const rounded = Number.isInteger(percentValue)
    ? String(Math.abs(percentValue))
    : Math.abs(percentValue).toFixed(1);
  if (percentValue === 0) {
    return '0%';
  }
  return `${percentValue > 0 ? '+' : '−'}${rounded}%`;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
