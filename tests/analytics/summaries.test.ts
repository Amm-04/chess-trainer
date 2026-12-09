import { describe, expect, it } from 'vitest';
import type { GameFacts } from '../../src/analytics/facts';
import { applyFilter, summarize } from '../../src/analytics/summaries';

let n = 0;
function fact(over: Partial<GameFacts> = {}): GameFacts {
  n++;
  return {
    id: `g${String(n).padStart(3, '0')}`, site: 'lichess', date: '2026-11-01', timeClass: 'blitz',
    side: 'w', outcome: 'win', opponent: 'bob', vsComputer: false, opening: null, end: 'resignation',
    analysed: false, ...over,
  };
}
const zero = { inaccuracy: 0, mistake: 0, blunder: 0 };

describe('summarize', () => {
  it('excludes unknown-side games and counts them', () => {
    const s = summarize([fact(), fact({ outcome: 'loss', side: 'b' }), fact({ side: null, outcome: null })]);
    expect(s.total).toBe(3);
    expect(s.unknownSide).toBe(1);
    expect(s.results).toEqual({ win: 1, loss: 1, draw: 0 });
    expect(s.results.win + s.results.loss + s.results.draw).toBe(2);
    expect(s.byColor).toEqual({ w: { win: 1, loss: 0, draw: 0 }, b: { win: 0, loss: 1, draw: 0 } });
  });

  it('breaks results down by time class', () => {
    const s = summarize([fact(), fact({ timeClass: 'rapid', outcome: 'draw' }), fact({ outcome: 'loss' })]);
    expect(s.byTimeClass).toEqual({ blitz: { win: 1, loss: 1, draw: 0 }, rapid: { win: 0, loss: 0, draw: 1 } });
  });

  it('current streak is the run ending at the most recent game', () => {
    const s = summarize([
      fact({ date: '2026-11-01', outcome: 'loss' }),
      fact({ date: '2026-11-04', outcome: 'win' }),
      fact({ date: '2026-11-02', outcome: 'win' }),
      fact({ date: '2026-11-03', outcome: 'win' }),
    ]);
    expect(s.streaks.current).toEqual({ kind: 'win', length: 3 });
    expect(s.streaks.bestWin).toBe(3);
  });

  it('streaks break date ties by id, skip undecided games and leave undated games out', () => {
    const s = summarize([
      fact({ id: 'b', date: '2026-11-05', outcome: 'loss' }),
      fact({ id: 'a', date: '2026-11-05', outcome: 'win' }),
      fact({ id: 'c', date: '2026-11-04', outcome: 'win' }),
      fact({ id: 'd', date: '2026-11-02', outcome: 'loss' }),
      fact({ id: 'e', date: '2026-11-06', outcome: null }),
      fact({ id: 'f', date: null, outcome: 'draw' }),
    ]);
    expect(s.streaks.current).toEqual({ kind: 'loss', length: 1 });
    expect(s.streaks.bestWin).toBe(2);
  });

  it('undated games never count towards the best win streak', () => {
    const s = summarize([
      fact({ date: '2026-11-01', outcome: 'win' }),
      fact({ date: null, outcome: 'win' }),
      fact({ date: null, outcome: 'win' }),
    ]);
    expect(s.streaks).toEqual({ current: { kind: 'win', length: 1 }, bestWin: 1 });
  });

  it('only undated games: no streak at all', () => {
    expect(summarize([fact({ date: null })]).streaks).toEqual({ current: null, bestWin: 0 });
  });

  it('wins, draws, losses, undecided and unknown side add up to the total', () => {
    const s = summarize([
      fact(), fact({ outcome: 'loss' }), fact({ outcome: 'draw' }),
      fact({ outcome: null }), fact({ outcome: null, side: 'b' }), fact({ side: null, outcome: null }),
    ]);
    expect(s.undecided).toBe(2);
    expect(s.results.win + s.results.draw + s.results.loss + s.undecided + s.unknownSide).toBe(s.total);
    expect(s.total).toBe(6);
  });

  it('no decided games: no current streak', () => {
    expect(summarize([]).streaks).toEqual({ current: null, bestWin: 0 });
  });

  it('bands opponents by rating difference with the listed edges', () => {
    const s = summarize([
      fact({ userElo: 1500, oppElo: 1299 }),             // -201 <-200
      fact({ userElo: 1500, oppElo: 1300 }),             // -200 -200..-100
      fact({ userElo: 1500, oppElo: 1400, outcome: 'loss' }), // -100 -100..0
      fact({ userElo: 1500, oppElo: 1500, outcome: 'draw' }), // 0 0..100
      fact({ userElo: 1500, oppElo: 1700 }),             // 200 100..200
      fact({ userElo: 1500, oppElo: 1701 }),             // 201 >200
      fact({ userElo: 1500 }),                           // missing opp Elo: excluded
    ]);
    expect(s.byOppRating).toEqual([
      { band: '<-200', win: 1, loss: 0, draw: 0 },
      { band: '-200..-100', win: 1, loss: 0, draw: 0 },
      { band: '-100..0', win: 0, loss: 1, draw: 0 },
      { band: '0..100', win: 0, loss: 0, draw: 1 },
      { band: '100..200', win: 1, loss: 0, draw: 0 },
      { band: '>200', win: 1, loss: 0, draw: 0 },
    ]);
    expect(s.results.win).toBe(5);
  });

  it('counts endings over every game', () => {
    const s = summarize([fact({ end: 'timeout' }), fact({ end: 'timeout', side: null, outcome: null }), fact({ end: 'checkmate' })]);
    expect(s.endings.timeout).toBe(2);
    expect(s.endings.checkmate).toBe(1);
    expect(s.endings.resignation).toBe(0);
  });

  it('accuracy trend: analysed games with a date, oldest first', () => {
    const s = summarize([
      fact({ id: 'x', date: '2026-11-05', analysed: true, accuracy: 80 }),
      fact({ id: 'y', date: '2026-11-02', analysed: true, accuracy: 70 }),
      fact({ id: 'z', date: null, analysed: true, accuracy: 60 }),
      fact({ id: 'w', date: '2026-11-01', siteAccuracy: 99 }),
    ]);
    expect(s.accuracyTrend).toEqual([
      { date: '2026-11-02', accuracy: 70, id: 'y' },
      { date: '2026-11-05', accuracy: 80, id: 'x' },
    ]);
  });

  it('opening family grouping merges variations, per side, sorted by games', () => {
    const s = summarize([
      fact({ opening: { eco: 'B90', name: 'Sicilian Defense: Najdorf Variation' }, side: 'b', analysed: true, accuracy: 80 }),
      fact({ opening: { eco: 'B70', name: 'Sicilian Defense: Dragon Variation' }, side: 'b', outcome: 'loss' }),
      fact({ opening: { eco: 'B70', name: 'Sicilian Defense: Dragon Variation' }, side: 'b', outcome: null }),
      fact({ opening: { eco: 'B20', name: 'Sicilian Defense' }, side: 'b', outcome: 'draw', analysed: true, accuracy: 70 }),
      fact({ opening: { eco: 'B90', name: 'Sicilian Defense: Najdorf Variation' }, side: 'w' }),
      fact({ opening: { eco: 'C60', name: 'Ruy Lopez' }, side: null, outcome: null }),
    ]);
    expect(s.openings).toEqual([
      { side: 'b', eco: 'B20', name: 'Sicilian Defense', games: 4, win: 1, draw: 1, loss: 1, undecided: 1, analysed: 2, avgAccuracy: 75 },
      { side: 'w', eco: 'B90', name: 'Sicilian Defense', games: 1, win: 1, draw: 0, loss: 0, undecided: 0, analysed: 0 },
    ]);
  });

  it('mistakes: per analysed game, by phase, motifs with examples', () => {
    const s = summarize([
      fact({
        id: 'm1', analysed: true, accuracy: 70,
        labels: { best: 10, good: 5, inaccuracy: 2, mistake: 1, blunder: 1 },
        errorsByPhase: { opening: { inaccuracy: 1, mistake: 0, blunder: 0 }, middlegame: { inaccuracy: 1, mistake: 1, blunder: 1 }, endgame: zero },
        motifs: { 'hung-piece': 1, fork: 1 }, examples: [{ motif: 'hung-piece', ply: 21 }, { motif: 'fork', ply: 15 }],
      }),
      fact({
        id: 'm2', analysed: true, accuracy: 90,
        labels: { best: 12, good: 3, inaccuracy: 0, mistake: 1, blunder: 0 },
        errorsByPhase: { opening: zero, middlegame: zero, endgame: { inaccuracy: 0, mistake: 1, blunder: 0 } },
        motifs: { 'hung-piece': 1 }, examples: [{ motif: 'hung-piece', ply: 50 }],
      }),
      fact({ id: 'm3' }),
    ]);
    expect(s.analysed).toBe(2);
    expect(s.mistakes.perGame).toEqual({ inaccuracy: 1, mistake: 1, blunder: 0.5 });
    expect(s.mistakes.byPhase).toEqual({
      opening: { inaccuracy: 1, mistake: 0, blunder: 0 },
      middlegame: { inaccuracy: 1, mistake: 1, blunder: 1 },
      endgame: { inaccuracy: 0, mistake: 1, blunder: 0 },
    });
    expect(s.mistakes.motifs).toEqual([
      { motif: 'hung-piece', count: 2, examples: [{ gameId: 'm1', ply: 21 }, { gameId: 'm2', ply: 50 }] },
      { motif: 'fork', count: 1, examples: [{ gameId: 'm1', ply: 15 }] },
    ]);
  });

  it('caps motif examples at 5 per motif, most recent first, undated last', () => {
    const ex = (id: string, date: string | null) => fact({
      id, date, analysed: true, motifs: { fork: 1 }, examples: [{ motif: 'fork', ply: 9 }],
    });
    const s = summarize([
      ex('u', null), ex('a', '2026-01-01'), ex('b', '2026-03-01'), ex('c', '2026-02-01'),
      ex('d', '2026-05-01'), ex('e', '2026-04-01'), ex('f', '2026-06-01'),
    ]);
    const fork = s.mistakes.motifs.find(m => m.motif === 'fork')!;
    expect(fork.count).toBe(7);
    expect(fork.examples.map(e => e.gameId)).toEqual(['f', 'd', 'e', 'b', 'c']);
    const s2 = summarize([ex('u', null), ex('a', '2026-01-01')]);
    expect(s2.mistakes.motifs[0].examples.map(e => e.gameId)).toEqual(['a', 'u']);
  });

  it('analysed games of unknown side are not counted as analysed', () => {
    const s = summarize([fact({ side: null, outcome: null, analysed: true })]);
    expect(s.analysed).toBe(0);
    expect(s.mistakes.perGame).toEqual(zero);
  });
});

