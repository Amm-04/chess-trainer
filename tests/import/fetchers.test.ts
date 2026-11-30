import { describe, expect, test } from 'vitest';
import { FetchError, fetchChessComPgn, fetchLichessPgn } from '../../src/import/fetchers';
import { splitPgn } from '../../src/import/pgn';

const res = (status: number, body: unknown = '') =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const status = (s: number) => (async () => res(s)) as unknown as typeof fetch;

const game = (tag: string) => `[Event "${tag}"]\n[White "a"]\n[Black "b"]\n[Result "1-0"]\n\n1. e4 e5 1-0`;

function archiveFetch(requested: string[], months: Record<string, unknown[]>) {
  return (async (url: string) => {
    requested.push(url);
    if (url.endsWith('/games/archives')) {
      return res(200, { archives: Object.keys(months).map(m => `https://api.chess.com/pub/player/x/games/${m}`) });
    }
    const key = Object.keys(months).find(m => url.endsWith(m))!;
    return res(200, { games: months[key] });
  }) as unknown as typeof fetch;
}
const g = (tag: string, rules = 'chess') => ({ pgn: game(tag), rules });

describe('fetchLichessPgn', () => {
  test('requests the games endpoint with PGN accept header', async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    const f = (async (url: string, init?: RequestInit) => {
      seen = { url, init };
      return res(200, game('L1'));
    }) as unknown as typeof fetch;
    const pgn = await fetchLichessPgn(' Some User ', 10, f);
    expect(pgn).toContain('L1');
    expect(seen!.url).toBe('https://lichess.org/api/games/user/Some%20User?max=10&clocks=false&evals=false&opening=false');
    expect(new Headers(seen!.init!.headers).get('Accept')).toBe('application/x-chess-pgn');
  });
  test('404 → not-found', async () => {
    await expect(fetchLichessPgn('nobody', 30, status(404))).rejects.toMatchObject({
      kind: 'not-found', message: 'No Lichess user named "nobody".',
    });
  });
  test('429 → rate-limited', async () => {
    await expect(fetchLichessPgn('x', 30, status(429))).rejects.toMatchObject({
      kind: 'rate-limited', message: 'Lichess is rate-limiting requests — wait a minute and try again.',
    });
  });
  test('500 → network', async () => {
    await expect(fetchLichessPgn('x', 30, status(500))).rejects.toMatchObject({
      kind: 'network', message: "Couldn't reach Lichess. Check your connection.",
    });
  });
  test('fetch throws TypeError → network', async () => {
    const f = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(fetchLichessPgn('x', 30, f)).rejects.toMatchObject({ kind: 'network' });
  });
  test('empty body → empty', async () => {
    const f = (async () => res(200, '  \n')) as unknown as typeof fetch;
    await expect(fetchLichessPgn('x', 30, f)).rejects.toMatchObject({
      kind: 'empty', message: 'No games found for "x".',
    });
  });
  test('blank username → not-found without fetching', async () => {
    let called = false;
    const f = (async () => { called = true; return res(200, 'x'); }) as unknown as typeof fetch;
    const err = await fetchLichessPgn('  ', 30, f).catch(e => e);
    expect(err).toBeInstanceOf(FetchError);
    expect(err).toMatchObject({ name: 'FetchError', kind: 'not-found', message: 'Enter a username first.' });
    expect(called).toBe(false);
  });
});

describe('fetchChessComPgn', () => {
  test('walks newest archive first and caps games', async () => {
    const requested: string[] = [];
    const f = archiveFetch(requested, {
      '2026/10': [g('o1'), g('o2')],
      '2026/11': [g('n1'), g('n2')],
    });
    const pgn = await fetchChessComPgn('X', 3, f);
    expect(requested[0]).toBe('https://api.chess.com/pub/player/x/games/archives');
    expect(requested[1]).toMatch(/2026\/11$/);
    const games = splitPgn(pgn);
    expect(games).toHaveLength(3);
    expect(games.map(x => /Event "(\w+)"/.exec(x)![1])).toEqual(['n2', 'n1', 'o2']);
  });
  test('looks at no more than 2 months and skips non-chess variants', async () => {
    const requested: string[] = [];
    const f = archiveFetch(requested, {
      '2026/09': [g('a')], '2026/10': [g('b', 'chess960')], '2026/11': [g('c')],
    });
    const games = splitPgn(await fetchChessComPgn('x', 50, f));
    expect(games).toHaveLength(1);
    expect(requested).toHaveLength(3); // archives list + 2 months
  });
  test('404 on archives → not-found', async () => {
    await expect(fetchChessComPgn('Nobody', 50, status(404))).rejects.toMatchObject({
      kind: 'not-found', message: 'No Chess.com user named "Nobody".',
    });
  });
  test('429 → rate-limited, 500 → network', async () => {
    await expect(fetchChessComPgn('x', 50, status(429))).rejects.toMatchObject({ kind: 'rate-limited' });
    await expect(fetchChessComPgn('x', 50, status(500))).rejects.toMatchObject({
      kind: 'network', message: "Couldn't reach Chess.com. Check your connection.",
    });
  });
  test('fetch throws → network', async () => {
    const f = (async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    await expect(fetchChessComPgn('x', 50, f)).rejects.toMatchObject({ kind: 'network' });
  });
  test('empty archives → empty', async () => {
    const f = (async () => res(200, { archives: [] })) as unknown as typeof fetch;
    await expect(fetchChessComPgn('x', 50, f)).rejects.toMatchObject({
      kind: 'empty', message: 'No games found for "x".',
    });
  });
});
