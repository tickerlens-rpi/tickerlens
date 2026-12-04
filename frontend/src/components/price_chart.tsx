import {useCallback, useEffect, useId, useState} from 'react';
import type {KeyboardEvent, PointerEvent} from 'react';
import {CHART_RANGES} from '../data/research';
import type {ChartRange, PricePoint} from '../data/research';
import {useResearchClient} from '../data/research_context';
import {spreadIndexes, valueAxis} from '../lib/chart_scale';
import {addDays, formatDay, parseDay} from '../lib/dates';
import {
  daysBetween,
  formatAxisDate,
  formatAxisPrice,
  formatChange,
  formatLongDate,
  formatPrice,
  formatWeekdayDate,
} from '../lib/format';
import {useElementWidth} from '../lib/hooks';
import {changeAcross, rangeStart} from '../lib/price_history';
import {useAsync} from '../lib/use_async';
import {simulateInvestment} from '../lib/volatility';
import {ChartSkeleton} from './skeleton';

interface PriceChartProps {
  ticker: string;
  companyName: string;
  /** Reports the active range and its fractional return to parent workbench state. */
  onPeriodChange?: (info: {range: ChartRange; change: number}) => void;
}

interface RangeHistory {
  range: ChartRange;
  points: PricePoint[];
}

const RANGE_PHRASES: Record<ChartRange, string> = {
  '1W': 'past week',
  '1M': 'past month',
  '1Y': 'past year',
  '5Y': 'past five years',
};

const SIMULATOR_PRESETS = [100, 1000, 10_000] as const;
const BENCHMARK_TICKER = 'SPY';

const USD_NO_CENTS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

/**
 * The simplified price chart (requirement F4): one clean line by default,
 * four time ranges, dynamic up/down colouring, optional comparison against the
 * S&P 500 (overall market), a "$1,000 invested" simulator, keyboard readout
 * and an accessible price table.
 */
