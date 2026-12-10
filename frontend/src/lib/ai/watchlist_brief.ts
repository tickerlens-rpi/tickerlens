/**
 * @fileoverview Builds and caches a plain-English daily catch-up briefing for
 * the user's watchlist using their connected AI.
 *
 * Briefings run only on demand (never automatically on page load) and are
 * cached in localStorage for 4 hours under `tickerlens.watchlistBrief`, so
 * `clearAllLocalData()` removes them along with every other TickerLens key.
 * Changing the set of watched tickers automatically invalidates the cache.
 */

import type {NewsArticle, Overview} from '../../data/research';
import {
  formatChange,
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatRatio,
} from '../format';
import {STORAGE_PREFIX, readJson, writeJson} from '../local_data';
import {AiError, streamChat} from './chat';
import type {ChatEnding, ChatRequest} from './chat';
import type {AiConnection} from './connection';

/** Browser storage key for the latest cached watchlist briefing. */
export const WATCHLIST_BRIEF_KEY = `${STORAGE_PREFIX}watchlistBrief`;

/** A cached briefing stays valid for 4 hours unless the watched tickers change. */
export const BRIEF_CACHE_LIFETIME_MS = 4 * 60 * 60 * 1000;

/** Top recent headlines included per watched company to keep prompts focused. */
export const MAX_BRIEF_HEADLINES = 2;

/** Maximum characters of a user's personal note injected per company. */
const MAX_BRIEF_NOTE_LENGTH = 280;

/** System prompt instructing the connected AI to write a beginner-friendly catch-up. */
export const WATCHLIST_BRIEF_SYSTEM_PROMPT = [
  'You write a calm, friendly daily watchlist catch-up inside TickerLens, a stock research tool for everyday people with little or no finance background (such as college students, tradespeople, nurses, and first-time investors).',
  'Rules:',
  '- Start with one short plain-English sentence summing up the overall picture across the watched companies.',
  '- Follow with one short bullet ("- **TICKER (Company Name):** ...") per watched company explaining what moved today or this week and why, tying in the supplied headlines or the reader’s own note when helpful.',
  '- Use zero Wall Street jargon. Translate any financial number into everyday words (and explain a finance term in a few plain words if you must mention it).',
  '- Keep each bullet crisp (1 to 2 short sentences). Use "- " for bullets and **bold** sparingly. Do not use tables or code blocks.',
  '- Stick to the facts supplied below. If no recent headline explains a move, say plainly that no major news stood out.',
  '- Be neutral and calm. Never predict future prices and never give buy, sell, or hold advice.',
].join('\n');

/** Per-company market snapshot, note and headlines fed into the AI briefing. */
export interface WatchlistBriefStock {
  ticker: string;
  name?: string;
  overview?: Overview;
  note?: string;
  headlines?: readonly NewsArticle[];
}

/** A generated watchlist briefing stored in localStorage. */
export interface CachedWatchlistBrief {
  /** Sorted, unique ticker list signature this briefing covers. */
  signature: string;
  text: string;
  model: string;
  generatedAt: string;
}

/** Options for streaming a fresh watchlist briefing from the user's AI. */
export interface GenerateWatchlistBriefOptions {
  connection: AiConnection;
  stocks: readonly WatchlistBriefStock[];
  usesSampleData?: boolean;
  onText?: (chunk: string, fullText: string) => void;
  signal?: AbortSignal;
  /** Replaces the real provider call in tests. */
  chat?: (request: ChatRequest) => Promise<ChatEnding>;
}

/**
 * Canonical cache signature for a set of watched tickers. Sorting keeps the
 * cached briefing valid when the user changes sort order, while invalidating
 * it immediately when any ticker is added or removed.
 */
export function watchlistBriefSignature(tickers: readonly string[]): string {
  return [...new Set(tickers.map(t => t.trim().toUpperCase()).filter(Boolean))]
    .sort()
    .join(',');
}

