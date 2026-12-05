import { Chess } from 'chess.js';
import type { PieceSymbol } from 'chess.js';

export const PIECE_VALUE: Record<'p' | 'n' | 'b' | 'r' | 'q' | 'k', number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

/** White material minus Black material, in pawns. */
export function materialBalance(fen: string): number {
  let total = 0;
  for (const row of new Chess(fen).board()) {
    for (const piece of row) {
      if (piece) total += (piece.color === 'w' ? 1 : -1) * PIECE_VALUE[piece.type];
    }
  }
  return total;
}

export function pieceName(type: PieceSymbol): string {
  return PIECE_NAME[type];
}

/** Material-only check: false iff `side` has just a king, or a king and exactly one knight or bishop. */
export function canMate(fen: string, side: 'w' | 'b'): boolean {
  const pieces: string[] = [];
  for (const row of new Chess(fen).board()) {
    for (const piece of row) {
      if (piece && piece.color === side && piece.type !== 'k') pieces.push(piece.type);
    }
  }
  if (pieces.length === 0) return false;
  if (pieces.length === 1 && (pieces[0] === 'n' || pieces[0] === 'b')) return false;
  return true;
}
