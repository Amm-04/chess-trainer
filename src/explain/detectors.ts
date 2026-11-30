import { Chess } from 'chess.js';
import type { PieceSymbol, Square } from 'chess.js';
import type { Color, Eval } from '../analysis/types';
import { PIECE_VALUE, materialBalance } from '../chess/material';
import { uciToSquares } from '../chess/notation';

/**
 * Plays up to `maxPlies` plies of `uciMoves` from `fen` (plus one more when ply `maxPlies`
 * was a capture and a next ply exists, so a recapture counts) and returns the change in
 * material balance from `pov`'s side (positive = `pov` gained). Stops at the first illegal move.
 */
export function materialSwing(fen: string, uciMoves: string[], pov: Color, maxPlies = 6): number {
  const chess = new Chess(fen);
  const start = materialBalance(fen);
  for (let i = 0; i < uciMoves.length; i++) {
    let captured = false;
    try {
      captured = chess.move(uciToSquares(uciMoves[i])).captured !== undefined;
    } catch {
      break;
    }
    if (i + 1 >= maxPlies && !(i + 1 === maxPlies && captured)) break;
  }
  const delta = materialBalance(chess.fen()) - start;
  return pov === 'w' ? delta : -delta;
}

/** Positive N if `pov` mates in N according to `e`, otherwise null. */
export function mateIn(e: Eval, pov: Color): number | null {
  if (e.mate === undefined || e.mate === 0) return null;
  const n = pov === 'w' ? e.mate : -e.mate;
  return n > 0 ? n : null;
}

/** The piece (and its square) captured by `replyUci` in `fenAfter`; null if quiet or illegal. */
export function capturedOnReply(fenAfter: string, replyUci: string): { piece: PieceSymbol; square: Square } | null {
  let move;
  try {
    move = new Chess(fenAfter).move(uciToSquares(replyUci));
  } catch {
    return null;
  }
  if (!move.captured) return null;
  // en passant: the captured pawn stands on the destination file, origin rank
  const square = move.isEnPassant() ? (move.to[0] + move.from[1]) as Square : move.to;
  return { piece: move.captured, square };
}

/**
 * Squares of `color`'s pieces attacking `square`, whatever side is to move.
 * Pseudo-legal (chess.js `attackers`): pinned pieces still count as attackers in v1.
 */
export function attackers(fen: string, square: Square, color: Color): Square[] {
  return new Chess(fen).attackers(square, color);
}

/**
 * Squares of `color`'s pieces that could recapture on `square` (i.e. attack it), excluding
 * the piece standing on `square` itself. Pseudo-legal: pinned pieces still count in v1.
 */
export function defenders(fen: string, square: Square, color: Color): Square[] {
  return attackers(fen, square, color).filter(s => s !== square);
}

function pieceAt(chess: Chess, square: Square) {
  return chess.get(square) ?? null;
}

const FILES = 'abcdefgh';

function allSquares(): Square[] {
  const out: Square[] = [];
  for (let r = 1; r <= 8; r++) for (const f of FILES) out.push(`${f}${r}` as Square);
  return out;
}

/**
 * The piece on `square` attacking >= 2 enemy pieces that are each the king, worth more than the
 * attacker, or undefended. A king attacker only counts undefended targets (it cannot take a
 * defended piece). Whether the forking piece can itself be captured is not considered.
 */
export function findFork(
  fen: string, square: Square,
): { attacker: PieceSymbol; targets: { piece: PieceSymbol; square: Square }[] } | null {
  const chess = new Chess(fen);
  const me = pieceAt(chess, square);
  if (!me) return null;
  const enemy: Color = me.color === 'w' ? 'b' : 'w';
  const targets: { piece: PieceSymbol; square: Square }[] = [];
  for (const sq of allSquares()) {
    const p = pieceAt(chess, sq);
    if (!p || p.color !== enemy) continue;
    if (!chess.attackers(sq, me.color).includes(square)) continue;
    const undefended = defenders(fen, sq, enemy).length === 0;
    const qualifies = me.type === 'k'
      ? undefended
      : p.type === 'k' || PIECE_VALUE[p.type] > PIECE_VALUE[me.type] || undefended;
    if (qualifies) targets.push({ piece: p.type, square: sq });
  }
  return targets.length >= 2 ? { attacker: me.type, targets } : null;
}

// N, NE, E, SE, S, SW, W, NW as [file step, rank step]
const RAYS: [number, number][] = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];

function slides(type: PieceSymbol, [df, dr]: [number, number]): boolean {
  const diagonal = df !== 0 && dr !== 0;
  if (type === 'q') return true;
  if (type === 'b') return diagonal;
  if (type === 'r') return !diagonal;
  return false;
}

/**
 * A bishop/rook/queen on `square` pinning the first enemy piece on a ray to the next piece on
 * that ray, which must be an enemy king or worth more than the pinned piece. First pin found in
 * ray order N, NE, E, SE, S, SW, W, NW; null if none.
 */
export function findPin(
  fen: string, square: Square,
): { pinned: { piece: PieceSymbol; square: Square }; behind: { piece: PieceSymbol; square: Square } } | null {
  const chess = new Chess(fen);
  const me = pieceAt(chess, square);
  if (!me || !(me.type === 'b' || me.type === 'r' || me.type === 'q')) return null;
  const f0 = FILES.indexOf(square[0]);
  const r0 = Number(square[1]);
  for (const ray of RAYS) {
    if (!slides(me.type, ray)) continue;
    const found: { piece: PieceSymbol; color: Color; square: Square }[] = [];
    for (let f = f0 + ray[0], r = r0 + ray[1]; f >= 0 && f < 8 && r >= 1 && r <= 8 && found.length < 2;
      f += ray[0], r += ray[1]) {
      const sq = `${FILES[f]}${r}` as Square;
      const p = pieceAt(chess, sq);
      if (p) found.push({ piece: p.type, color: p.color, square: sq });
    }
    if (found.length < 2) continue;
    const [pinned, behind] = found;
    if (pinned.color === me.color || pinned.piece === 'k' || behind.color === me.color) continue;
    if (behind.piece !== 'k' && PIECE_VALUE[behind.piece] <= PIECE_VALUE[pinned.piece]) continue;
    return {
      pinned: { piece: pinned.piece, square: pinned.square },
      behind: { piece: behind.piece, square: behind.square },
    };
  }
  return null;
}
