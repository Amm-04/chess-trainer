import { describe, expect, test } from 'vitest';
import {
  createClock, flaggedSide, formatClock, isLowTime, pressClock, startClock, stopClock, timeLeft,
} from '../../src/play/clock';

const tc53 = { initialMs: 300000, incrementMs: 3000 };

describe('clock', () => {
  test('press subtracts elapsed, adds increment, switches side', () => {
    let s = startClock(createClock(tc53), 'w', 0);
    s = pressClock(s, 10000);
    expect(s.remaining.w).toBe(293000);
    expect(s.running).toBe('b');
    expect(timeLeft(s, 'b', 15000)).toBe(295000);
  });
  test('press on a stopped clock is a no-op', () => {
    const s = createClock(tc53);
    expect(pressClock(s, 5)).toBe(s);
  });
  test('stop freezes the running side', () => {
    const s = stopClock(startClock(createClock(tc53), 'w', 0), 4000);
    expect(s.running).toBeNull();
    expect(timeLeft(s, 'w', 99999)).toBe(296000);
  });
  test('flags after a long gap without ticks', () => {
    let s = startClock(createClock(tc53), 'w', 0);
    s = pressClock(s, 10000);
    expect(flaggedSide(s, 10000 + 300001)).toBe('b');
    expect(timeLeft(s, 'b', 10000 + 300001)).toBe(0);
    expect(flaggedSide(s, 20000)).toBeNull();
  });
  test('isLowTime', () => {
    const bullet = startClock(createClock({ initialMs: 60000, incrementMs: 0 }), 'w', 0);
    expect(isLowTime(bullet, 'w', 51000)).toBe(true);
    const c = startClock(createClock({ initialMs: 1800000, incrementMs: 0 }), 'w', 0);
    expect(isLowTime(c, 'w', 1800000 - 179000)).toBe(true);
    expect(isLowTime(c, 'w', 1800000 - 181000)).toBe(false);
  });
  test('formatClock', () => {
    expect(formatClock(299000)).toBe('4:59');
    expect(formatClock(9400)).toBe('0:09.4');
    expect(formatClock(3723000)).toBe('1:02:03');
    expect(formatClock(0)).toBe('0:00.0');
    expect(formatClock(-5)).toBe('0:00.0');
  });
});
