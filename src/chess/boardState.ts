import { Chess, type Square } from 'chess.js';

/** Square of the king in check for the side to move, or null. */
export function checkedKingSquare(fen: string): Square | null {
  try {
    const c = new Chess(fen);
    if (!c.inCheck()) return null;
    const turn = c.turn();
    for (const row of c.board()) {
      for (const p of row) if (p && p.type === 'k' && p.color === turn) return p.square;
    }
    return null;
  } catch {
    return null;
  }
}

/** Legal destination squares for the piece on `from`. */
export function legalTargets(fen: string, from: Square): { square: Square; capture: boolean }[] {
  try {
    const seen = new Map<Square, boolean>();
    for (const m of new Chess(fen).moves({ square: from, verbose: true })) {
      seen.set(m.to, m.isCapture() || m.isEnPassant());
    }
    return [...seen].map(([square, capture]) => ({ square, capture }));
  } catch {
    return [];
  }
}
