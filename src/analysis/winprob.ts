import type { Color, Eval, EngineLine, MoveLabel } from './types';

export const THRESHOLDS = { good: 5, inaccuracy: 10, mistake: 20 } as const;

/** Win percentage (0-100) for `pov`. Mate counts as 100/0; `mate: 0` means the mated side lost. */
export function winPercent(e: Eval, pov: Color): number {
  if (e.mate !== undefined) {
    if (e.mate === 0) return e.matedSide === pov ? 0 : 100;
    const whiteMates = e.mate > 0;
    return whiteMates === (pov === 'w') ? 100 : 0;
  }
  const cp = e.cp ?? 0;
  const white = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return pov === 'w' ? white : 100 - white;
}

export function moveAccuracy(winBefore: number, winAfter: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * (winBefore - winAfter)) - 3.1669;
  return Math.min(100, Math.max(0, a));
}

export function gameAccuracy(perMove: number[]): number {
  if (perMove.length === 0) return 100;
  const n = perMove.length;
  const arith = perMove.reduce((s, x) => s + x, 0) / n;
  const harmonic = n / perMove.reduce((s, x) => s + 1 / Math.max(1, x), 0);
  return (arith + harmonic) / 2;
}

export function classify(input: { playedUci: string; bestUci: string; winLoss: number }): MoveLabel {
  if (input.playedUci === input.bestUci) return 'best';
  const l = input.winLoss;
  if (l < THRESHOLDS.good) return 'good';
  if (l < THRESHOLDS.inaccuracy) return 'inaccuracy';
  if (l < THRESHOLDS.mistake) return 'mistake';
  return 'blunder';
}

/**
 * True when the best move gave mate for the mover, or its line won >= 3 pawns of material,
 * and the played move keeps neither a mate nor a decisive eval (win% after >= 90).
 */
export function isMissedWin(
  bestLine: EngineLine,
  played: { evalAfter: Eval },
  mover: Color,
  materialGainOfBest: number,
): boolean {
  const bestMates = bestLine.eval.mate !== undefined && winPercent(bestLine.eval, mover) === 100;
  if (!bestMates && materialGainOfBest < 3) return false;
  return winPercent(played.evalAfter, mover) < 90;
}
