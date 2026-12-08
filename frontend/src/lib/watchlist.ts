/**
 * @fileoverview The user's watchlist, stored in this browser only.
 */

import {STORAGE_PREFIX, readJson, writeJson} from './local_data';
import {isValidTicker, parseTickerInput} from './ticker';

export interface WatchlistItem {
  ticker: string;
  note: string;
  /** ISO 8601 timestamp of when the ticker was added. */
  addedAt: string;
}

/** Current schema version written to exported JSON backups. */
export const WATCHLIST_BACKUP_VERSION = 1;

/** Portable backup format produced by `exportWatchlistJson`. */
export interface WatchlistBackup {
  version: typeof WATCHLIST_BACKUP_VERSION;
  exportedAt: string;
  items: WatchlistItem[];
}

/** Summary of how a JSON backup merged into the browser's watchlist. */
export interface WatchlistImportResult {
  added: number;
  updated: number;
  total: number;
}

export const WATCHLIST_KEY = `${STORAGE_PREFIX}watchlist`;

/** Longest note we keep, so one runaway paste cannot fill storage. */
export const MAX_NOTE_LENGTH = 2000;

/** Most companies one watchlist can hold. */
export const MAX_WATCHLIST_ITEMS = 20;

/** Shown when an add is refused because the watchlist is full. */
export const WATCHLIST_FULL_MESSAGE = `Your watchlist is full. The limit is ${MAX_WATCHLIST_ITEMS} companies. Remove one to add another.`;

/** Shown when the browser would not store a changed watchlist. */
export const WATCHLIST_NOT_SAVED_MESSAGE =
  'Your watchlist could not be saved. This browser may be blocking storage or be out of space.';

/** Why an add left the ticker off the list. */
export type WatchlistAddRefusal = 'full' | 'not-saved';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWatchlistItem(value: unknown): value is WatchlistItem {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.ticker === 'string' &&
    isValidTicker(value.ticker) &&
    typeof value.note === 'string' &&
    typeof value.addedAt === 'string'
  );
}

/** Parses stored data, dropping malformed and duplicate entries. */
export function parseWatchlist(value: unknown): WatchlistItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const items: WatchlistItem[] = [];
  for (const entry of value) {
    if (isWatchlistItem(entry) && !seen.has(entry.ticker)) {
      seen.add(entry.ticker);
      items.push(entry);
    }
  }
  return items;
}

/** Reads the saved watchlist from browser storage. */
export function readWatchlist(
  storage: Pick<Storage, 'getItem'> = localStorage,
): WatchlistItem[] {
  return parseWatchlist(readJson(WATCHLIST_KEY, storage));
}

/** Replaces the saved watchlist in browser storage. */
export function saveWatchlist(
  items: WatchlistItem[],
  storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage,
): WatchlistItem[] {
  writeJson(WATCHLIST_KEY, items, storage);
  return items;
}

/**
 * Adds `ticker` to the top of the list if it is not already there. Returns
 * the list unchanged when it already holds `MAX_WATCHLIST_ITEMS` companies,
 * or when the browser refuses to store the longer list; `addRefusal` tells
 * the two apart.
 */
export function addToWatchlist(
  ticker: string,
  storage: Storage = localStorage,
  now: Date = new Date(),
): WatchlistItem[] {
  const items = readWatchlist(storage);
  if (
    !isValidTicker(ticker) ||
    items.some(item => item.ticker === ticker) ||
    items.length >= MAX_WATCHLIST_ITEMS
  ) {
    return items;
  }
  const next = [{ticker, note: '', addedAt: now.toISOString()}, ...items];
  return writeJson(WATCHLIST_KEY, next, storage) ? next : items;
}

/**
 * Why `ticker` is missing from `items`, the list `addToWatchlist` returned.
 * Returns `undefined` when the add worked.
 */
export function addRefusal(
  ticker: string,
  items: readonly WatchlistItem[],
): WatchlistAddRefusal | undefined {
  if (items.some(item => item.ticker === ticker)) {
    return undefined;
  }
  return items.length >= MAX_WATCHLIST_ITEMS ? 'full' : 'not-saved';
}

/**
 * What to tell the user about a refused add, given the watchlist as it is
 * now. A "full" refusal stops applying once a company has been removed.
 */
export function addRefusalMessage(
  refusal: WatchlistAddRefusal | undefined,
  items: readonly WatchlistItem[],
): string {
  switch (refusal) {
    case 'full':
      return items.length >= MAX_WATCHLIST_ITEMS ? WATCHLIST_FULL_MESSAGE : '';
    case 'not-saved':
      return WATCHLIST_NOT_SAVED_MESSAGE;
    default:
      return '';
  }
}

/** Removes `ticker` from the watchlist if present. */
export function removeFromWatchlist(
  ticker: string,
  storage: Storage = localStorage,
): WatchlistItem[] {
  return saveWatchlist(
    readWatchlist(storage).filter(item => item.ticker !== ticker),
    storage,
  );
}

