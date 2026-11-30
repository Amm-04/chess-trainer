import { Chess } from 'chess.js';
import type { AnalyzedMove, Eval } from '../../src/analysis/types';
import { classify, winPercent } from '../../src/analysis/winprob';
import { START_FEN, playLine, uciToSquares } from '../../src/chess/notation';

interface CaseSpec {
  fenBefore: string;
  played: string;           // UCI
  evalBefore: Eval;         // White POV
  evalAfter: Eval;          // White POV
  best: { pv: string[]; eval: Eval };
  reply?: { pv: string[]; eval: Eval };
}

/** Builds an AnalyzedMove from a real position, throwing if any handwritten line is illegal. */
export function buildCase(spec: CaseSpec): AnalyzedMove {
  const chess = new Chess(spec.fenBefore);
  const color = chess.turn();
  const move = chess.move(uciToSquares(spec.played));
  const fenAfter = chess.fen();
  if (playLine(spec.fenBefore, spec.best.pv).length !== spec.best.pv.length) {
    throw new Error(`illegal best line ${spec.best.pv.join(' ')} from ${spec.fenBefore}`);
  }
  if (spec.reply && playLine(fenAfter, spec.reply.pv).length !== spec.reply.pv.length) {
    throw new Error(`illegal reply line ${spec.reply.pv.join(' ')} from ${fenAfter}`);
  }
  // internal consistency: the engine's best eval is the eval before, the reply eval is the eval
  // after, and the played move really is worse for the mover
  if (JSON.stringify(spec.best.eval) !== JSON.stringify(spec.evalBefore)) throw new Error('best eval ≠ evalBefore');
  if (spec.reply && JSON.stringify(spec.reply.eval) !== JSON.stringify(spec.evalAfter)) throw new Error('reply eval ≠ evalAfter');
  const winLoss = winPercent(spec.evalBefore, color) - winPercent(spec.evalAfter, color);
  if (winLoss <= 0) throw new Error(`played move ${spec.played} is not worse for the mover`);
  return {
    ply: 1, color, san: move.san, uci: spec.played,
    fenBefore: spec.fenBefore, fenAfter,
    evalBefore: spec.evalBefore, evalAfter: spec.evalAfter,
    bestLines: [{ multipv: 1, depth: 16, eval: spec.best.eval, pv: spec.best.pv }],
    replyLine: spec.reply ? { multipv: 1, depth: 16, eval: spec.reply.eval, pv: spec.reply.pv } : undefined,
    label: classify({ playedUci: spec.played, bestUci: spec.best.pv[0], winLoss }),
    winLoss,
    missedWin: false,
  };
}

function fenAfterSan(sans: string[]): string {
  const chess = new Chess(START_FEN);
  for (const san of sans) chess.move(san);
  return chess.fen();
}

// 1.e4 e5 2.Qh5 Nc6, White to move: 3.Qxe5+?? Nxe5
export const QXE5_CASE = buildCase({
  fenBefore: fenAfterSan(['e4', 'e5', 'Qh5', 'Nc6']),
  played: 'h5e5',
  evalBefore: { cp: 30 }, evalAfter: { cp: -850 },
  best: { pv: ['g1f3', 'g7g6', 'h5g4'], eval: { cp: 30 } },
  reply: { pv: ['c6e5', 'd2d4'], eval: { cp: -850 } },
});

// White plays Nd5?? into two pawns; only the rook on d1 defends it.
export const OUTNUMBERED_CASE = buildCase({
  fenBefore: '4k3/8/2p1p3/8/8/2N5/8/3R2K1 w - - 0 1',
  played: 'c3d5',
  evalBefore: { cp: 400 }, evalAfter: { cp: 100 },
  best: { pv: ['c3e4', 'e8e7'], eval: { cp: 400 } },
  reply: { pv: ['e6d5', 'd1d5', 'c6d5'], eval: { cp: 100 } },
});

