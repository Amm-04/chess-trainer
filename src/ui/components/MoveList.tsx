import { useEffect, useRef } from 'react';
import type { AnalyzedMove, MoveLabel } from '../../analysis/types';

/** Display name and move-list badge for each label (good moves get no badge). */
export const LABEL_INFO: Record<MoveLabel, { name: string; badge: string }> = {
  best: { name: 'Best', badge: '★' },
  good: { name: 'Good', badge: '' },
  inaccuracy: { name: 'Inaccuracy', badge: '?!' },
  mistake: { name: 'Mistake', badge: '?' },
  blunder: { name: 'Blunder', badge: '??' },
};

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
    const el = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [ply]);

  const pairs: number[] = [];
  for (let i = 0; i < sans.length; i += 2) pairs.push(i);

  const cell = (i: number) => {
    const p = i + 1;
    const label = moves[i]?.label;
    const badge = label ? LABEL_INFO[label].badge : '';
    return (
      <button type="button" className={`move${label ? ` label-${label}` : ''}`}
        aria-current={p === ply ? 'true' : undefined}
        title={label ? LABEL_INFO[label].name : undefined}
        onClick={() => onSelect(p)}>
        {sans[i]}{badge && <span className="badge">{badge}</span>}
      </button>
    );
  };

  return (
    <ol className="review-moves" aria-label="Move list" ref={listRef}>
      {pairs.map(i => (
        <li key={i}>
          <span className="num">{i / 2 + 1}.</span>
          {cell(i)}
          {i + 1 < sans.length && cell(i + 1)}
        </li>
      ))}
    </ol>
  );
}