/** Builds the plain-English user message with live/sample data for every watched stock. */
export function buildWatchlistBriefPrompt(
  stocks: readonly WatchlistBriefStock[],
  usesSampleData = false,
): string {
  const lines: string[] = [
    `Give me a calm daily catch-up on my watchlist (${stocks.length} ${stocks.length === 1 ? 'company' : 'companies'}).`,
  ];

  if (usesSampleData) {
    lines.push(
      'Note: The prices, figures and headlines below are illustrative sample data (not real market data) — mention this briefly in one phrase.',
    );
  }

  lines.push('');

  for (const stock of stocks) {
    const label = stock.name ? `${stock.ticker} (${stock.name})` : stock.ticker;
    lines.push(`### ${label}`);

    const ov = stock.overview;
    if (ov) {
      if (ov.industry) {
        lines.push(`- Industry: ${ov.industry}`);
      }
      const moves: string[] = [];
      if (ov.dayChange !== undefined) {
        moves.push(`today ${formatChange(ov.dayChange)}`);
      }
      if (ov.weekChange !== undefined) {
        moves.push(`past week ${formatChange(ov.weekChange)}`);
      }
      const moveSuffix = moves.length > 0 ? ` (${moves.join(', ')})` : '';
      lines.push(`- Latest price: ${formatPrice(ov.price)}${moveSuffix}`);

      const highlights: string[] = [];
      if (ov.marketCap !== undefined) {
        highlights.push(`size ${formatCompactUsd(ov.marketCap)}`);
      }
      if (ov.peRatio !== undefined) {
        highlights.push(`P/E ${formatRatio(ov.peRatio)}`);
      } else if (ov.eps !== undefined && ov.eps <= 0) {
        highlights.push('recently reported a net loss');
      }
      if (ov.revenueGrowth !== undefined) {
        highlights.push(
          `yearly sales growth ${formatChange(ov.revenueGrowth)}`,
        );
      }
      if (ov.dividendYield !== undefined && ov.dividendYield > 0) {
        highlights.push(`dividend yield ${formatPercent(ov.dividendYield)}`);
      }
      if (highlights.length > 0) {
        lines.push(`- Key highlights: ${highlights.join('; ')}`);
      }
    } else {
      lines.push('- Latest price: not available right now');
    }

    const cleanNote = stock.note?.replace(/\s+/g, ' ').trim();
    if (cleanNote) {
      lines.push(
        `- Reader’s note: "${cleanNote.slice(0, MAX_BRIEF_NOTE_LENGTH)}"`,
      );
    }

    const headlines = (stock.headlines ?? []).slice(0, MAX_BRIEF_HEADLINES);
    if (headlines.length > 0) {
      lines.push('- Latest headlines:');
      for (const article of headlines) {
        const date = article.publishedAt
          ? `, ${article.publishedAt.slice(0, 10)}`
          : '';
        lines.push(`  * "${article.headline}" (${article.publisher}${date})`);
      }
    } else {
      lines.push('- Latest headlines: none available');
    }

    lines.push('');
  }

  return lines.join('\n').trimEnd();
}

/** Streams a plain-English watchlist briefing from the user's connected AI. */
export async function generateWatchlistBrief({
  connection,
  stocks,
  usesSampleData = false,
  onText,
  signal,
  chat = streamChat,
}: GenerateWatchlistBriefOptions): Promise<CachedWatchlistBrief> {
  let fullText = '';
  // A provider may hand the question to another model when its own is busy.
  let model = connection.model;
  await chat({
    connection,
    system: WATCHLIST_BRIEF_SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: buildWatchlistBriefPrompt(stocks, usesSampleData),
      },
    ],
    onText: chunk => {
      fullText += chunk;
      onText?.(chunk, fullText);
    },
    onModel: modelId => {
      model = modelId;
    },
    signal,
  });

  const text = fullText.trim();
  if (text === '') {
    throw new AiError('other', 'The AI returned an empty briefing.');
  }

  return {
    signature: watchlistBriefSignature(stocks.map(stock => stock.ticker)),
    text,
    model,
    generatedAt: new Date().toISOString(),
  };
}

/** Reads a cached briefing if it matches the current ticker set and is under 4 hours old. */
export function readCachedWatchlistBrief(
  tickers: readonly string[],
  now = Date.now(),
  storage: Pick<Storage, 'getItem'> = localStorage,
): CachedWatchlistBrief | undefined {
  const expectedSignature = watchlistBriefSignature(tickers);
  if (expectedSignature === '') {
    return undefined;
  }
  const value = readJson(WATCHLIST_BRIEF_KEY, storage);
  if (!isCachedWatchlistBrief(value)) {
    return undefined;
  }
  if (value.signature !== expectedSignature) {
    return undefined;
  }
  const age = now - Date.parse(value.generatedAt);
  return age >= 0 && age < BRIEF_CACHE_LIFETIME_MS ? value : undefined;
}

/** Saves the latest watchlist briefing in browser storage. */
export function saveCachedWatchlistBrief(
  brief: CachedWatchlistBrief,
  storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage,
): void {
  writeJson(WATCHLIST_BRIEF_KEY, brief, storage);
}

function isCachedWatchlistBrief(value: unknown): value is CachedWatchlistBrief {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  // Safe: `value` is a non-null plain object and every field is checked below.
  const record = value as Record<string, unknown>;
  return (
    typeof record.signature === 'string' &&
    record.signature !== '' &&
    typeof record.text === 'string' &&
    record.text.trim() !== '' &&
    typeof record.model === 'string' &&
    record.model !== '' &&
    typeof record.generatedAt === 'string' &&
    !Number.isNaN(Date.parse(record.generatedAt))
  );
}
