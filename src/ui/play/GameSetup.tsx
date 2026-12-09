import { useState, type ReactNode, type Ref } from 'react';
import type { Color } from '../../analysis/types';
import { PRESETS, type Preset, type TimeControl } from '../../chess/timeControl';
import type { LevelNumber } from '../../engine/levels';
import type { CoachStyle } from '../../train/coach';
import { Button } from '../kit/Button';
import { cn } from '../kit/cn';
import { Slider } from '../kit/Slider';

export type ColorChoice = Color | 'random';

export interface SetupValue {
  /** A preset id ("3+2"), "custom" or "unlimited". */
  tcId: string;
  customMinutes: number;
  customIncrement: number;
  color: ColorChoice;
  level: LevelNumber;
  /** A normal game, or training with a coach (always untimed). */
  mode: 'play' | 'train';
  coach: CoachStyle;
}

export const DEFAULT_SETUP: SetupValue = {
  tcId: 'unlimited', customMinutes: 10, customIncrement: 0, color: 'w', level: 1, mode: 'play', coach: 'guide',
};

/** The time control a setup describes; null for Unlimited. */
export function setupTimeControl(v: SetupValue): TimeControl | null {
  if (v.mode === 'train' || v.tcId === 'unlimited') return null;
  if (v.tcId === 'custom') return { initialMs: v.customMinutes * 60000, incrementMs: v.customIncrement * 1000 };
  return PRESETS.find(p => p.id === v.tcId)?.tc ?? null;
}

const GROUPS: { cls: Preset['cls']; label: string }[] = [
  { cls: 'bullet', label: 'Bullet' },
  { cls: 'blitz', label: 'Blitz' },
  { cls: 'rapid', label: 'Rapid' },
  { cls: 'classical', label: 'Classical' },
];

/** What each level plays like, from its settings in engine/levels.ts. */
export const LEVEL_HINTS: Record<LevelNumber, string> = {
  1: 'Beginner. About 3 moves in 10 are random.',
  2: 'Beginner. About 1 move in 5 is random.',
  3: 'Casual. Looks one or two moves ahead.',
  4: 'Casual. Rarely plays a random move.',
  5: 'Club player. Never plays a random move.',
  6: 'Club player. Spots most short tactics.',
  7: 'Strong club player.',
  8: 'Tournament player.',
  9: 'Expert. Hard to outcalculate.',
  10: 'Full-strength Stockfish.',
};

const COACH_STYLES: { value: CoachStyle; label: string; hint: string }[] = [
  { value: 'guide', label: 'Guide', hint: 'Warns you at critical moments, gives hints, and lets you retry any inaccuracy.' },
  { value: 'coach', label: 'Coach', hint: 'Comments on every move, hints when you ask, retry on mistakes and blunders.' },
  { value: 'quiet', label: 'Quiet', hint: 'Just rates your moves. The full picture is in the report at the end.' },
];

const COLORS: { value: ColorChoice; label: string }[] = [
  { value: 'w', label: 'White' },
  { value: 'random', label: 'Random' },
  { value: 'b', label: 'Black' },
];

/** Whole-number input that keeps what is typed, and applies it (clamped) whenever it parses. */
function NumberField({ id, label, value, min, max, onValue }: {
  id: string; label: string; value: number; min: number; max: number; onValue: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-xs text-muted">
      {label}
      <input
        id={id} type="number" inputMode="numeric" min={min} max={max} step={1} value={text}
        onChange={e => {
          setText(e.target.value);
          const n = Math.round(Number(e.target.value));
          if (e.target.value.trim() !== '' && Number.isFinite(n)) onValue(Math.min(max, Math.max(min, n)));
        }}
        onBlur={() => setText(String(value))}
        className={cn(
          'h-10 rounded-md border border-line bg-raised px-3 text-sm text-fg tabular-nums hover:border-line-strong',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        )}
      />
    </label>
  );
}