export function PriceChart({
  ticker,
  companyName,
  onPeriodChange,
}: PriceChartProps) {
  const client = useResearchClient();
  const [range, setRange] = useState<ChartRange>('1M');
  const [compareMarket, setCompareMarket] = useState(false);
  const [investAmount, setInvestAmount] = useState<number>(1000);
  const [showTable, setShowTable] = useState(false);
  const titleId = useId();
  const tableId = useId();

  // Each result remembers its range, so the chart kept on screen while the
  // next range loads is still labelled correctly.
  const loadHistory = useCallback(
    async (): Promise<RangeHistory> => ({
      range,
      points: await client.getPriceHistory(ticker, range),
    }),
    [client, ticker, range],
  );
  const history = useAsync(loadHistory);

  const loadBenchmark = useCallback(async (): Promise<PricePoint[]> => {
    if (!compareMarket) {
      return [];
    }
    try {
      return await client.getPriceHistory(BENCHMARK_TICKER, range);
    } catch {
      return [];
    }
  }, [client, compareMarket, range]);
  const benchmark = useAsync(loadBenchmark);

  const shown: RangeHistory =
    history.status === 'ready'
      ? history.value
      : history.status === 'loading' && history.previous
        ? history.previous
        : {range, points: []};
  const {points} = shown;
  const first = points[0];
  const last = points[points.length - 1];
  const periodChange = changeAcross(points);

  useEffect(() => {
    if (onPeriodChange && points.length >= 2) {
      onPeriodChange({range: shown.range, change: periodChange});
    }
  }, [onPeriodChange, periodChange, points.length, shown.range]);

  const alignedBenchmark =
    compareMarket && benchmark.status === 'ready'
      ? alignBenchmarkSeries(points, benchmark.value)
      : undefined;

  const periodHigh =
    points.length > 0 ? Math.max(...points.map(p => p.close)) : undefined;
  const periodLow =
    points.length > 0 ? Math.min(...points.map(p => p.close)) : undefined;

  const period =
    first && last && startsLate(first.date, last.date, shown.range)
      ? `since ${formatLongDate(first.date)}`
      : `over the ${RANGE_PHRASES[shown.range]}`;
  const description =
    first && last
      ? `${companyName} closing prices ${period}: ${formatPrice(first.close)} on ${formatLongDate(first.date)} to ${formatPrice(last.close)} on ${formatLongDate(last.date)}.`
      : '';

  const trend = periodChange < 0 ? 'down' : 'up';
  const simulation = simulateInvestment(points, investAmount);

  const benchmarkReturn = alignedBenchmark
    ? alignedBenchmark[alignedBenchmark.length - 1]
    : undefined;

  return (
    <section className={`chart chart--${trend}`} aria-labelledby={titleId}>
      <div className="chart__head">
        <h2 className="research__heading" id={titleId}>
          Price
        </h2>
        <div className="chart__controls">
          <div className="range" role="group" aria-label="Chart range">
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
          {ticker !== BENCHMARK_TICKER && (
            <button
              type="button"
              className="chart__compare-toggle"
              aria-pressed={compareMarket}
              onClick={() => setCompareMarket(current => !current)}
            >
              Compare with overall market
            </button>
          )}
        </div>
      </div>

      {first && last && (
        <div className="chart__meta-row">
          <p className="chart__summary">
            <strong className={`chart__change chart__change--${trend}`}>
              {formatChange(periodChange)}
            </strong>{' '}
            {period}
          </p>
          {periodLow !== undefined && periodHigh !== undefined && (
            <p className="chart__extrema">
              Low <span>{formatPrice(periodLow)}</span> · High{' '}
              <span>{formatPrice(periodHigh)}</span>
            </p>
          )}
        </div>
      )}

      {compareMarket && (
        <div className="chart__legend" aria-live="polite">
          <div className="chart__legend-items">
            <span className="chart__legend-item">
              <span
                className={`chart__swatch chart__swatch--${trend}`}
                aria-hidden="true"
              />
              {companyName} ({formatChange(periodChange)})
            </span>
            {benchmarkReturn !== undefined ? (
              <span className="chart__legend-item">
                <span
                  className="chart__swatch chart__swatch--benchmark"
                  aria-hidden="true"
                />
                S&amp;P 500 overall market ({formatChange(benchmarkReturn)})
              </span>
            ) : (
              <span className="chart__legend-note">
                {benchmark.status === 'loading'
                  ? 'Loading S&P 500 comparison…'
                  : 'Overall market comparison unavailable for this range.'}
              </span>
            )}
          </div>
          <p className="chart__legend-explain">
            Shows % change from the start of this period against the S&amp;P 500
            (500 major U.S. companies).
          </p>
        </div>
      )}

      <div
        className="chart__frame"
        data-loading={history.status === 'loading' || undefined}
      >
        {history.status === 'loading' && points.length === 0 && (
          <ChartSkeleton />
        )}
        {history.status === 'error' && (
          <p className="research__empty">
            The price history could not be loaded. Reload the page to try again.
          </p>
        )}
        {history.status === 'ready' && points.length < 2 && (
          <p className="research__empty">
            There is not enough price history to draw this range yet.
          </p>
        )}
        {points.length >= 2 && (
          <ChartPlot
            points={points}
            benchmarkReturns={alignedBenchmark}
            description={description}
            companyName={companyName}
          />
        )}
      </div>

      {simulation && (
        <div
          className="chart__simulator"
          aria-label="Simple investment example"
        >
          <div
            className="chart__simulator-presets"
            role="group"
            aria-label="Starting amount"
          >
            {SIMULATOR_PRESETS.map(amount => (
              <button
                key={amount}
                type="button"
                className="chart__preset"
                aria-pressed={investAmount === amount}
                onClick={() => setInvestAmount(amount)}
              >
                {USD_NO_CENTS.format(amount)}
              </button>
            ))}
          </div>
          <p className="chart__simulator-text">
            Putting{' '}
            <strong>{USD_NO_CENTS.format(simulation.initialAmount)}</strong> in
            at the start of this {shown.range} window would be worth{' '}
            <strong>{formatPrice(simulation.finalValue)}</strong> (
            <span
              className={`chart__simulator-delta chart__simulator-delta--${simulation.profitLoss < 0 ? 'down' : 'up'}`}
            >
              {simulation.profitLoss >= 0 ? '+' : ''}
              {formatPrice(simulation.profitLoss)}
            </span>
            ).
          </p>
        </div>
      )}

      {points.length >= 2 && (
        <>
          <button
            type="button"
            className="chart__table-toggle"
            aria-expanded={showTable}
            aria-controls={tableId}
            onClick={() => setShowTable(current => !current)}
          >
            {showTable ? 'Hide the price table' : 'Show prices as a table'}
          </button>
          <div id={tableId} className="chart__table-wrap" hidden={!showTable}>
            {showTable && (
              <PriceTable
                points={points}
                caption={`${companyName} closing prices ${period}, newest first`}
              />
            )}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Aligns a benchmark series to `points` by date and returns fractional returns
 * relative to the starting aligned point, or undefined when unavailable.
 */
function alignBenchmarkSeries(
  points: readonly PricePoint[],
  benchmark: readonly PricePoint[],
): number[] | undefined {
  if (points.length < 2 || benchmark.length < 2) {
    return undefined;
  }
  let cursor = 0;
  const alignedCloses: number[] = [];
  for (const point of points) {
    while (
      cursor + 1 < benchmark.length &&
      benchmark[cursor + 1].date <= point.date
    ) {
      cursor += 1;
    }
    alignedCloses.push(benchmark[cursor].close);
  }
  const base = alignedCloses[0];
  if (!base || base <= 0) {
    return undefined;
  }
  return alignedCloses.map(close => (close - base) / base);
}

/** True when a range starts well after where it should, as for a new listing. */
function startsLate(firstDay: string, lastDay: string, range: ChartRange) {
  const expected = parseDay(rangeStart(lastDay, range));
  // Weekends and weekly sampling can shift the first point by a few days.
  return firstDay > formatDay(addDays(expected, 7));
}

const PLOT_HEIGHT = 220;
const MARGIN = {top: 14, right: 76, bottom: 30, left: 56};
const FALLBACK_WIDTH = 640;
const MIN_PLOT_WIDTH = 120;

interface ChartPlotProps {
  points: readonly PricePoint[];
  benchmarkReturns?: readonly number[];
  description: string;
  companyName: string;
}

function ChartPlot({
  points,
  benchmarkReturns,
  description,
  companyName,
}: ChartPlotProps) {
  const [measureRef, width] = useElementWidth<HTMLDivElement>(FALLBACK_WIDTH);
  const [active, setActive] = useState<number>();

  const comparing =
    benchmarkReturns !== undefined && benchmarkReturns.length === points.length;
  const lastIndex = points.length - 1;
  const plotWidth = Math.max(
    width - MARGIN.left - MARGIN.right,
    MIN_PLOT_WIDTH,
  );
  const height = MARGIN.top + PLOT_HEIGHT + MARGIN.bottom;
  const bottom = MARGIN.top + PLOT_HEIGHT;

  const firstClose = points[0].close;
  const seriesValues = comparing
    ? points.map(point => ((point.close - firstClose) / firstClose) * 100)
    : points.map(point => point.close);
  const benchmarkValues = comparing
    ? benchmarkReturns.map(value => value * 100)
    : undefined;

  const allValues = benchmarkValues
    ? [...seriesValues, ...benchmarkValues]
    : seriesValues;
  const axis = valueAxis(Math.min(...allValues), Math.max(...allValues));
  const x = (index: number) => MARGIN.left + (index / lastIndex) * plotWidth;
  const y = (value: number) =>
    MARGIN.top + (1 - (value - axis.min) / (axis.max - axis.min)) * PLOT_HEIGHT;

  const line = seriesValues
    .map(
      (value, index) =>
        `${index === 0 ? 'M' : 'L'}${round(x(index))},${round(y(value))}`,
    )
    .join(' ');
  const area = `${line} L${round(x(lastIndex))},${bottom} L${round(x(0))},${bottom} Z`;
  const benchmarkLine = benchmarkValues
    ? benchmarkValues
        .map(
          (value, index) =>
            `${index === 0 ? 'M' : 'L'}${round(x(index))},${round(y(value))}`,
        )
        .join(' ')
    : undefined;

  const baselineValue = comparing ? 0 : firstClose;
  const dateTicks = spreadIndexes(points.length, width < 520 ? 3 : 5);
  const spanDays = daysBetween(points[0].date, points[lastIndex].date);
  const lastValue = seriesValues[lastIndex];
  const lastClose = points[lastIndex].close;

  // A range with fewer points can arrive while a day is highlighted.
  const activeIndex =
    active === undefined ? undefined : Math.min(active, lastIndex);
  // The readout shows the newest close until the reader moves to another day.
  const shown = activeIndex ?? lastIndex;
  const shownPoint = points[shown];
  const shownReturn = (shownPoint.close - firstClose) / firstClose;
  const shownBenchmark = benchmarkReturns ? benchmarkReturns[shown] : undefined;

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
    const page = Math.max(1, Math.round(points.length / 10));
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
    x(shown) < MARGIN.left + 70
      ? 'start'
      : x(shown) > width - MARGIN.right - 30
        ? 'end'
        : 'middle';

  const valueText = shownPoint
    ? comparing && shownBenchmark !== undefined
      ? `${formatWeekdayDate(shownPoint.date)}: ${companyName} ${formatChange(shownReturn)}, S&P 500 ${formatChange(shownBenchmark)}`
      : `${formatWeekdayDate(shownPoint.date)}: ${formatPrice(shownPoint.close)}`
    : undefined;

  return (
    <div ref={measureRef} className="chart__plot">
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
              {comparing ? formatAxisPercent(tick) : formatAxisPrice(tick)}
            </text>
          </g>
        ))}
        <line
          className="chart__baseline"
          x1={MARGIN.left}
          x2={MARGIN.left + plotWidth}
          y1={round(y(baselineValue))}
          y2={round(y(baselineValue))}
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
            {formatAxisDate(points[index].date, spanDays)}
          </text>
        ))}
        {!comparing && <path className="chart__area" d={area} />}
        {benchmarkLine && (
          <path className="chart__benchmark" d={benchmarkLine} />
        )}
        <path className="chart__line" d={line} />
        <circle
          className="chart__dot"
          cx={x(lastIndex)}
          cy={y(lastValue)}
          r={4}
        />
        <text
          className="chart__end-label"
          x={x(lastIndex) + 12}
          y={y(lastValue)}
          dy="0.32em"
        >
          {comparing ? formatChange(lastValue / 100) : formatPrice(lastClose)}
        </text>
        {activeIndex !== undefined && (
          <g className="chart__crosshair">
            <line
              x1={x(activeIndex)}
              x2={x(activeIndex)}
              y1={MARGIN.top}
              y2={bottom}
            />
            <circle
              cx={x(activeIndex)}
              cy={y(seriesValues[activeIndex])}
              r={4}
            />
            {benchmarkValues && (
              <circle
                className="chart__crosshair-benchmark"
                cx={x(activeIndex)}
                cy={y(benchmarkValues[activeIndex])}
                r={3.5}
              />
            )}
          </g>
        )}
      </svg>
      {activeIndex !== undefined && shownPoint && (
        <div
          className={`chart__tooltip chart__tooltip--${tooltipAlign}`}
          style={{left: x(activeIndex), top: y(seriesValues[activeIndex])}}
          aria-hidden="true"
        >
          {comparing && shownBenchmark !== undefined ? (
            <>
              <strong>
                {formatChange(shownReturn)} ({formatPrice(shownPoint.close)})
              </strong>
              <span>S&amp;P 500: {formatChange(shownBenchmark)}</span>
              <span>{formatWeekdayDate(shownPoint.date)}</span>
            </>
          ) : (
            <>
              <strong>{formatPrice(shownPoint.close)}</strong>
              <span>{formatWeekdayDate(shownPoint.date)}</span>
            </>
          )}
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
        aria-label="Closing price by day"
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

function formatAxisPercent(percentValue: number): string {
  const rounded = Number.isInteger(percentValue)
    ? String(Math.abs(percentValue))
    : Math.abs(percentValue).toFixed(1);
  if (percentValue === 0) {
    return '0%';
  }
  return `${percentValue > 0 ? '+' : '−'}${rounded}%`;
}

function PriceTable({
  points,
  caption,
}: {
  points: readonly PricePoint[];
  caption: string;
}) {
  return (
    <table className="chart__table">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Date</th>
          <th scope="col">Close</th>
        </tr>
      </thead>
      <tbody>
        {[...points].reverse().map(point => (
          <tr key={point.date}>
            <td>{formatLongDate(point.date)}</td>
            <td>{formatPrice(point.close)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
