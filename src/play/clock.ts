import type { Color } from '../analysis/types';
import type { TimeControl } from '../chess/timeControl';

export interface ClockState {
  tc: TimeControl;
  remaining: Record<Color, number>;
  running: Color | null;
  since: number | null;
}

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

export function createClock(tc: TimeControl): ClockState {
  return { tc, remaining: { w: tc.initialMs, b: tc.initialMs }, running: null, since: null };
}

/** Start `side`'s clock. Call only when nothing is running. */
export function startClock(s: ClockState, side: Color, now: number): ClockState {
  return { ...s, running: side, since: now };
}

export function timeLeft(s: ClockState, side: Color, now: number): number {
  const elapsed = s.running === side && s.since !== null ? now - s.since : 0;
  return Math.max(0, s.remaining[side] - elapsed);
}

/** Running side: subtract elapsed, add increment, start the other side. No-op if not running. */
export function pressClock(s: ClockState, now: number): ClockState {
  if (s.running === null) return s;
  const side = s.running;
  const left = timeLeft(s, side, now);
  return {
    ...s,
    remaining: { ...s.remaining, [side]: left + s.tc.incrementMs },
    running: other(side),
    since: now,
  };
}

export function stopClock(s: ClockState, now: number): ClockState {
  if (s.running === null) return s;
  return {
    ...s,
    remaining: { ...s.remaining, [s.running]: timeLeft(s, s.running, now) },
    running: null,
    since: null,
  };
}

export function flaggedSide(s: ClockState, now: number): Color | null {
  if (s.running !== null && timeLeft(s, s.running, now) <= 0) return s.running;
  return null;
}

export function isLowTime(s: ClockState, side: Color, now: number): boolean {
  const left = timeLeft(s, side, now);
  return left < 10000 || left < s.tc.initialMs * 0.1;
}

export function formatClock(ms: number): string {
  const t = Math.max(0, ms);
  if (t < 10000) {
    const tenths = Math.floor(t / 100);
    return `0:0${Math.floor(tenths / 10)}.${tenths % 10}`;
  }
  const total = Math.ceil(t / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
