import { describe, expect, test } from 'vitest';
import { START_FEN, formatLine, lineToSan, numberedMoves, playLine, uciToSan, uciToSquares } from '../../src/chess/notation';

describe('notation', () => {
  test('promotion to SAN', () => expect(uciToSan('8/4P3/8/8/8/8/8/k6K w - - 0 1', 'e7e8q')).toBe('e8=Q'));
  test('castling to SAN', () => expect(uciToSan('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')).toBe('O-O'));
  test('en passant to SAN', () => expect(uciToSan('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')).toBe('exd6'));
  test('uciToSan throws on illegal move', () => expect(() => uciToSan(START_FEN, 'e2e5')).toThrow());
  test('lineToSan stops at illegal', () => expect(lineToSan(START_FEN, ['e2e4', 'e2e4'])).toEqual(['e4']));
  test('lineToSan full line', () => expect(lineToSan(START_FEN, ['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3']));
  test('uciToSquares with promotion', () =>
    expect(uciToSquares('a7a8n')).toEqual({ from: 'a7', to: 'a8', promotion: 'n' }));
  test('uciToSquares without promotion', () => expect(uciToSquares('e2e4')).toEqual({ from: 'e2', to: 'e4' }));
  test('playLine returns FEN after each ply and stops at illegal', () => {
    const fens = playLine(START_FEN, ['e2e4', 'e7e5', 'e2e4']);
    expect(fens).toHaveLength(2);
    expect(fens[0]).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
  });
  test('formatLine numbers a line starting with White', () =>
    expect(formatLine(START_FEN, ['e4', 'e5', 'Nf3'])).toBe('1. e4 e5 2. Nf3'));
  test('formatLine numbers a line starting with Black', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
    expect(formatLine(fen, ['Nf6', 'Qxf7#'])).toBe('3… Nf6 4. Qxf7#');
    expect(numberedMoves(fen, ['Nf6', 'Qxf7#'])).toEqual([{ prefix: '3…', san: 'Nf6' }, { prefix: '4.', san: 'Qxf7#' }]);
  });
});
