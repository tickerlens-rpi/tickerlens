import {describe, expect, it} from 'vitest';
import {
  MAX_NOTE_LENGTH,
  WATCHLIST_BACKUP_VERSION,
  WATCHLIST_FULL_MESSAGE,
  WATCHLIST_KEY,
  WATCHLIST_NOT_SAVED_MESSAGE,
  addRefusal,
  addRefusalMessage,
  addToWatchlist,
  exportWatchlistJson,
  MAX_WATCHLIST_ITEMS,
  importWatchlistJson,
  parseWatchlist,
  readWatchlist,
  removeFromWatchlist,
  saveWatchlist,
  updateWatchlistNote,
} from './watchlist';

describe('watchlist', () => {
  it('adds new tickers to the top and ignores duplicates', () => {
    addToWatchlist('AAPL', localStorage, new Date('2026-01-01T00:00:00Z'));
    addToWatchlist('MSFT');
    addToWatchlist('AAPL');
    expect(readWatchlist().map(item => item.ticker)).toEqual(['MSFT', 'AAPL']);
    expect(readWatchlist()[1].addedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('rejects symbols that are not tickers', () => {
    expect(addToWatchlist('not a ticker')).toEqual([]);
  });

  it('removes tickers and caps note length', () => {
    addToWatchlist('AAPL');
    addToWatchlist('MSFT');
    updateWatchlistNote('AAPL', 'x'.repeat(MAX_NOTE_LENGTH + 10));
    removeFromWatchlist('MSFT');
    const items = readWatchlist();
    expect(items).toHaveLength(1);
    expect(items[0].note).toHaveLength(MAX_NOTE_LENGTH);
  });

  it('drops malformed and duplicate stored entries', () => {
    const good = {ticker: 'AAPL', note: '', addedAt: '2026-01-01'};
    expect(
      parseWatchlist([good, good, {ticker: 5}, null, {...good, ticker: 'b@d'}]),
    ).toEqual([good]);
    localStorage.setItem(WATCHLIST_KEY, '"nope"');
    expect(readWatchlist()).toEqual([]);
  });
});

describe('watchlist JSON backup export and import', () => {
  it('exports a clean pretty JSON payload from storage or provided items', () => {
    const items = [
      {
        ticker: 'AAPL',
        note: 'Long-term phone and services business.',
        addedAt: '2026-10-01T12:00:00.000Z',
      },
      {
        ticker: 'MSFT',
        note: '',
        addedAt: '2026-10-02T12:00:00.000Z',
      },
    ];
    saveWatchlist(items);

    const exported = exportWatchlistJson(
      undefined,
      new Date('2026-10-15T09:30:00Z'),
    );
    expect(exported).toContain('\n  "version": 1,');
    expect(JSON.parse(exported)).toEqual({
      version: WATCHLIST_BACKUP_VERSION,
      exportedAt: '2026-10-15T09:30:00.000Z',
      items,
    });
  });

  it('round-trips export and import onto an empty watchlist', () => {
    const original = [
      {
        ticker: 'NVDA',
        note: 'Watching AI chip demand.',
        addedAt: '2026-10-03T08:00:00.000Z',
      },
      {
        ticker: 'NKE',
        note: 'Waiting to see sales recover.',
        addedAt: '2026-10-04T08:00:00.000Z',
      },
    ];
    const json = exportWatchlistJson(original);

    const result = importWatchlistJson(json);
    expect(result).toEqual({added: 2, updated: 0, total: 2});
    expect(readWatchlist()).toEqual(original);
  });

  it('merges imported items, preserves existing ones, and fills empty notes only', () => {
    addToWatchlist('AAPL', localStorage, new Date('2026-10-01T00:00:00Z'));
    updateWatchlistNote('AAPL', 'Keep my existing Apple note.');
    addToWatchlist('MSFT', localStorage, new Date('2026-10-02T00:00:00Z'));
    addToWatchlist('NKE', localStorage, new Date('2026-10-03T00:00:00Z'));

    const backup = JSON.stringify({
      version: 1,
      exportedAt: '2026-10-10T00:00:00.000Z',
      items: [
        {ticker: 'aapl', note: 'Backup note should NOT overwrite.'},
        {ticker: '$msft', note: 'Imported cloud note.'},
        {
          ticker: ' NVDA ',
          note: 'y'.repeat(MAX_NOTE_LENGTH + 50),
          addedAt: '2026-10-09T00:00:00.000Z',
        },
        {ticker: 'BAD TICKER!!', note: 'Ignored invalid symbol'},
      ],
    });

    const result = importWatchlistJson(
      backup,
      localStorage,
      new Date('2026-10-11T00:00:00Z'),
    );

    expect(result).toEqual({added: 1, updated: 1, total: 4});
    const stored = readWatchlist();
    expect(stored.map(item => item.ticker)).toEqual([
      'NKE',
      'MSFT',
      'AAPL',
      'NVDA',
    ]);
    expect(stored.find(i => i.ticker === 'AAPL')?.note).toBe(
      'Keep my existing Apple note.',
    );
    expect(stored.find(i => i.ticker === 'MSFT')?.note).toBe(
      'Imported cloud note.',
    );
    expect(stored.find(i => i.ticker === 'NVDA')?.note).toHaveLength(
      MAX_NOTE_LENGTH,
    );
    expect(stored.find(i => i.ticker === 'NVDA')?.addedAt).toBe(
      '2026-10-09T00:00:00.000Z',
    );
  });

  it('handles empty backup lists cleanly without erasing existing tickers', () => {
    addToWatchlist('AAPL');
    const result = importWatchlistJson(
      JSON.stringify({
        version: 1,
        exportedAt: '2026-10-10T00:00:00Z',
        items: [],
      }),
    );
    expect(result).toEqual({added: 0, updated: 0, total: 1});
    expect(readWatchlist().map(item => item.ticker)).toEqual(['AAPL']);
  });

  it('rejects malformed JSON, wrong shapes, unsupported versions, and all-invalid items', () => {
    expect(() => importWatchlistJson('{not valid json')).toThrow(
      /not valid JSON/i,
    );
    expect(() => importWatchlistJson('[]')).toThrow(
      /does not look like a TickerLens watchlist backup/i,
    );
    expect(() => importWatchlistJson('{}')).toThrow(/missing its list/i);
    expect(() =>
      importWatchlistJson(JSON.stringify({version: 99, items: []})),
    ).toThrow(/not supported/i);
    expect(() =>
      importWatchlistJson(
        JSON.stringify({
          version: 1,
          items: [{ticker: 'not a ticker'}, {ticker: 123}, null],
        }),
      ),
    ).toThrow(/No valid stock tickers/i);
  });
});

describe('watchlist limit', () => {
  /** Twenty distinct valid tickers: AA, AB, ... AT. */
  const FULL = Array.from(
    {length: MAX_WATCHLIST_ITEMS},
    (_, index) => `A${String.fromCharCode(65 + index)}`,
  );

  it('refuses a 21st company and leaves the list unchanged', () => {
    for (const ticker of FULL) {
      addToWatchlist(ticker);
    }
    expect(readWatchlist()).toHaveLength(20);

    const items = addToWatchlist('MSFT');

    expect(items).toHaveLength(20);
    expect(items.some(item => item.ticker === 'MSFT')).toBe(false);
    expect(readWatchlist()).toHaveLength(20);
  });

  it('refuses an import that would pass the limit, importing nothing', () => {
    for (const ticker of FULL.slice(0, 19)) {
      addToWatchlist(ticker);
    }
    const backup = JSON.stringify({
      version: 1,
      items: [
        {ticker: 'MSFT', note: '', addedAt: '2026-01-01T00:00:00Z'},
        {ticker: 'NKE', note: '', addedAt: '2026-01-01T00:00:00Z'},
      ],
    });

    expect(() => importWatchlistJson(backup)).toThrow(/limit is 20/i);
    expect(readWatchlist()).toHaveLength(19);
  });

  it('still fills notes from a backup when the list is full', () => {
    for (const ticker of FULL) {
      addToWatchlist(ticker);
    }
    const result = importWatchlistJson(
      JSON.stringify({
        version: 1,
        items: [{ticker: 'AA', note: 'Watch earnings', addedAt: ''}],
      }),
    );

    expect(result).toMatchObject({added: 0, updated: 1, total: 20});
  });

  it('restores a backup of an older, longer list into an empty watchlist', () => {
    const legacy = [...FULL, 'MSFT', 'NKE'];
    const backup = JSON.stringify({
      version: 1,
      items: legacy.map(ticker => ({ticker, note: '', addedAt: ''})),
    });

    expect(importWatchlistJson(backup)).toMatchObject({added: 22, total: 22});
    expect(readWatchlist()).toHaveLength(22);
    // The restored list is over the limit, so it still cannot grow.
    expect(addRefusal('KO', addToWatchlist('KO'))).toBe('full');
  });

  it('does not report an add the browser refused to store', () => {
    const blocked = {
      ...localStorage,
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    } as unknown as Storage;

    const items = addToWatchlist('MSFT', blocked);

    expect(items).toEqual([]);
    expect(addRefusal('MSFT', items)).toBe('not-saved');
    expect(addRefusalMessage('not-saved', items)).toBe(
      WATCHLIST_NOT_SAVED_MESSAGE,
    );
  });

  it('refuses an import the browser would not store', () => {
    const blocked = {
      ...localStorage,
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    } as unknown as Storage;

    expect(() =>
      importWatchlistJson(
        JSON.stringify({version: 1, items: [{ticker: 'MSFT'}]}),
        blocked,
      ),
    ).toThrow(/could not be saved/i);
  });

  it('drops the full notice once the list has room again', () => {
    for (const ticker of FULL) {
      addToWatchlist(ticker);
    }
    const refusal = addRefusal('MSFT', addToWatchlist('MSFT'));
    expect(refusal).toBe('full');
    expect(addRefusalMessage(refusal, readWatchlist())).toBe(
      WATCHLIST_FULL_MESSAGE,
    );

    const afterRemoval = removeFromWatchlist('AA');

    expect(addRefusalMessage(refusal, afterRemoval)).toBe('');
  });
});
