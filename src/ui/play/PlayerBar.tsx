import type { Color } from '../../analysis/types';
import { formatClock } from '../../play/clock';
import { cn } from '../kit/cn';

export interface PlayerBarProps {
  name: string;
  /** The side this player has; drawn as a small piece-coloured disc. */
  color: Color;
  /** Remaining time, or null for an untimed game (no clock shown). */
  clockMs: number | null;
  /** This player's clock is the one counting down. */
  running?: boolean;
  low?: boolean;
  /** Short status shown next to the name, e.g. "Thinking". */
  note?: string;
  /** Which edge of the board the bar sits on; rounds the outer corners. */
  edge: 'top' | 'bottom';
}

/** Name strip attached to the board's top or bottom edge, with the player's clock. */
export default function PlayerBar({ name, color, clockMs, running = false, low = false, note, edge }: PlayerBarProps) {
  return (
    <div
      data-testid="player-bar"
      className={cn(
        'flex h-12 items-center justify-between gap-3 border-line bg-surface px-3 md:px-2',
        edge === 'top' ? 'border-b md:rounded-t-md md:border md:border-b-0' : 'border-t md:rounded-b-md md:border md:border-t-0',
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            'size-3.5 shrink-0 rounded-full border',
            color === 'w' ? 'border-white/70 bg-[#f2efe6]' : 'border-white/25 bg-[#17181b]',
          )}
        />
        <span className="truncate text-sm font-semibold text-fg">{name}</span>
        {note && (
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
            {note}
          </span>
        )}
      </div>
      {clockMs !== null && (
        <span
          role="timer"
          aria-label={`${name} clock`}
          data-running={running || undefined}
          data-low={low || undefined}
          className={cn(
            'min-w-[5.5rem] rounded-sm px-2.5 py-1 text-right text-xl leading-none font-semibold tabular-nums',
            'transition-colors duration-150 motion-reduce:transition-none',
            running ? 'bg-fg text-canvas' : 'bg-raised text-muted',
            low && !running && 'text-danger-fg',
            low && running && 'animate-pulse bg-danger text-white motion-reduce:animate-none',
          )}
        >
          {formatClock(clockMs)}
        </span>
      )}
    </div>
  );
}
