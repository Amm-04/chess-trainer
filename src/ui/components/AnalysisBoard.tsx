import { Chess, type Square } from 'chess.js';
import { useEffect, useMemo, useState } from 'react';
import type { EngineLine } from '../../analysis/types';
import { lineToSan, numberedMoves, uciToSquares } from '../../chess/notation';
import type { Engine } from '../../engine/engine';
import { playSound, soundForMove } from '../../sound/sounds';
import { Button } from '../kit/Button';
import Board from './Board';
import { whiteEvalText } from './EvalGraph';

const SHOWN_PLIES = 10;

interface Props {
  fen: string;
  orientation: 'white' | 'black';
  /** Read for each search (from effects only), so a failed engine is replaced. */
  engine: () => Engine;
  onClose: () => void;
}

function gameOverText(fen: string): string | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return 'Checkmate.';
  if (c.isStalemate()) return 'Stalemate.';
  if (c.isDraw()) return 'Draw.';
  return null;
}

/**
 * Free-move board from `fen`. The engine searches each position without a depth limit
 * (MultiPV 3); the search is aborted whenever the position changes and when the board closes.
 */
export default function AnalysisBoard({ fen: startFen, orientation, engine, onClose }: Props) {
  const [history, setHistory] = useState<string[]>([startFen]);
  const [lastMoves, setLastMoves] = useState<({ from: Square; to: Square } | undefined)[]>([undefined]);
  const fen = history[history.length - 1];
  const [result, setResult] = useState<{ fen: string; lines: EngineLine[] } | null>(null);
  const [failure, setFailure] = useState<{ fen: string; message: string } | null>(null);
  const over = useMemo(() => gameOverText(fen), [fen]);

  useEffect(() => {
    if (over) return;
    const ctrl = new AbortController();
    const show = (lines: EngineLine[]) => {
      if (!ctrl.signal.aborted && lines.length > 0) setResult({ fen, lines });
    };
    engine().analyse(fen, { infinite: true, multiPV: 3 }, show, ctrl.signal)
      .then(show)
      .catch((e: unknown) => {
        if (ctrl.signal.aborted || (e as { name?: string })?.name === 'AbortError') return;
        setFailure({ fen, message: e instanceof Error ? e.message : 'The chess engine failed.' });
      });
    return () => ctrl.abort();
  }, [fen, engine, over]);

  const play = (from: string, to: string, promotion?: string): boolean => {
    try {
      const c = new Chess(fen);
      const m = c.move({ from, to, promotion });
      playSound(soundForMove(m));
      setHistory(h => [...h, c.fen()]);
      setLastMoves(l => [...l, { from: from as Square, to: to as Square }]);
      return true;
    } catch {
      return false;
    }
  };

  const lines = result?.fen === fen ? result.lines : [];
  const error = failure?.fen === fen ? failure.message : null;

  return (
    <div className="mx-auto grid w-full max-w-[1320px] gap-5 pt-4 md:gap-6 md:p-6 md:pt-4 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start xl:gap-8">
      <section aria-label="Analysis board"
        className="mx-auto w-full md:max-w-[min(34rem,calc(100dvh-11rem))] xl:mx-0 xl:justify-self-end [&_.board]:max-w-none md:[&_.board]:rounded-md">
        <Board fen={fen} orientation={orientation} onMove={play} draggable={!over} lastMove={lastMoves[lastMoves.length - 1]} />
      </section>
      <section aria-label="Engine lines" className="mx-4 flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 md:mx-auto md:w-full md:max-w-2xl xl:max-w-none">
        <header className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-base font-semibold text-fg">Analysis board</h2>
          <p className="m-0 text-xs text-muted tabular-nums" aria-live="polite">
            {over ? '' : lines.length > 0 ? `Depth ${lines[0].depth}` : 'Thinking…'}
          </p>
        </header>
        <p className="m-0 text-sm text-muted">Move pieces freely. The engine keeps searching and updates as it goes deeper.</p>
        {error && (
          <p role="alert" className="m-0 rounded-md border border-danger/45 bg-danger/12 px-3 py-2 text-sm text-danger-fg">{error}</p>
        )}
        {over ? (
          <p className="m-0 font-semibold">{over}</p>
        ) : (
          <>
            <p className="m-0 text-xs font-semibold text-muted">Top 3 moves, evals (White's view):</p>
            <ol aria-label="Top engine lines" className="m-0 flex list-none flex-col gap-1.5 p-0">
              {lines.map(l => {
                const moves = numberedMoves(fen, lineToSan(fen, l.pv.slice(0, SHOWN_PLIES)));
                if (moves.length === 0) return null;
                const [first, ...rest] = moves;
                const { from, to, promotion } = uciToSquares(l.pv[0]);
                return (
                  <li key={l.multipv} className="flex items-baseline gap-3 rounded-md bg-raised px-2.5 py-2 text-sm">
                    <span className="min-w-12 font-bold tabular-nums">{whiteEvalText(l.eval)}</span>
                    <span className="min-w-0 text-muted tabular-nums">
                      {first.prefix && `${first.prefix} `}
                      <button type="button" data-slot="line-first" aria-label={`Play ${first.san}`}
                        onClick={() => play(from, to, promotion)}
                        className="cursor-pointer rounded-sm border border-line-strong bg-overlay px-1.5 py-px font-semibold text-fg hover:border-accent focus-visible:outline-2 focus-visible:outline-accent">
                        {first.san}
                      </button>
                      {' '}{rest.map(m => (m.prefix ? `${m.prefix} ${m.san}` : m.san)).join(' ')}
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        )}
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          <Button size="sm" variant="primary" onClick={onClose}>Back to game</Button>
          <Button size="sm" disabled={history.length === 1}
            onClick={() => { setHistory(h => h.slice(0, -1)); setLastMoves(l => l.slice(0, -1)); }}>Undo move</Button>
          <Button size="sm" disabled={history.length === 1}
            onClick={() => { setHistory([startFen]); setLastMoves([undefined]); }}>Reset</Button>
        </div>
      </section>
    </div>
  );
}
