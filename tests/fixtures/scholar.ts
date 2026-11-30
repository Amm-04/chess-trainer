import { Chess } from 'chess.js';
import type { Eval, EngineLine } from '../../src/analysis/types';
import { START_FEN } from '../../src/chess/notation';

// 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#
export const SCHOLAR = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'];
// Engine's top move and White-POV eval for positions 0..6 (position 7 is checkmate).
const BEST: { uci: string; eval: Eval }[] = [
  { uci: 'e2e4', eval: { cp: 20 } },
  { uci: 'e7e5', eval: { cp: 20 } },
  { uci: 'f1c4', eval: { cp: 25 } },
  { uci: 'b8c6', eval: { cp: 25 } },
  { uci: 'd1h5', eval: { cp: 30 } },
  { uci: 'g7g6', eval: { cp: -30 } },
  { uci: 'h5f7', eval: { mate: 1 } },
];

/** FENs of positions 0..7 and an fen -> engine lines map for positions 0..6. */
export function scholarFixture() {
  const chess = new Chess(START_FEN);
  const fens = [chess.fen()];
  for (const san of SCHOLAR) { chess.move(san); fens.push(chess.fen()); }
  const map = new Map<string, EngineLine[]>();
  BEST.forEach((b, i) => map.set(fens[i], [{ multipv: 1, depth: 10, eval: b.eval, pv: [b.uci] }]));
  return { fens, map };
}
