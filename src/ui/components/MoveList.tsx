import { useEffect, useRef } from 'react';
import type { AnalyzedMove, MoveLabel } from '../../analysis/types';
import { cn } from '../kit/cn';

/** Display name and move-list badge for each label (good moves get no badge). */
export const LABEL_INFO: Record<MoveLabel, { name: string; badge: string }> = {
  best: { name: 'Best', badge: '★' },
  good: { name: 'Good', badge: '' },
  inaccuracy: { name: 'Inaccuracy', badge: '?!' },
  mistake: { name: 'Mistake', badge: '?' },
  blunder: { name: 'Blunder', badge: '??' },
};

/** Text colour per label (tokens). */
export const LABEL_TEXT: Record<MoveLabel, string> = {
  best: 'text-best', good: 'text-good', inaccuracy: 'text-inaccuracy', mistake: 'text-mistake', blunder: 'text-blunder',
};

const LABEL_DISC: Record<MoveLabel, string> = {
  best: 'bg-best text-white', good: 'bg-good text-canvas', inaccuracy: 'bg-inaccuracy text-canvas',
  mistake: 'bg-mistake text-canvas', blunder: 'bg-blunder text-white',
};

/** Glyph per label for icons; good moves (no badge in the move list) get a tick. */
const ICON_GLYPH: Record<MoveLabel, string> = { best: '★', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??' };

/** A small label-coloured disc with the label's glyph. Decorative: name the label in text beside it. */
export function LabelIcon({ label, className }: { label: MoveLabel; className?: string }) {
  return (
    <span aria-hidden="true" className={cn(
      'inline-flex size-[1.125rem] shrink-0 items-center justify-center rounded-full text-[10px] leading-none font-bold tracking-tighter',
      LABEL_DISC[label], className,
    )}>
      {ICON_GLYPH[label]}
    </span>
  );
}

interface Props {
  sans: string[];
  /** Analysed moves so far, in ply order (may be shorter than `sans` while analysing). */
  moves: AnalyzedMove[];
  /** Selected ply: 0 is the start position, n is the position after move n. */
  ply: number;
  onSelect: (ply: number) => void;
}

export default function MoveList({ sans, moves, ply, onSelect }: Props) {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    // Scroll only the list itself: scrollIntoView would also scroll the page, which pushed the
    // board off-screen whenever a long explanation moved the list below the fold.
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !el) return;
    const top = el.offsetTop - list.offsetTop;
    const bottom = top + el.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [ply]);

  const pairs: number[] = [];
  for (let i = 0; i < sans.length; i += 2) pairs.push(i);

  const cell = (i: number) => {
    const p = i + 1;
    const label = moves[i]?.label;
    const badge = label ? LABEL_INFO[label].badge : '';
    const current = p === ply;
    return (
      <button type="button" data-slot="move"
        aria-current={current ? 'true' : undefined}
        title={label ? LABEL_INFO[label].name : undefined}
        onClick={() => onSelect(p)}
        className={cn(
          'flex min-w-0 cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent px-2 py-1 text-left font-semibold',
          'hover:bg-overlay focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
          current ? 'bg-accent/20 text-fg shadow-[inset_0_0_0_1px_var(--color-accent)]' : 'text-fg/90',
        )}>
        <span className="truncate">{sans[i]}</span>
        {badge && label && <span className={cn('font-bold', LABEL_TEXT[label])}>{badge}</span>}
      </button>
    );
  };

  return (
    <ol aria-label="Move list" ref={listRef}
      className="relative m-0 max-h-64 list-none overflow-y-auto p-0 text-sm tabular-nums lg:max-h-[min(20rem,36dvh)]">
      {pairs.map(i => (
        <li key={i} className="grid grid-cols-[2.5rem_1fr_1fr] items-center py-px odd:bg-raised/50">
          <span className="pl-2 text-xs text-subtle">{i / 2 + 1}.</span>
          {cell(i)}
          {i + 1 < sans.length && cell(i + 1)}
        </li>
      ))}
    </ol>
  );
}
