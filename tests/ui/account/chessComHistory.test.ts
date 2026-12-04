import { describe, expect, it } from 'vitest';
import type { GameFacts } from '../../../src/analytics/facts';
import { chessComClass, chessComHistory } from '../../../src/ui/account/RatingChart';

const fact = (id: string, over: Partial<GameFacts> = {}): GameFacts => ({
  id, site: 'chess.com', date: '2026-11-01', timeClass: 'unknown', side: 'w', outcome: 'win', userElo: 1500,
  opponent: 'bob', vsComputer: false, opening: null, end: 'resignation', analysed: false, ...over,
});

describe("Chess.com's own time classes", () => {
  it('uses base + 40 × increment: under 180 s bullet, under 600 s blitz, otherwise rapid', () => {
    expect(chessComClass('60')).toBe('bullet');
    expect(chessComClass('120+1')).toBe('bullet');
    expect(chessComClass('180')).toBe('blitz');
    expect(chessComClass('300+5')).toBe('blitz'); // 5|5 = 500 s
    expect(chessComClass('480')).toBe('blitz'); // 8|0: blitz on Chess.com
    expect(chessComClass('600')).toBe('rapid'); // 10|0
    expect(chessComClass('1800')).toBe('rapid'); // 30|0: Chess.com has no classical
  });

  it('excludes daily, unlimited and unreadable controls', () => {
    expect(chessComClass('1/86400')).toBeNull();
    expect(chessComClass('-')).toBeNull();
    expect(chessComClass(undefined)).toBeNull();
  });
});

describe('chessComHistory', () => {
  it("puts each dated, rated game in Chess.com's class, oldest first", () => {
    const tc: Record<string, string> = { a: '300+5', b: '600', c: '1800', d: '1/86400', e: '600', f: '600', g: '600' };
    const h = chessComHistory([
      fact('b', { date: '2026-11-02', userElo: 1400 }),
      fact('a', { userElo: 1450 }),
      fact('c', { date: '2026-11-03', userElo: 1420 }),
      fact('d'),
      fact('e', { date: null }),
      fact('f', { vsComputer: true }),
      fact('g', { site: 'lichess' }),
    ], id => tc[id]);
    expect(h.blitz?.map(p => p.id)).toEqual(['a']);
    expect(h.rapid?.map(p => [p.id, p.y])).toEqual([['b', 1400], ['c', 1420]]);
    expect(h.bullet).toBeUndefined();
    expect(h.daily).toBeUndefined();
  });
});
