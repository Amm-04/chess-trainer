import { Chess } from 'chess.js';
import type { PieceSymbol, Square } from 'chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function uciToSquares(uci: string): { from: Square; to: Square; promotion?: PieceSymbol } {
  const from = uci.slice(0, 2) as Square;
  const to = uci.slice(2, 4) as Square;
  if (uci.length > 4) return { from, to, promotion: uci[4] as PieceSymbol };
  return { from, to };
}

/** Converts a UCI move to SAN in the given position. Throws on an illegal move. */
export function uciToSan(fen: string, uci: string): string {
  return new Chess(fen).move(uciToSquares(uci)).san;
}

/** Converts a UCI line to SAN, stopping at the first illegal move. */
export function lineToSan(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of uciMoves) {
    try {
      out.push(chess.move(uciToSquares(uci)).san);
    } catch {
      break;
    }
  }
  return out;
}

/** Returns the FEN after each ply, stopping at the first illegal move. */
export function playLine(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of uciMoves) {
    try {
      chess.move(uciToSquares(uci));
    } catch {
      break;
    }
    out.push(chess.fen());
  }
  return out;
}
