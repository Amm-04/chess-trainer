import { describe, expect, test } from 'vitest';
import { Chess } from 'chess.js';
import { analyzeGame } from '../../src/analysis/analyzeGame';
import { ANALYSIS_VERSION } from '../../src/analysis/types';
import type { Eval, EngineLine, GameAnalysis } from '../../src/analysis/types';
import { START_FEN, uciToSquares } from '../../src/chess/notation';
import { EngineError } from '../../src/engine/engine';
import type { Engine } from '../../src/engine/engine';
import { FakeEngine } from '../fixtures/fakeEngine';

// 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#
const SCHOLAR = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'];
// Engine's top move and White-POV eval for positions 0..6 (position 7 is checkmate).
const BEST: { uci: string; eval: Eval }[] = [
  { uci: 'e2e4', eval: { cp: 20 } },
  { uci: 'e7e5', eval: { cp: 20 } },
  { uci: 'f1c4', eval: { cp: 25 } },
  { uci: 'b8c6', eval: { cp: 25 } },
  { uci: 'd1h5', eval: { cp: 30 } },
  { uci: 'g7g6', eval: { cp: -30 } },
  { uci: 'h5f7', eval: { mate: 1 } },
];

function fixture() {
  const chess = new Chess(START_FEN);
  const fens = [chess.fen()];
  for (const san of SCHOLAR) { chess.move(san); fens.push(chess.fen()); }
  const map = new Map<string, EngineLine[]>();
  BEST.forEach((b, i) => {
    // verify the handwritten line is legal from its FEN
    expect(() => new Chess(fens[i]).move(uciToSquares(b.uci))).not.toThrow();
    map.set(fens[i], [{ multipv: 1, depth: 10, eval: b.eval, pv: [b.uci] }]);
  });
  return { fens, fake: new FakeEngine(map) };
}

