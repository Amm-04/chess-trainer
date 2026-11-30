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

/**
 * Pairs each SAN of a line played from `fen` with its move-number prefix: `"4."` before a
 * White move, `"3…"` before a Black move that starts the line, `""` otherwise.
 */
export function numberedMoves(fen: string, sans: string[]): { prefix: string; san: string }[] {
  const parts = fen.split(' ');
  let white = parts[1] !== 'b';
  let n = Number(parts[5]) || 1;
  return sans.map((san, i) => {
    const prefix = white ? `${n}.` : i === 0 ? `${n}…` : '';
    if (!white) n++;
    white = !white;
    return { prefix, san };
  });
}

/** A line as text with move numbers, e.g. `"3… Nf6 4. Qxf7#"`. */
export function formatLine(fen: string, sans: string[]): string {
  return numberedMoves(fen, sans).map(m => (m.prefix ? `${m.prefix} ${m.san}` : m.san)).join(' ');
}
