import { Chess } from 'chess.js';
import { describe, expect, test } from 'vitest';
import { LEVELS, pickEngineMove, type LevelNumber } from '../../src/engine/levels';
import type { EngineLine } from '../../src/analysis/types';

const START = new Chess().fen();
const line = (multipv: number, uci: string): EngineLine => ({ multipv, depth: 10, eval: { cp: 0 }, pv: [uci] });
const lines = [line(1, 'e2e4'), line(2, 'd2d4'), line(3, 'g1f3')];
const legal = (uci: string, fen = START) => new Chess(fen).moves({ verbose: true })
  .some(m => m.from + m.to + (m.promotion ?? '') === uci);

describe('levels', () => {
  test('levels are monotonic', () => {
    for (let l = 2; l <= 10; l++) {
      const a = LEVELS[l as LevelNumber], b = LEVELS[(l - 1) as LevelNumber];
      expect(a.skill).toBeGreaterThanOrEqual(b.skill);
      expect(a.depth).toBeGreaterThanOrEqual(b.depth);
      expect(a.randomMoveChance).toBeLessThanOrEqual(b.randomMoveChance);
    }
  });
  test('random move path returns a legal move', () => {
    expect(legal(pickEngineMove(START, lines, LEVELS[1], () => 0))).toBe(true);
  });
  test('random path includes promotion suffix', () => {
    const fen = '8/4P3/8/8/8/8/8/k6K w - - 0 1';
    const m = pickEngineMove(fen, lines, { ...LEVELS[1], randomMoveChance: 1 }, () => 0.5);
    expect(legal(m, fen)).toBe(true);
  });
  test('level 10 always top line', () => {
    expect(pickEngineMove(START, lines, LEVELS[10], () => 0.99)).toBe('e2e4');
  });
  test('weighted multiPV path uses 1/rank weights over available lines', () => {
    const lvl = { skill: 0, depth: 1, multiPV: 3, randomMoveChance: 0 };
    // total weight 1+1/2+1/3 = 1.833; rand 0.5 -> 0.917 -> first; 0.6 -> 1.1 -> second; 0.95 -> 1.74 -> third
    expect(pickEngineMove(START, lines, lvl, () => 0.5)).toBe('e2e4');
    expect(pickEngineMove(START, lines, lvl, () => 0.6)).toBe('d2d4');
    expect(pickEngineMove(START, lines, lvl, () => 0.95)).toBe('g1f3');
  });
  test('fewer lines than multiPV is fine', () => {
    const lvl = { skill: 0, depth: 1, multiPV: 5, randomMoveChance: 0 };
    expect(pickEngineMove(START, lines.slice(0, 1), lvl, () => 0.99)).toBe('e2e4');
  });
});
