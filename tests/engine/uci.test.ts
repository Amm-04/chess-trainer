import { describe, expect, test } from 'vitest';
import { parseBestMove, parseInfo } from '../../src/engine/uci';

describe('parseInfo', () => {
  test('parses cp for black to move into white POV', () =>
    expect(parseInfo('info depth 12 seldepth 18 multipv 2 score cp 35 nodes 1 pv e7e5 g1f3', 'b'))
      .toEqual({ depth: 12, multipv: 2, eval: { cp: -35 }, pv: ['e7e5', 'g1f3'] }));
  test('white to move keeps cp sign and defaults multipv to 1', () =>
    expect(parseInfo('info depth 3 score cp 20 pv e2e4', 'w'))
      .toEqual({ depth: 3, multipv: 1, eval: { cp: 20 }, pv: ['e2e4'] }));
  test('parses mate', () =>
    expect(parseInfo('info depth 5 score mate -2 pv h7h8', 'w')!.eval).toEqual({ mate: -2 }));
  test('flips mate for black', () =>
    expect(parseInfo('info depth 5 score mate 3 pv h7h8', 'b')!.eval).toEqual({ mate: -3 }));
  test('ignores bound lines', () => {
    expect(parseInfo('info depth 9 score cp 10 lowerbound pv e2e4', 'w')).toBeNull();
    expect(parseInfo('info depth 9 score cp 10 upperbound pv e2e4', 'w')).toBeNull();
  });
  test('null for lines without pv or score', () => {
    expect(parseInfo('info depth 9 currmove e2e4 currmovenumber 1', 'w')).toBeNull();
    expect(parseInfo('info string hello', 'w')).toBeNull();
    expect(parseInfo('readyok', 'w')).toBeNull();
  });
});

describe('parseBestMove', () => {
  test('move', () => expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4'));
  test('bestmove none', () => expect(parseBestMove('bestmove (none)')).toBeNull());
  test('non-bestmove line', () => expect(parseBestMove('info depth 1')).toBeUndefined());
});