describe('applyFilter', () => {
  const facts = [
    fact({ id: 'a', site: 'lichess', timeClass: 'blitz', date: '2026-10-01' }),
    fact({ id: 'b', site: 'chess.com', timeClass: 'rapid', date: '2026-11-01' }),
    fact({ id: 'c', site: 'other', vsComputer: true, date: '2026-11-15' }),
    fact({ id: 'd', site: 'lichess', date: null }),
  ];
  const ids = (f: GameFacts[]) => f.map(x => x.id);

  it('includeComputer false drops games vs the computer', () => {
    expect(ids(applyFilter(facts, { includeComputer: false }))).toEqual(['a', 'b', 'd']);
    expect(ids(applyFilter(facts, { includeComputer: true }))).toEqual(['a', 'b', 'c', 'd']);
  });
  it('filters by site and time class', () => {
    expect(ids(applyFilter(facts, { includeComputer: true, site: 'lichess' }))).toEqual(['a', 'd']);
    expect(ids(applyFilter(facts, { includeComputer: true, timeClass: 'rapid' }))).toEqual(['b']);
  });
  it('date range is inclusive and drops undated games', () => {
    expect(ids(applyFilter(facts, { includeComputer: true, from: '2026-11-01', to: '2026-11-15' }))).toEqual(['b', 'c']);
    expect(ids(applyFilter(facts, { includeComputer: true, to: '2026-10-01' }))).toEqual(['a']);
  });
});

describe('applyFilter and training games', () => {
  it('drops training games even with games vs the computer included', () => {
    const f = [fact({ id: 'p', vsComputer: true }), fact({ id: 't', vsComputer: true, training: true })];
    expect(applyFilter(f, { includeComputer: true }).map(x => x.id)).toEqual(['p']);
  });
});
