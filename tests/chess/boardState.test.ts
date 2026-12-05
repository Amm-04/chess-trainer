import { describe, expect, test } from 'vitest';
import { checkedKingSquare, legalTargets } from '../../src/chess/boardState';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('boardState', () => {
  test('checkedKingSquare finds the king in check', () => {
    expect(checkedKingSquare('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1')).toBe('e1');
    expect(checkedKingSquare(START)).toBeNull();
  });

  test('legalTargets lists destinations and flags captures', () => {
    const t = legalTargets(START, 'g1');
    expect(t.map(x => x.square).sort()).toEqual(['f3', 'h3']);
    expect(t.every(x => !x.capture)).toBe(true);
    const cap = legalTargets('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4');
    expect(cap).toContainEqual({ square: 'd5', capture: true });
    expect(cap).toContainEqual({ square: 'e5', capture: false });
  });
});
