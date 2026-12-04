import { describe, expect, it } from 'vitest';
import { epdOf, openingFor, type OpeningIndex } from '../../src/openings/lookup';
import { Chess } from 'chess.js';

function epdAfter(sans: string[]): string {
  const c = new Chess();
  for (const s of sans) c.move(s);
  return epdOf(c.fen());
}

const index: OpeningIndex = {
  [epdAfter(['e4'])]: ['B00', "King's Pawn"],
  [epdAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'])]: ['C60', 'Ruy Lopez'],
};

describe('epdOf', () => {
  it('keeps the first four FEN fields', () => {
    expect(epdOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -');
  });
});

describe('openingFor', () => {
  it('returns the deepest matching position', () => {
    expect(openingFor(index, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])).toEqual({ eco: 'C60', name: 'Ruy Lopez' });
  });
  it('falls back to a shallower match', () => {
    expect(openingFor(index, ['e4', 'c5'])).toEqual({ eco: 'B00', name: "King's Pawn" });
  });
  it('returns null when nothing matches', () => {
    expect(openingFor(index, ['d4', 'd5'])).toBeNull();
    expect(openingFor(index, [])).toBeNull();
  });
  it('finds transpositions', () => {
    expect(openingFor(index, ['Nf3', 'Nc6', 'e4', 'e5', 'Bb5'])).toEqual({ eco: 'C60', name: 'Ruy Lopez' });
  });
  it('stops at an illegal move and uses what matched so far', () => {
    expect(openingFor(index, ['e4', 'Zz9'])).toEqual({ eco: 'B00', name: "King's Pawn" });
  });
});
