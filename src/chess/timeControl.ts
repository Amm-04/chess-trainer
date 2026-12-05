export interface TimeControl {
  initialMs: number;
  incrementMs: number;
} // null elsewhere = unlimited

export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'unlimited' | 'unknown';

export interface Preset {
  id: string;
  label: string;
  cls: 'bullet' | 'blitz' | 'rapid' | 'classical';
  tc: TimeControl;
}

function preset(minutes: number, inc: number, cls: Preset['cls']): Preset {
  return {
    id: `${minutes}+${inc}`,
    label: `${minutes}+${inc}`,
    cls,
    tc: { initialMs: minutes * 60000, incrementMs: inc * 1000 },
  };
}

export const PRESETS: Preset[] = [
  preset(1, 0, 'bullet'),
  preset(2, 1, 'bullet'),
  preset(3, 0, 'blitz'),
  preset(3, 2, 'blitz'),
  preset(5, 0, 'blitz'),
  preset(5, 3, 'blitz'),
  preset(10, 0, 'rapid'),
  preset(10, 5, 'rapid'),
  preset(15, 10, 'rapid'),
  preset(30, 0, 'classical'),
];

/** Classify a PGN TimeControl tag by estimated duration (initial + 40 * increment, seconds). */
export function timeClassOf(tag: string | undefined): TimeClass {
  if (tag === undefined) return 'unknown';
  if (tag.trim() === '-') return 'unlimited';
  const m = /^(\d+)(?:\+(\d+))?$/.exec(tag.trim());
  if (!m) return 'unknown';
  const est = Number(m[1]) + 40 * Number(m[2] ?? 0);
  if (est < 180) return 'bullet';
  if (est < 480) return 'blitz';
  if (est < 1500) return 'rapid';
  return 'classical';
}

export function tcToTag(tc: TimeControl | null): string {
  if (!tc) return '-';
  const base = Math.round(tc.initialMs / 1000);
  const inc = Math.round(tc.incrementMs / 1000);
  return inc > 0 ? `${base}+${inc}` : `${base}`;
}
