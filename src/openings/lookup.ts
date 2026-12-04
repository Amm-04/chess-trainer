import { Chess } from 'chess.js';

export interface Opening { eco: string; name: string }
export type OpeningIndex = Record<string, [string, string]>;

let cached: Promise<OpeningIndex> | null = null;

/** Loads the opening index once; the JSON is a separate chunk via dynamic import. */
export function loadOpenings(): Promise<OpeningIndex> {
  cached ??= import('./openings.json').then(m => m.default as unknown as OpeningIndex).catch(e => {
    cached = null; // allow a retry after a failed chunk load
    throw e;
  });
  return cached;
}

/** The position part of a FEN (placement, side, castling, en passant). */
export function epdOf(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

/** Book lines end well inside this many plies, so later moves are never replayed. */
const MAX_BOOK_PLIES = 60;

/** Deepest position along the game that appears in the index, or null. */
export function openingFor(index: OpeningIndex, sanMoves: string[]): Opening | null {
  const chess = new Chess();
  let found: Opening | null = null;
  for (const san of sanMoves.slice(0, MAX_BOOK_PLIES)) {
    try { chess.move(san); } catch { break; }
    const hit = index[epdOf(chess.fen())];
    if (hit) found = { eco: hit[0], name: hit[1] };
  }
  return found;
}
