import { useState } from 'react';
import type { AnalyzedMove, Eval } from '../../analysis/types';
import { winPercent } from '../../analysis/winprob';
import { evalText } from '../../explain/ruleExplainer';
import { cn } from '../kit/cn';
import { LABEL_INFO } from './MoveList';

/** Eval as text from White's point of view: "+1.2", "−0.3", "M3", "−M3"; "#" once mated. */
export function whiteEvalText(e: Eval): string {
  if (e.mate === 0) return '#';
  return evalText(e, 'w');
}

interface Props {
  /** Analysed moves so far, in ply order. */
  moves: AnalyzedMove[];
  /** Total plies in the game, so a partial analysis fills only part of the width. */
  totalPlies: number;
  ply: number;
  onSelect: (ply: number) => void;
  /** Which moves get a mistake dot (inaccuracies, mistakes and blunders only). */
  marked: (m: AnalyzedMove) => boolean;
}

const DOT: Partial<Record<AnalyzedMove['label'], string>> = {
  inaccuracy: 'bg-inaccuracy', mistake: 'bg-mistake', blunder: 'bg-blunder',
};

/** Inline SVG area chart of White's win% per ply, with mistake dots; click to jump to a ply. */
export default function EvalGraph({ moves, totalPlies, ply, onSelect, marked }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  if (moves.length === 0) return null;

  const span = Math.max(1, totalPlies);
  const values = [winPercent(moves[0].evalBefore, 'w'), ...moves.map(m => winPercent(m.evalAfter, 'w'))];
  const x = (i: number) => (i / span) * 100;
  const y = (v: number) => 100 - v;
  const last = values.length - 1;
  const area = `M0,100 ${values.map((v, i) => `L${x(i)},${y(v)}`).join(' ')} L${x(last)},100 Z`;

  const plyAt = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return null;
    const p = Math.round(((e.clientX - r.left) / r.width) * span);
    return Math.min(last, Math.max(0, p));
  };

  const tip = (p: number) => {
    if (p === 0) return `Start ${whiteEvalText(moves[0].evalBefore)}`;
    const m = moves[p - 1];
    const num = `${Math.ceil(p / 2)}${m.color === 'w' ? '.' : '…'}`;
    return `${num} ${m.san}${LABEL_INFO[m.label].badge} ${whiteEvalText(m.evalAfter)}`;
  };

  return (
    <div role="group" aria-label="Evaluation graph"
      className="relative h-20 cursor-pointer rounded-md border border-line bg-[#2a303b] md:h-24"
      onMouseMove={e => setHover(plyAt(e))}
      onMouseLeave={() => setHover(null)}
      onClick={e => { const p = plyAt(e); if (p !== null) onSelect(p); }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="block size-full rounded-md">
        <path d={area} className="fill-[#e9ebef]" />
        <line x1="0" y1="50" x2="100" y2="50" className="stroke-subtle [stroke-dasharray:3_3]" strokeWidth="1"
          vectorEffect="non-scaling-stroke" />
        {ply <= last && (
          <line x1={x(ply)} y1="0" x2={x(ply)} y2="100" className="stroke-accent" strokeWidth="2"
            vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {moves.map((m, i) => (marked(m) && DOT[m.label] ? (
        <span key={m.ply} aria-hidden="true"
          className={cn('pointer-events-none absolute -mt-[5px] -ml-[5px] size-2.5 rounded-full border-2 border-canvas', DOT[m.label])}
          style={{ left: `${x(i + 1)}%`, top: `${y(values[i + 1])}%` }} />
      ) : null))}
      {hover !== null && (
        <div style={{ left: `${x(hover)}%` }}
          className={cn(
            'pointer-events-none absolute bottom-[calc(100%+6px)] z-10 rounded-sm',
            // keep the tip inside the graph near either edge
            x(hover) < 15 ? 'translate-x-0' : x(hover) > 85 ? '-translate-x-full' : '-translate-x-1/2',
            'border border-line-strong bg-raised px-2 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums',
          )}>
          {tip(hover)}
        </div>
      )}
    </div>
  );
}

/**
 * Vertical bar beside the board: White's winning chances at the shown position, White's share
 * at the bottom when the board is seen from White. Empty (neutral) while the position is unanalysed.
 */
export function EvalBar({ value, orientation }: { value?: Eval; orientation: 'white' | 'black' }) {
  const white = value ? winPercent(value, 'w') : 50;
  const text = value ? whiteEvalText(value) : '';
  const whiteAhead = white >= 50;
  const whiteAtBottom = orientation === 'white';
  // the number sits at the end of the bar belonging to the side that is ahead
  const textAtBottom = whiteAhead === whiteAtBottom;
  return (
    <div role="img" aria-label={value ? `Evaluation ${text} (White's view)` : 'Evaluation not available'}
      className={cn('relative flex h-full w-4 overflow-hidden rounded-sm bg-[#3a3f4a] md:w-5',
        whiteAtBottom ? 'flex-col-reverse' : 'flex-col')}>
      <div className="bg-[#e9ebef] transition-[height] duration-300 ease-out motion-reduce:transition-none"
        style={{ height: `${white}%` }} />
      {text && (
        <span aria-hidden="true" className={cn(
          'absolute inset-x-0 text-center text-[9px] leading-none font-bold tabular-nums md:text-[10px]',
          textAtBottom ? 'bottom-1' : 'top-1',
          whiteAhead ? 'text-canvas' : 'text-fg',
        )}>
          {text.replace('+', '')}
        </span>
      )}
    </div>
  );
}
