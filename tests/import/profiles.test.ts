import { describe, expect, it } from 'vitest';
import {
  parseLichessUser, parseLichessHistory, parseChessComProfile, fetchLichessProfile, fetchChessComProfile,
} from '../../src/import/profiles';
import { FetchError } from '../../src/import/fetchers';

const lichessUser = {
  id: 'alice', username: 'Alice', url: 'https://lichess.org/@/Alice', profile: { country: 'PK' },
  perfs: {
    bullet: { games: 0, rating: 1500, rd: 200, prog: 0, prov: true },
    blitz: { games: 120, rating: 1650, rd: 60, prog: 5 },
    rapid: { games: 30, rating: 1580, rd: 110, prog: -3, prov: true },
    correspondence: { games: 4, rating: 1400, rd: 90, prog: 0 },
    puzzle: { games: 300, rating: 1900, rd: 70, prog: 12 },
  },
  count: { win: 80, loss: 60, draw: 10 },
};
const lichessHistory = [
  { name: 'Bullet', points: [] },
  { name: 'Blitz', points: [[2025, 0, 15, 1500], [2025, 1, 2, 1520]] },
  { name: 'Correspondence', points: [[2024, 11, 31, 1400]] },
  { name: 'Puzzles', points: [[2025, 5, 1, 1800]] },
  { name: 'Crazyhouse', points: [[2025, 0, 1, 1200]] },
];
const ccPlayer = {
  username: 'bob', url: 'https://www.chess.com/member/bob', avatar: 'https://images.chesscomfiles.com/bob.png',
  country: 'https://api.chess.com/pub/country/PK',
};
const ccStats = {
  chess_bullet: { last: { rating: 1200, date: 1 }, best: { rating: 1300 }, record: { win: 10, loss: 5, draw: 1 } },
  chess_blitz: { last: { rating: 1400, date: 1 }, record: { win: 20, loss: 15, draw: 2 } },
  chess_rapid: { last: { rating: 1500, date: 1 }, best: { rating: 1550 }, record: { win: 0, loss: 0, draw: 0 } },
  chess_daily: { last: { rating: 1350, date: 1 }, record: { win: 3, loss: 2, draw: 1 } },
  tactics: { highest: { rating: 2000 } },
};

describe('parseLichessUser', () => {
  const p = parseLichessUser(lichessUser, 42);
  it('maps perfs and skips 0-game perfs', () => {
    expect(p.ratings.map(r => r.cls)).toEqual(['blitz', 'rapid', 'daily', 'puzzle']);
    expect(p.ratings.find(r => r.cls === 'rapid')).toMatchObject({ rating: 1580, games: 30, provisional: true });
    expect(p.ratings.find(r => r.cls === 'blitz')?.provisional).toBeUndefined();
  });
  it('keeps identity fields', () => {
    expect(p).toMatchObject({ site: 'lichess', username: 'Alice', country: 'PK', fetchedAt: 42, record: { win: 80, loss: 60, draw: 10 } });
  });
  it('tolerates junk', () => {
    expect(parseLichessUser({}, 1).ratings).toEqual([]);
  });
});

describe('parseLichessHistory', () => {
  const h = parseLichessHistory(lichessHistory);
  it('converts points to ISO dates with 0-based months', () => {
    expect(h.blitz).toEqual([{ date: '2025-01-15', rating: 1500 }, { date: '2025-02-02', rating: 1520 }]);
  });
  it('maps Correspondence to daily and Puzzles to puzzle, drops variants and empties', () => {
    expect(h.daily).toEqual([{ date: '2024-12-31', rating: 1400 }]);
    expect(h.puzzle).toHaveLength(1);
    expect(h.bullet).toBeUndefined();
    expect(Object.keys(h)).toHaveLength(3);
  });
  it('tolerates non-arrays', () => { expect(parseLichessHistory(null)).toEqual({}); });
});

describe('parseChessComProfile', () => {
  const p = parseChessComProfile(ccPlayer, ccStats, 7);
  it('maps stats, best, puzzle and skips empty rapid', () => {
    expect(p.ratings.map(r => r.cls)).toEqual(['bullet', 'blitz', 'daily', 'puzzle']);
    expect(p.ratings[0]).toMatchObject({ rating: 1200, best: 1300, games: 16 });
    expect(p.ratings[3]).toMatchObject({ cls: 'puzzle', rating: 2000 });
  });
  it('sums records, takes country code and avatar', () => {
    expect(p.record).toEqual({ win: 33, loss: 22, draw: 4 });
    expect(p).toMatchObject({ site: 'chess.com', country: 'PK', avatarUrl: ccPlayer.avatar, url: ccPlayer.url, fetchedAt: 7 });
  });
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('fetchers', () => {
  it('fetches lichess user then history sequentially', async () => {
    const urls: string[] = [];
    const f = (async (u: string) => { urls.push(u); return json(u.endsWith('rating-history') ? lichessHistory : lichessUser); }) as unknown as typeof fetch;
    const r = await fetchLichessProfile('Alice', f);
    expect(urls).toEqual(['https://lichess.org/api/user/Alice', 'https://lichess.org/api/user/Alice/rating-history']);
    expect(r.profile.ratings.length).toBe(4);
    expect(r.history.blitz).toHaveLength(2);
  });
  it('fetches chess.com player then stats', async () => {
    const urls: string[] = [];
    const f = (async (u: string) => { urls.push(u); return json(u.endsWith('/stats') ? ccStats : ccPlayer); }) as unknown as typeof fetch;
    const p = await fetchChessComProfile('Bob', f);
    expect(urls).toEqual(['https://api.chess.com/pub/player/bob', 'https://api.chess.com/pub/player/bob/stats']);
    expect(p.username).toBe('bob');
  });
  it('rejects unrecognised 200 responses as not-found', async () => {
    const f = (async () => json({})) as unknown as typeof fetch;
    await expect(fetchChessComProfile('x', f)).rejects.toMatchObject({ kind: 'not-found' });
    await expect(fetchLichessProfile('x', f)).rejects.toMatchObject({ kind: 'not-found' });
  });
  it('maps 404 to not-found', async () => {
    const f = (async () => json({}, 404)) as unknown as typeof fetch;
    await expect(fetchChessComProfile('nobody', f)).rejects.toMatchObject({ kind: 'not-found' });
    await expect(fetchLichessProfile('nobody', f)).rejects.toBeInstanceOf(FetchError);
  });
});