describe('analyzeGame', () => {
  test('scholar mate game: final mate position not sent to engine; last move best', async () => {
    const { fens, fake } = fixture();
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' }, fake, { depth: 10 });
    expect(fake.calls.map(c => c.fen)).not.toContain(fens[7]);
    expect(fake.calls).toHaveLength(7);
    expect(a.moves).toHaveLength(7);
    expect(a.moves[5].label).toBe('blunder');
    expect(a.moves[5].san).toBe('Nf6');
    expect(a.moves[5].evalAfter).toEqual({ mate: 1 });
    expect(a.moves[6].label).toBe('best');
    expect(a.moves[6].evalAfter).toEqual({ mate: 0, matedSide: 'b' });
    expect(a.moves[6].replyLine).toBeUndefined();
    expect(a.moves[5].replyLine?.pv).toEqual(['h5f7']);
    expect(a.moves[5].uci).toBe('g8f6');
    expect(a.complete).toBe(true);
    expect(a.version).toBe(ANALYSIS_VERSION);
    expect(a.depth).toBe(10);
    expect(a.userColor).toBe('b');
  });

  test('multipv 3 only on user turns', async () => {
    const { fens, fake } = fixture();
    await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' }, fake, { depth: 10 });
    fake.calls.forEach((c, i) => {
      expect(c.fen).toBe(fens[i]);
      expect(c.opts.depth).toBe(10);
      expect(c.opts.multiPV).toBe(i % 2 === 1 ? 3 : 1);
    });
    const { fake: fake2 } = fixture();
    await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: null }, fake2, { depth: 10 });
    expect(fake2.calls.every(c => c.opts.multiPV === 3)).toBe(true);
  });

  test('abort mid-game yields partial progress then AbortError', async () => {
    const { fake } = fixture();
    const ctrl = new AbortController();
    const seen: { a: GameAnalysis; done: number; total: number }[] = [];
    const p = analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'w' }, fake, {
      depth: 10, signal: ctrl.signal,
      onProgress: (a, done, total) => {
        seen.push({ a, done, total });
        if (done === 3) ctrl.abort();
      },
    });
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(seen.map(s => s.done)).toEqual([1, 2, 3, 3]);
    expect(seen.every(s => s.total === 8)).toBe(true);
    expect(seen[2].a.moves).toHaveLength(2);
    expect(seen[2].a.complete).toBe(false);
    expect(seen[3].a.complete).toBe(false);
    expect(fake.calls).toHaveLength(3);
  });

  test('EngineError propagates unchanged', async () => {
    const err = new EngineError('boom');
    const engine = { analyse: () => Promise.reject(err) } as unknown as Engine;
    await expect(analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'w' }, engine, { depth: 10 }))
      .rejects.toBe(err);
  });

  test('counts and accuracy filled per color', async () => {
    const { fake } = fixture();
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' }, fake, { depth: 10 });
    expect(a.counts.w).toEqual({ best: 4, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 });
    expect(a.counts.b).toEqual({ best: 2, good: 0, inaccuracy: 0, mistake: 0, blunder: 1 });
    expect(a.accuracy.w).toBeGreaterThan(90);
    expect(a.accuracy.b).toBeLessThan(a.accuracy.w);
  });

  test('stalemate is terminal with cp 0 and not sent to engine', async () => {
    // Black king h8 stalemated after Qg6 (white Kf7... use a simple known stalemate in one)
    const startFen = '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1';
    const probe = new Chess(startFen); probe.move('Qg6');
    expect(probe.isStalemate()).toBe(true);
    const map = new Map<string, EngineLine[]>([[startFen,
      [{ multipv: 1, depth: 10, eval: { cp: 900 }, pv: ['g1g6'] }]]]);
    const fake = new FakeEngine(map);
    const a = await analyzeGame({ gameId: 's', startFen, sanMoves: ['Qg6'], userColor: 'w' }, fake, { depth: 10 });
    expect(fake.calls).toHaveLength(1);
    expect(a.moves[0].evalAfter).toEqual({ cp: 0 });
    expect(a.moves[0].label).toBe('best');
  });

  test('explainer is called only for inaccuracy/mistake/blunder', async () => {
    const { fake } = fixture();
    const labels: string[] = [];
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' }, fake, {
      depth: 10,
      explainer: m => { labels.push(m.label); return { motif: 'positional', cost: 'c', why: 'w', better: 'b', arrows: [] }; },
    });
    expect(labels).toEqual(['blunder']);
    expect(a.moves[5].explanation?.cost).toBe('c');
    expect(a.moves[0].explanation).toBeUndefined();
  });

  test('explanations appear in mid-game snapshots and explainer runs once per explained move', async () => {
    const { fake } = fixture();
    let calls = 0;
    const snaps: GameAnalysis[] = [];
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' }, fake, {
      depth: 10,
      explainer: () => { calls++; return { motif: 'positional', cost: 'c', why: 'w', better: 'b', arrows: [] }; },
      onProgress: p => snaps.push(p),
    });
    // snapshot after position 6 is analysed holds moves 0..5, including the Nf6 blunder
    const mid = snaps[6];
    expect(mid.complete).toBe(false);
    expect(mid.moves[5].label).toBe('blunder');
    expect(mid.moves[5].explanation?.cost).toBe('c');
    expect(a.moves[5].explanation?.cost).toBe('c');
    expect(calls).toBe(1);
  });

  test('missing a free queen is flagged as a missed win (material gain of best line)', async () => {
    // White Rd1 can take the undefended queen on d5; White plays Kb1 instead.
    const startFen = 'k7/8/8/3q4/8/8/8/K2R4 w - - 0 1';
    const probe = new Chess(startFen); probe.move('Kb1');
    const map = new Map<string, EngineLine[]>([
      [startFen, [{ multipv: 1, depth: 10, eval: { cp: 900 }, pv: ['d1d5', 'a8b7'] }]],
      [probe.fen(), [{ multipv: 1, depth: 10, eval: { cp: -500 }, pv: ['d5d1'] }]],
    ]);
    const a = await analyzeGame({ gameId: 'm', startFen, sanMoves: ['Kb1'], userColor: 'w' }, new FakeEngine(map), { depth: 10 });
    expect(a.moves[0].missedWin).toBe(true);
  });

  test('recapturing after an exchange is not a missed win (played or skipped)', async () => {
    // Black has just played ...Nxe5 (taking a White knight); White's Nxe5 wins the knight back.
    const startFen = 'k7/8/8/4n3/8/5N2/8/K7 w - - 0 1';
    const recaptured = new Chess(startFen); recaptured.move('Nxe5');
    const map = new Map<string, EngineLine[]>([
      [startFen, [{ multipv: 1, depth: 10, eval: { cp: 10 }, pv: ['f3e5', 'a8b7'] }]],
      [recaptured.fen(), [{ multipv: 1, depth: 10, eval: { cp: 10 }, pv: ['a8b7'] }]],
    ]);
    const a = await analyzeGame({ gameId: 'r', startFen, sanMoves: ['Nxe5'], userColor: 'w' }, new FakeEngine(map), { depth: 10 });
    expect(a.moves[0].label).toBe('best');
    expect(a.moves[0].missedWin).toBe(false);

    // Skipping the recapture loses a knight, but the best line was only ever equal: not a "win".
    const skipped = new Chess(startFen); skipped.move('Kb1');
    map.set(skipped.fen(), [{ multipv: 1, depth: 10, eval: { cp: -300 }, pv: ['e5d3'] }]);
    const b = await analyzeGame({ gameId: 's', startFen, sanMoves: ['Kb1'], userColor: 'w' }, new FakeEngine(map), { depth: 10 });
    expect(b.moves[0].label).toBe('blunder');
    expect(b.moves[0].missedWin).toBe(false);
  });

  test('non-terminal position with no engine lines throws EngineError', async () => {
    const engine = { analyse: async () => [] } as unknown as Engine;
    await expect(analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'w' }, engine, { depth: 10 }))
      .rejects.toMatchObject({ name: 'EngineError', message: 'The chess engine returned no analysis.' });
  });
});
