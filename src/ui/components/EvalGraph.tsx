import { useState } from 'react';
import type { AnalyzedMove, Eval } from '../../analysis/types';
import { winPercent } from '../../analysis/winprob';
import { evalText } from '../../explain/ruleExplainer';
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

const MARKED = new Set(['inaccuracy', 'mistake', 'blunder']);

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
    <div className="eval-graph" role="group" aria-label="Evaluation graph"
      onMouseMove={e => setHover(plyAt(e))}
      onMouseLeave={() => setHover(null)}
      onClick={e => { const p = plyAt(e); if (p !== null) onSelect(p); }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={area} className="eval-area" />
        <line x1="0" y1="50" x2="100" y2="50" className="eval-mid" vectorEffect="non-scaling-stroke" />
        {ply <= last && (
          <line x1={x(ply)} y1="0" x2={x(ply)} y2="100" className="eval-cursor" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {moves.map((m, i) => (marked(m) && MARKED.has(m.label) ? (
        <span key={m.ply} aria-hidden="true" className={`eval-dot label-${m.label}`}
          style={{ left: `${x(i + 1)}%`, top: `${y(values[i + 1])}%` }} />
      ) : null))}
      {hover !== null && (
        <div className="eval-tip" style={{ left: `${x(hover)}%` }}>{tip(hover)}</div>
      )}
    </div>
  );
}
