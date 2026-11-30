import { Chess } from 'chess.js';
import type { EngineLine } from '../analysis/types';

export interface LevelSettings { skill: number; depth: number; multiPV: number; randomMoveChance: number }

export type LevelNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export const LEVELS: Record<LevelNumber, LevelSettings> = {
  1: { skill: 0, depth: 1, multiPV: 5, randomMoveChance: 0.30 },
  2: { skill: 0, depth: 2, multiPV: 4, randomMoveChance: 0.20 },
  3: { skill: 2, depth: 3, multiPV: 3, randomMoveChance: 0.10 },
  4: { skill: 4, depth: 4, multiPV: 3, randomMoveChance: 0.05 },
  5: { skill: 6, depth: 5, multiPV: 2, randomMoveChance: 0 },
  6: { skill: 8, depth: 6, multiPV: 2, randomMoveChance: 0 },
  7: { skill: 11, depth: 8, multiPV: 1, randomMoveChance: 0 },
  8: { skill: 14, depth: 10, multiPV: 1, randomMoveChance: 0 },
  9: { skill: 17, depth: 13, multiPV: 1, randomMoveChance: 0 },
  10: { skill: 20, depth: 18, multiPV: 1, randomMoveChance: 0 },
};

function randomLegalMove(fen: string, rand: () => number): string {
  const moves = new Chess(fen).moves({ verbose: true });
  const m = moves[Math.min(moves.length - 1, Math.floor(rand() * moves.length))];
  return m.from + m.to + (m.promotion ?? '');
}

/**
 * Choose the engine's move (UCI). With probability randomMoveChance a uniformly random legal move;
 * otherwise a weighted pick (weight 1/rank) among the first `multiPV` lines, or the top line.
 */
export function pickEngineMove(
  fen: string, lines: EngineLine[], level: LevelSettings, rand: () => number = Math.random,
): string {
  if (lines.length === 0 || rand() < level.randomMoveChance) return randomLegalMove(fen, rand);
  const pool = lines.slice(0, Math.max(1, level.multiPV));
  if (level.multiPV <= 1 || pool.length === 1) return pool[0].pv[0];
  const weights = pool.map((_, i) => 1 / (i + 1));
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r < 0) return pool[i].pv[0];
  }
  return pool[pool.length - 1].pv[0];
}
