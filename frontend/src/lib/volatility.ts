/**
 * @fileoverview Plain-language weekly volatility context and investment
 * simulation helpers computed purely from closing price series.
 */

import type {PricePoint} from '../data/research';
import {formatChange, formatPercent} from './format';
import {changeAcross, weeklyCloses} from './price_history';

/** How unusual the latest week's price move is relative to past weeks. */
export type VolatilityLevel = 'typical' | 'notable' | 'unusual';

/** Plain-language comparison of the latest week against a typical week. */
export interface WeeklyVolatilityInsight {
  /** Median absolute weekly move over prior weeks, as a fraction. */
  typicalWeeklyMove: number;
  /** Latest weekly move, signed as a fraction. */
  latestWeeklyMove: number;
  /** Multiple of a typical week (`|latest| / typical`). */
  ratio: number;
  level: VolatilityLevel;
  /** One-sentence headline suitable for an insight callout. */
  headline: string;
  /** Optional broader-year context sentence. */
  detail: string;
}

/** Result of investing `initialAmount` over a price series. */
export interface InvestmentSimulation {
  initialAmount: number;
  finalValue: number;
  profitLoss: number;
  returnFraction: number;
  startDate: string;
  endDate: string;
}

/**
 * Compares a company's latest weekly price move against its typical weekly
 * move over the available history (ideally 1Y daily closes).
 *
 * Returns `undefined` when there are too few weeks to establish a baseline.
 */
export function analyzeWeeklyVolatility(
  history: readonly PricePoint[],
  companyName: string,
  latestWeekOverride?: number,
): WeeklyVolatilityInsight | undefined {
  const weeks = weeklyCloses(history);
  if (weeks.length < 5) {
    return undefined;
  }

  const weeklyReturns: number[] = [];
  for (let i = 1; i < weeks.length; i++) {
    const prev = weeks[i - 1].close;
    const curr = weeks[i].close;
    if (prev > 0 && Number.isFinite(prev) && Number.isFinite(curr)) {
      weeklyReturns.push(curr / prev - 1);
    }
  }
  if (weeklyReturns.length < 4) {
    return undefined;
  }

  const latestWeeklyMove =
    latestWeekOverride !== undefined
      ? latestWeekOverride
      : weeklyReturns[weeklyReturns.length - 1];
  // Measure a typical week from prior weeks so an extreme latest week does not
  // inflate its own baseline.
  const priorAbsMoves = weeklyReturns
    .slice(0, -1)
    .map(value => Math.abs(value));
  const typicalWeeklyMove = median(priorAbsMoves);
  if (typicalWeeklyMove <= 0) {
    return undefined;
  }

  const ratio = Math.abs(latestWeeklyMove) / typicalWeeklyMove;
  const typicalText = `~${formatPercent(typicalWeeklyMove)}`;
  const latestText = formatChange(latestWeeklyMove);

  let level: VolatilityLevel;
  let headline: string;
  if (ratio >= 2.2) {
    level = 'unusual';
    const multiple = Math.max(2, Math.round(ratio));
    headline = `This week’s ${latestText} move is about ${multiple}× a typical week (${typicalText}) for ${companyName}.`;
  } else if (ratio >= 1.4) {
    level = 'notable';
    headline = `Bigger than a typical week (${typicalText}) for ${companyName} (${latestText} this week).`;
  } else {
    level = 'typical';
    headline = `Within a typical week (${typicalText}) for ${companyName} (${latestText} this week).`;
  }

  const periodReturn = changeAcross(history);
  const detail =
    periodReturn >= 0.05 && latestWeeklyMove <= -0.02
      ? `Still up ${formatChange(periodReturn)} over the past year, so this week’s dip sits inside a wider gain.`
      : periodReturn <= -0.05 && latestWeeklyMove >= 0.02
        ? `Still down ${formatChange(periodReturn)} over the past year, even after this week’s bounce.`
        : `Over the past year, ${companyName} is ${periodReturn >= 0 ? 'up' : 'down'} ${formatPercent(periodReturn)}.`;

  return {
    typicalWeeklyMove,
    latestWeeklyMove,
    ratio,
    level,
    headline,
    detail,
  };
}

/**
 * Simulates investing `amount` US dollars at the first close of `points` and
 * holding until the last close.
 */
export function simulateInvestment(
  points: readonly PricePoint[],
  amount: number,
): InvestmentSimulation | undefined {
  if (points.length < 2 || !(amount > 0) || !Number.isFinite(amount)) {
    return undefined;
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (first.close <= 0 || !Number.isFinite(first.close)) {
    return undefined;
  }
  const returnFraction = (last.close - first.close) / first.close;
  const finalValue = amount * (last.close / first.close);
  return {
    initialAmount: amount,
    finalValue,
    profitLoss: finalValue - amount,
    returnFraction,
    startDate: first.date,
    endDate: last.date,
  };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle];
  }
  return (sorted[middle - 1] + sorted[middle]) / 2;
}