function Choice({ pressed, onClick, className, children, ...rest }: {
  pressed: boolean; onClick: () => void; className?: string; children: ReactNode; 'aria-label'?: string;
}) {
  return (
    <button
      type="button"
      data-slot="choice"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border text-sm font-semibold tabular-nums',
        'transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        pressed
          ? 'border-accent bg-accent/14 text-fg'
          : 'border-line bg-raised text-muted hover:border-line-strong hover:text-fg',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

function ColorSwatch({ value }: { value: ColorChoice }) {
  return (
    <span aria-hidden="true" className="grid size-4 grid-cols-2 overflow-hidden rounded-full border border-white/40">
      <span className={value === 'b' ? 'bg-[#17181b]' : 'bg-[#f2efe6]'} />
      <span className={value === 'w' ? 'bg-[#f2efe6]' : 'bg-[#17181b]'} />
    </span>
  );
}

function SectionLabel({ children, id }: { children: ReactNode; id?: string }) {
  return <h3 id={id} className="m-0 text-[13px] font-semibold text-muted">{children}</h3>;
}

interface Props {
  value: SetupValue;
  onChange: (next: SetupValue) => void;
  onStart: () => void;
  startRef?: Ref<HTMLButtonElement>;
}

/** Time control, colour and level for the next game, and the button that starts it. */
export default function GameSetup({ value, onChange, onStart, startRef }: Props) {
  const set = (patch: Partial<SetupValue>) => onChange({ ...value, ...patch });

  const train = value.mode === 'train';

  return (
    <section aria-label="Game setup" className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-4 md:p-5">
      <div role="group" aria-label="Mode" className="grid grid-cols-2 gap-1.5">
        <Choice pressed={!train} onClick={() => set({ mode: 'play' })}>Play</Choice>
        <Choice pressed={train} onClick={() => set({ mode: 'train' })}>Train with a coach</Choice>
      </div>

      {train && (
        <div role="group" aria-labelledby="setup-coach" className="flex flex-col gap-2.5">
          <SectionLabel id="setup-coach">Coach</SectionLabel>
          <div className="flex flex-col gap-1.5">
            {COACH_STYLES.map(s => (
              <button
                key={s.value}
                type="button"
                aria-pressed={value.coach === s.value}
                onClick={() => set({ coach: s.value })}
                className={cn(
                  'flex cursor-pointer flex-col items-start gap-0.5 rounded-md border px-3 py-2 text-left',
                  'transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                  value.coach === s.value
                    ? 'border-accent bg-accent/14'
                    : 'border-line bg-raised hover:border-line-strong',
                )}
              >
                <span className="text-sm font-semibold text-fg">{s.label}</span>
                <span className="text-xs text-muted">{s.hint}</span>
              </button>
            ))}
          </div>
          <p className="m-0 text-xs text-subtle">Training games are untimed and don't count in your Account stats.</p>
        </div>
      )}

      {!train && <div role="group" aria-labelledby="setup-tc" className="flex flex-col gap-2.5">
        <SectionLabel id="setup-tc">Time control</SectionLabel>
        {GROUPS.map(g => (
          <div key={g.cls} className="grid grid-cols-[4.75rem_1fr] items-center gap-2">
            <span className="text-xs text-subtle">{g.label}</span>
            <div className="grid grid-cols-4 gap-1.5">
              {PRESETS.filter(p => p.cls === g.cls).map(p => (
                <Choice key={p.id} pressed={value.tcId === p.id} onClick={() => set({ tcId: p.id })}>{p.label}</Choice>
              ))}
            </div>
          </div>
        ))}
        <div className="grid grid-cols-2 gap-1.5">
          <Choice pressed={value.tcId === 'custom'} onClick={() => set({ tcId: 'custom' })}>Custom</Choice>
          <Choice pressed={value.tcId === 'unlimited'} onClick={() => set({ tcId: 'unlimited' })}>Unlimited</Choice>
        </div>
        {value.tcId === 'custom' && (
          <div className="grid grid-cols-2 gap-2">
            <NumberField id="setup-min" label="Minutes" value={value.customMinutes} min={1} max={180}
              onValue={n => set({ customMinutes: n })} />
            <NumberField id="setup-inc" label="Increment (seconds)" value={value.customIncrement} min={0} max={60}
              onValue={n => set({ customIncrement: n })} />
          </div>
        )}
      </div>}

      <div role="group" aria-labelledby="setup-color" className="flex flex-col gap-2.5">
        <SectionLabel id="setup-color">Play as</SectionLabel>
        <div className="grid grid-cols-3 gap-1.5">
          {COLORS.map(c => (
            <Choice key={c.value} pressed={value.color === c.value} onClick={() => set({ color: c.value })}>
              <ColorSwatch value={c.value} />
              {c.label}
            </Choice>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between">
          <SectionLabel>Strength</SectionLabel>
          <span className="text-sm font-semibold text-fg tabular-nums">Level {value.level}</span>
        </div>
        <div className="flex items-center gap-3">
          <Button size="sm" aria-label="Lower level" className="w-9 px-0 text-lg"
            disabled={value.level <= 1} onClick={() => set({ level: (value.level - 1) as LevelNumber })}>−</Button>
          <Slider
            aria-label="Level"
            aria-valuetext={`Level ${value.level}`}
            min={1} max={10} step={1}
            value={[value.level]}
            onValueChange={([n]) => set({ level: n as LevelNumber })}
          />
          <Button size="sm" aria-label="Raise level" className="w-9 px-0 text-lg"
            disabled={value.level >= 10} onClick={() => set({ level: (value.level + 1) as LevelNumber })}>+</Button>
        </div>
        <p className="m-0 text-xs text-muted" aria-live="polite">{LEVEL_HINTS[value.level]}</p>
      </div>

      <Button ref={startRef} variant="primary" className="h-11 w-full text-[15px]" onClick={onStart}>
        {train ? 'Start training' : 'New game'}
      </Button>
    </section>
  );
}
