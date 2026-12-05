import { useEffect, useRef } from 'react';
import { cn } from '../kit/cn';

/** The game's moves as numbered White/Black pairs; keeps the latest move in view. */
export default function PlayMoveList({ history }: { history: string[] }) {
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history.length]);

  const pairs: { n: number; w: string; b?: string }[] = [];
  for (let i = 0; i < history.length; i += 2) pairs.push({ n: i / 2 + 1, w: history[i], b: history[i + 1] });
  const last = history.length - 1;

  const cell = (san: string | undefined, ply: number) => (
    <span
      aria-current={ply === last ? 'true' : undefined}
      className={cn('truncate rounded-sm px-2 py-0.5 font-semibold', ply === last ? 'bg-accent/18 text-fg' : 'text-fg/90')}
    >
      {san ?? ''}
    </span>
  );

  return (
    <div ref={scroller} className="max-h-64 min-h-24 overflow-y-auto lg:max-h-[min(22rem,40dvh)]">
      {history.length === 0 && <p className="m-0 px-1 py-3 text-sm text-muted">No moves yet.</p>}
      <ol aria-label="Move list" className="m-0 list-none p-0 text-sm tabular-nums">
        {pairs.map(p => (
          <li key={p.n} className="grid grid-cols-[2.5rem_1fr_1fr] items-center py-px odd:bg-raised/50">
            <span className="pl-2 text-xs text-subtle">{p.n}.</span>
            {cell(p.w, (p.n - 1) * 2)}
            {cell(p.b, (p.n - 1) * 2 + 1)}
          </li>
        ))}
      </ol>
    </div>
  );
}