/** Updates the personal note saved alongside `ticker`, clamping its length. */
export function updateWatchlistNote(
  ticker: string,
  note: string,
  storage: Storage = localStorage,
): WatchlistItem[] {
  const trimmed = note.slice(0, MAX_NOTE_LENGTH);
  return saveWatchlist(
    readWatchlist(storage).map(item =>
      item.ticker === ticker ? {...item, note: trimmed} : item,
    ),
    storage,
  );
}

/** Serializes the watchlist as a pretty-printed JSON backup string. */
export function exportWatchlistJson(
  items: readonly WatchlistItem[] = readWatchlist(),
  now: Date = new Date(),
): string {
  const backup: WatchlistBackup = {
    version: WATCHLIST_BACKUP_VERSION,
    exportedAt: now.toISOString(),
    items: items.map(item => ({
      ticker: item.ticker,
      note: item.note.slice(0, MAX_NOTE_LENGTH),
      addedAt: item.addedAt,
    })),
  };
  return JSON.stringify(backup, null, 2);
}

/**
 * Parses a watchlist JSON backup, validates every ticker and note, and merges
 * the imported entries into the current watchlist without removing existing
 * items. Existing empty notes are filled when the backup includes a note.
 *
 * A backup may not grow a list past `MAX_WATCHLIST_ITEMS`. The exception is
 * restoring into an empty watchlist: lists made before the limit existed can
 * hold more, and their backups must stay restorable on another browser.
 *
 * @throws Error when the JSON is malformed, does not match the backup shape,
 *     would take a non-empty watchlist past the limit, or cannot be stored.
 */
export function importWatchlistJson(
  raw: string,
  storage: Storage = localStorage,
  now: Date = new Date(),
): WatchlistImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      'That file is not valid JSON. Choose a watchlist backup exported from TickerLens.',
    );
  }

  if (!isRecord(parsed)) {
    throw new Error(
      'This file does not look like a TickerLens watchlist backup.',
    );
  }

  if (
    parsed.version !== undefined &&
    parsed.version !== WATCHLIST_BACKUP_VERSION
  ) {
    throw new Error(
      `Watchlist backup version ${String(parsed.version)} is not supported by this version of TickerLens.`,
    );
  }

  if (!Array.isArray(parsed.items)) {
    throw new Error(
      'This backup file is missing its list of watched companies.',
    );
  }

  const imported = parseImportedItems(parsed.items, now);
  if (parsed.items.length > 0 && imported.length === 0) {
    throw new Error(
      'No valid stock tickers were found in that watchlist backup.',
    );
  }

  const existing = readWatchlist(storage);
  const byTicker = new Map<string, WatchlistItem>(
    existing.map(item => [item.ticker, {...item}]),
  );

  let added = 0;
  let updated = 0;
  const newlyAdded: WatchlistItem[] = [];

  for (const entry of imported) {
    const current = byTicker.get(entry.ticker);
    if (!current) {
      byTicker.set(entry.ticker, entry);
      newlyAdded.push(entry);
      added++;
      continue;
    }
    if (current.note.trim() === '' && entry.note.trim() !== '') {
      current.note = entry.note;
      updated++;
    }
  }

  const restoring = existing.length === 0;
  if (
    !restoring &&
    added > 0 &&
    existing.length + added > MAX_WATCHLIST_ITEMS
  ) {
    throw new Error(
      `That backup would put ${existing.length + added} companies on your watchlist. The limit is ${MAX_WATCHLIST_ITEMS}, so nothing was imported.`,
    );
  }

  const merged = [
    ...existing.map(item => byTicker.get(item.ticker) ?? item),
    ...newlyAdded,
  ];
  if (!writeJson(WATCHLIST_KEY, merged, storage)) {
    throw new Error(`${WATCHLIST_NOT_SAVED_MESSAGE} Nothing was imported.`);
  }

  return {added, updated, total: merged.length};
}

function parseImportedItems(
  entries: readonly unknown[],
  now: Date,
): WatchlistItem[] {
  const byTicker = new Map<string, WatchlistItem>();
  const ordered: WatchlistItem[] = [];
  const fallbackIso = now.toISOString();

  for (const entry of entries) {
    if (!isRecord(entry) || typeof entry.ticker !== 'string') {
      continue;
    }
    const parsedTicker = parseTickerInput(entry.ticker);
    if (parsedTicker.error !== undefined) {
      continue;
    }
    const note =
      typeof entry.note === 'string'
        ? entry.note.slice(0, MAX_NOTE_LENGTH)
        : '';
    const addedAt =
      typeof entry.addedAt === 'string' &&
      !Number.isNaN(Date.parse(entry.addedAt))
        ? entry.addedAt
        : fallbackIso;

    const existing = byTicker.get(parsedTicker.ticker);
    if (existing) {
      if (existing.note.trim() === '' && note.trim() !== '') {
        existing.note = note;
      }
      continue;
    }

    const item: WatchlistItem = {
      ticker: parsedTicker.ticker,
      note,
      addedAt,
    };
    byTicker.set(item.ticker, item);
    ordered.push(item);
  }

  return ordered;
}
