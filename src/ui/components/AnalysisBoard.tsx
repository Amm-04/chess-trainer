import { Chess, type Square } from 'chess.js';
import { useEffect, useMemo, useState } from 'react';
import type { EngineLine } from '../../analysis/types';
import { lineToSan, numberedMoves, uciToSquares } from '../../chess/notation';
import type { Engine } from '../../engine/engine';
import { playSound, soundForMove } from '../../sound/sounds';
import Board from './Board';
import { whiteEvalText } from './EvalGraph';

const SHOWN_PLIES = 10;

interface Props {
  fen: string;
  orientation: 'white' | 'black';
  engine: Engine;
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
    engine.analyse(fen, { infinite: true, multiPV: 3 }, show, ctrl.signal)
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
    <div className="review-main">
      <section className="board-col" aria-label="Analysis board">
        <Board fen={fen} orientation={orientation} onMove={play} draggable={!over} lastMove={lastMoves[lastMoves.length - 1]} />
      </section>
      <section className="panel" aria-label="Engine lines">
        <h2 className="move-head">Analysis board</h2>
        <p className="muted">Move pieces freely. The engine keeps searching and updates as it goes deeper.</p>
        {error && <div className="alert" role="alert">{error}</div>}
        {over ? (
          <p>{over}</p>
        ) : (
          <>
            <p className="muted" aria-live="polite">{lines.length > 0 ? `Depth ${lines[0].depth}` : 'Thinking…'}</p>
            <p className="muted">Top 3 moves, evals (White's view):</p>
            <ol className="engine-lines" aria-label="Top engine lines">
              {lines.map(l => {
                const moves = numberedMoves(fen, lineToSan(fen, l.pv.slice(0, SHOWN_PLIES)));
                if (moves.length === 0) return null;
                const [first, ...rest] = moves;
                const { from, to, promotion } = uciToSquares(l.pv[0]);
                return (
                  <li key={l.multipv}>
                    <span className="eval">{whiteEvalText(l.eval)}</span>
                    <span className="line-moves">
                      {first.prefix && `${first.prefix} `}
                      <button type="button" className="line-first" aria-label={`Play ${first.san}`}
                        onClick={() => play(from, to, promotion)}>{first.san}</button>
                      {' '}{rest.map(m => (m.prefix ? `${m.prefix} ${m.san}` : m.san)).join(' ')}
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        )}
        <div className="controls row">
          <button type="button" className="primary" onClick={onClose}>Back to game</button>
          <button type="button" disabled={history.length === 1}
            onClick={() => { setHistory(h => h.slice(0, -1)); setLastMoves(l => l.slice(0, -1)); }}>Undo move</button>
          <button type="button" disabled={history.length === 1}
            onClick={() => { setHistory([startFen]); setLastMoves([undefined]); }}>Reset</button>
        </div>
      </section>
    </div>
  );
}
