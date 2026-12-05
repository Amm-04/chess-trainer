import { describe, expect, test } from 'vitest';
import { PIECE_VALUE, canMate, materialBalance, pieceName } from '../../src/chess/material';
import { START_FEN } from '../../src/chess/notation';

describe('material', () => {
  test('start position balance is 0', () => expect(materialBalance(START_FEN)).toBe(0));
  test('white up a queen', () => expect(materialBalance('4k3/8/8/8/8/8/8/3QK3 w - - 0 1')).toBe(9));
  test('black up a rook is negative', () => expect(materialBalance('4k2r/8/8/8/8/8/8/4K3 w - - 0 1')).toBe(-5));
  test('king is worth 0', () => expect(PIECE_VALUE.k).toBe(0));
  test('pieceName', () => {
    expect(pieceName('n')).toBe('knight');
    expect(pieceName('p')).toBe('pawn');
    expect(pieceName('k')).toBe('king');
  });
});

describe('canMate', () => {
  test('lone knight cannot mate; with a pawn it can', () => {
    expect(canMate('4k3/8/8/8/8/8/8/4KN2 w - - 0 1', 'w')).toBe(false);
    expect(canMate('4k3/8/8/8/8/8/P7/4KN2 w - - 0 1', 'w')).toBe(true);
  });
  test('bare king and lone bishop cannot; two minors, rook can', () => {
    expect(canMate('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'w')).toBe(false);
    expect(canMate('4k3/8/8/8/8/8/8/4KB2 w - - 0 1', 'w')).toBe(false);
    expect(canMate('4k3/8/8/8/8/8/8/3NKB2 w - - 0 1', 'w')).toBe(true);
    expect(canMate('4k2r/8/8/8/8/8/8/4K3 w - - 0 1', 'b')).toBe(true);
  });
});
