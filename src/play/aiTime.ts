import type { LevelNumber } from '../engine/levels';

/** How long the engine may think, and the minimum time before the hook plays its move. */
export function aiThinkBudget(o: {
  remainingMs: number;
  incrementMs: number;
  legalMoves: number;
  level: LevelNumber;
}): { movetimeMs: number; minThinkMs: number } {
  const cap = o.remainingMs * 0.2;
  const raw = o.remainingMs / 30 + o.incrementMs * 0.8;
  const movetimeMs = o.legalMoves === 1 ? 100 : Math.min(Math.max(raw, 100), cap);
  const minThinkMs = Math.min(movetimeMs, movetimeMs * (0.3 + 0.05 * o.level));
  return { movetimeMs, minThinkMs };
}