// 1.e4 e5 2.Bc4 Nc6 3.Qh5, Black plays 3...Nf6?? allowing 4.Qxf7#
const SCHOLAR_BEFORE_NF6 = fenAfterSan(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5']);
export const ALLOW_MATE_CASE = buildCase({
  fenBefore: SCHOLAR_BEFORE_NF6,
  played: 'g8f6',
  evalBefore: { cp: 30 }, evalAfter: { mate: 1 },
  best: { pv: ['g7g6', 'h5f3', 'g8f6'], eval: { cp: 30 } },
  reply: { pv: ['h5f7'], eval: { mate: 1 } },
});

// Same game, White misses 4.Qxf7# and retreats 4.Qh4.
export const MISSED_MATE_CASE = buildCase({
  fenBefore: fenAfterSan(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6']),
  played: 'h5h4',
  evalBefore: { mate: 1 }, evalAfter: { cp: 20 },
  best: { pv: ['h5f7'], eval: { mate: 1 } },
  reply: { pv: ['f8c5', 'g1f3'], eval: { cp: 20 } },
});

// Black plays ...Ke8?? and 2.Nc7+ forks king and rook.
export const FORK_CASE = buildCase({
  fenBefore: 'r4k2/8/8/1N6/8/8/8/4K3 b - - 0 1',
  played: 'f8e8',
  evalBefore: { cp: -300 }, evalAfter: { cp: 250 },
  best: { pv: ['f8e7', 'e1d2'], eval: { cp: -300 } },
  reply: { pv: ['b5c7', 'e8d7', 'c7a8'], eval: { cp: 250 } },
});

// Black plays ...Ra4 and the engine's reply Qd7+ only "forks" geometrically: Kxd7 wins the queen.
export const FAKE_FORK_CASE = buildCase({
  fenBefore: '4k3/8/8/r7/8/8/8/3QK3 b - - 0 1',
  played: 'a5a4',
  evalBefore: { cp: 0 }, evalAfter: { cp: 150 },
  best: { pv: ['a5e5', 'e1f2'], eval: { cp: 0 } },
  reply: { pv: ['d1d7', 'e8d7'], eval: { cp: 150 } },
});

// Black plays ...Nc6 and 2.Bb5 pins the knight to the king; the line wins it.
export const PIN_CASE = buildCase({
  fenBefore: '1n2k3/8/8/8/8/3B4/8/4K3 b - - 0 1',
  played: 'b8c6',
  evalBefore: { cp: 0 }, evalAfter: { cp: 300 },
  best: { pv: ['e8e7', 'e1d2'], eval: { cp: 0 } },
  reply: { pv: ['d3b5', 'e8e7', 'b5c6'], eval: { cp: 300 } },
});

// Black plays ...Nf4; 2.Ba4 "pins" the c6 bishop, which can simply capture it.
// After the reply: 4k3/8/2b5/8/B4n2/8/8/4K3 b. The (legal, not best-play) line then wins both black minor pieces.
export const FAKE_PIN_CASE = buildCase({
  fenBefore: '4k3/8/2b5/8/8/1B6/4n3/4K3 b - - 0 1',
  played: 'e2f4',
  evalBefore: { cp: 0 }, evalAfter: { cp: 300 },
  best: { pv: ['e2c3', 'e1d2'], eval: { cp: 0 } },
  reply: { pv: ['b3a4', 'e8f7', 'a4c6', 'f4d5', 'c6d5'], eval: { cp: 300 } },
});

// 1.f3?: no tactic, the engine just prefers 1.Nf3.
export const POSITIONAL_CASE = buildCase({
  fenBefore: START_FEN,
  played: 'f2f3',
  evalBefore: { cp: 30 }, evalAfter: { cp: -60 },
  best: { pv: ['g1f3', 'd7d5', 'd2d4'], eval: { cp: 30 } },
  reply: { pv: ['e7e5', 'e2e4', 'g8f6'], eval: { cp: -60 } },
});

// White plays a quiet move that leaves a pawn en prise (1 point: below the hung-piece/material
// thresholds) — still positional.
export const SMALL_LOSS_CASE = buildCase({
  fenBefore: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1',
  played: 'e1d2',
  evalBefore: { cp: 100 }, evalAfter: { cp: -100 },
  best: { pv: ['e4d5', 'e8d7'], eval: { cp: 100 } },
  reply: { pv: ['d5e4', 'd2e3'], eval: { cp: -100 } },
});

// White plays Ke2?? and the skewer ...Bb5+ wins the rook behind the king: material-loss.
export const MATERIAL_LOSS_CASE = buildCase({
  fenBefore: '4k3/3b4/8/8/8/8/8/4KR2 w - - 0 1',
  played: 'e1e2',
  evalBefore: { cp: 200 }, evalAfter: { cp: -300 },
  best: { pv: ['f1f2', 'e8e7'], eval: { cp: 200 } },
  reply: { pv: ['d7b5', 'e2e3', 'b5f1'], eval: { cp: -300 } },
});

// White plays 1.Qg6?? stalemating the lone king; the game ends, no reply line.
export const STALEMATE_CASE = buildCase({
  fenBefore: '7k/8/8/8/8/8/8/K5Q1 w - - 0 1',
  played: 'g1g6',
  evalBefore: { cp: 1500 }, evalAfter: { cp: 0 },
  best: { pv: ['g1g5', 'h8h7'], eval: { cp: 1500 } },
});

// White misses 1.Nc7+ (forking king and rook, then Nxa8) and plays the quiet 1.Kd2.
export const MISSED_FORK_CASE = buildCase({
  fenBefore: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1',
  played: 'e1d2',
  evalBefore: { cp: 600 }, evalAfter: { cp: 50 },
  best: { pv: ['b5c7', 'e8d7', 'c7a8'], eval: { cp: 600 } },
  reply: { pv: ['a8a5', 'b5c3'], eval: { cp: 50 } },
});
