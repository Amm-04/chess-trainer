import { describe, expect, test } from 'vitest';
import { classify, gameAccuracy, isMissedWin, moveAccuracy, winPercent } from '../../src/analysis/winprob';
import type { EngineLine, MoveLabel } from '../../src/analysis/types';

const line = (eval_: EngineLine['eval']): EngineLine => ({ multipv: 1, depth: 16, eval: eval_, pv: ['e2e4'] });

describe('winPercent', () => {
  test('equal is 50', () => expect(winPercent({ cp: 0 }, 'w')).toBe(50));
  test('+100cp for white ≈ 59.1', () => expect(winPercent({ cp: 100 }, 'w')).toBeCloseTo(59.1, 1));
  test('black pov flips', () => expect(winPercent({ cp: 100 }, 'b')).toBeCloseTo(40.9, 1));
  test('mate for white', () => expect(winPercent({ mate: 3 }, 'w')).toBe(100));
  test('mate against black', () => expect(winPercent({ mate: 3 }, 'b')).toBe(0));
  test('negative mate favours black', () => expect(winPercent({ mate: -2 }, 'b')).toBe(100));
  test('checkmated position', () => expect(winPercent({ mate: 0, matedSide: 'b' }, 'w')).toBe(100));
  test('checkmated side gets 0', () => expect(winPercent({ mate: 0, matedSide: 'b' }, 'b')).toBe(0));
});

describe('accuracy', () => {
  test('perfect move accuracy ≈ 100', () => expect(moveAccuracy(60, 60)).toBeCloseTo(100, 0));
  test('accuracy never negative', () => expect(moveAccuracy(100, 0)).toBe(0));
  test('gameAccuracy of [] is 100', () => expect(gameAccuracy([])).toBe(100));
  test('gameAccuracy is mean of arithmetic and harmonic', () =>
    expect(gameAccuracy([100, 50])).toBeCloseTo((75 + 2 / (1 / 100 + 1 / 50)) / 2, 6));
  test('harmonic terms floored at 1', () =>
    expect(gameAccuracy([0, 100])).toBeCloseTo((50 + 2 / (1 + 1 / 100)) / 2, 6));
});

describe('classify', () => {
  test('engine move is best even with tiny loss', () =>
    expect(classify({ playedUci: 'e2e4', bestUci: 'e2e4', winLoss: 1 })).toBe('best'));
  test.each([[4.9, 'good'], [5, 'inaccuracy'], [9.9, 'inaccuracy'], [10, 'mistake'], [20, 'blunder']])(
    'loss %s → %s', (loss, label) =>
      expect(classify({ playedUci: 'a2a3', bestUci: 'e2e4', winLoss: loss as number })).toBe(label));
});

describe('isMissedWin', () => {
  const played = (evalAfter: EngineLine['eval'], label: MoveLabel = 'blunder') => ({ label, evalAfter });
  test('best mates, played does not', () =>
    expect(isMissedWin(line({ mate: 2 }), played({ cp: 50 }), 'w', 0)).toBe(true));
  test('best mates for black, played does not', () =>
    expect(isMissedWin(line({ mate: -2 }), played({ cp: 0 }), 'b', 0)).toBe(true));
  test('best wins >= 3 material decisively, played after-eval still >= 90%', () =>
    expect(isMissedWin(line({ cp: 900 }), played({ cp: 700 }, 'inaccuracy'), 'w', 3)).toBe(false));
  test('best wins >= 3 material decisively, played throws it away', () =>
    expect(isMissedWin(line({ cp: 900 }), played({ cp: 20 }), 'w', 3)).toBe(true));
  test('neither mate nor material', () =>
    expect(isMissedWin(line({ cp: 100 }), played({ cp: 0 }), 'w', 2)).toBe(false));
  test('mate for the opponent in best line is not a win', () =>
    expect(isMissedWin(line({ mate: -2 }), played({ cp: 0 }), 'w', 0)).toBe(false));
  test('recapture after an exchange (big material swing, equal eval) is not a missed win', () =>
    expect(isMissedWin(line({ cp: 10 }), played({ cp: -300 }), 'w', 9)).toBe(false));
  test('best wins a hanging knight (+3, ~75%) is not decisive', () =>
    expect(isMissedWin(line({ cp: 300 }), played({ cp: 0 }, 'mistake'), 'w', 3)).toBe(false));
  test('best or good moves are never missed wins', () => {
    expect(isMissedWin(line({ cp: 900 }), played({ cp: 80 }, 'best'), 'w', 3)).toBe(false);
    expect(isMissedWin(line({ mate: 3 }), played({ cp: 50 }, 'good'), 'w', 0)).toBe(false);
  });
  test('inaccuracy and mistake labels qualify', () => {
    expect(isMissedWin(line({ mate: 3 }), played({ cp: 50 }, 'inaccuracy'), 'w', 0)).toBe(true);
    expect(isMissedWin(line({ cp: 900 }), played({ cp: 50 }, 'mistake'), 'w', 4)).toBe(true);
  });
});
