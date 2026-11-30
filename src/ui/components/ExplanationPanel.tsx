import type { AnalyzedMove, Color } from '../../analysis/types';
import { numberedMoves, uciToSan } from '../../chess/notation';
import { evalText } from '../../explain/ruleExplainer';
import { whiteEvalText } from './EvalGraph';
import { LABEL_INFO } from './MoveList';

/** An engine line being stepped through on the board. `idx` plies of it are played. */
export interface LineView {
  title: string;
  start: string;    // FEN the line starts from
  fens: string[];   // FEN after each ply
  sans: string[];
  ucis: string[];
  idx: number;
}

export const isMistake = (m: AnalyzedMove) =>
  m.label === 'inaccuracy' || m.label === 'mistake' || m.label === 'blunder';

interface Props {
  ply: number;
  san?: string;             // SAN of the move at `ply` (known before it is analysed)
  move?: AnalyzedMove;      // its analysis, once available
  userColor: Color;
  showExplanation: boolean; // false for the opponent's moves unless "both sides" is on
  line: LineView | null;
  canShowLine: boolean;
  onShowLine: () => void;
  onLineStep: (delta: number) => void;
  onLineBack: () => void;
  canTry: boolean;
  tryHint?: string;
  onTryIt: () => void;
  prevMistake?: number;
  nextMistake?: number;
  onGoto: (ply: number) => void;
}

function safeSan(fen: string, uci: string): string | null {
  try { return uciToSan(fen, uci); } catch { return null; }
}

function Assessment({ m, showExplanation }: { m: AnalyzedMove; showExplanation: boolean }) {
  if (isMistake(m)) {
    if (m.explanation && showExplanation) {
      return (
        <div className="explanation">
          <p className="cost">{m.explanation.cost}</p>
          <h3>Why it's wrong</h3>
          <p>{m.explanation.why}</p>
          {m.explanation.better && <p className="better">{m.explanation.better}</p>}
        </div>
      );
    }
    if (!showExplanation) {
      return (
        <p className="muted">
          Explanations for your opponent's moves are hidden. Turn on "Show both sides" in Settings to see them.
        </p>
      );
    }
    return <p>Evaluation: {whiteEvalText(m.evalBefore)} → {whiteEvalText(m.evalAfter)}.</p>;
  }
  if (m.label === 'best') {
    return <p>This is the engine's top move. Evaluation: {whiteEvalText(m.evalAfter)}.</p>;
  }
  const best = m.bestLines[0];
  const bestSan = best?.pv[0] ? safeSan(m.fenBefore, best.pv[0]) : null;
  return (
    <p>
      A good move. Evaluation: {whiteEvalText(m.evalAfter)}.
      {best && bestSan && ` The engine slightly preferred ${bestSan} (${evalText(best.eval, m.color)}).`}
    </p>
  );
}

function LineStepper({ line, onLineStep, onLineBack }: Pick<Props, 'onLineStep' | 'onLineBack'> & { line: LineView }) {
  const moves = numberedMoves(line.start, line.sans);
  return (
    <div className="line-view">
      <h3>{line.title}</h3>
      <p className="line-moves">
        {moves.map((mv, i) => (
          <span key={i} className={i + 1 === line.idx ? 'current' : i + 1 > line.idx ? 'ahead' : undefined}>
            {mv.prefix ? `${mv.prefix} ${mv.san}` : mv.san}
          </span>
        ))}
      </p>
      <div className="controls row">
        <button type="button" aria-label="Previous line move" disabled={line.idx === 0}
          onClick={() => onLineStep(-1)}>‹</button>
        <button type="button" aria-label="Next line move" disabled={line.idx === line.fens.length}
          onClick={() => onLineStep(1)}>›</button>
        <button type="button" onClick={onLineBack}>Back</button>
      </div>
    </div>
  );
}

/** Right-hand panel: the selected move, its label and explanation, and the line / try-it actions. */
export default function ExplanationPanel(p: Props) {
  const { ply, san, move: m, userColor } = p;
  const mover: Color = m?.color ?? (ply % 2 === 1 ? 'w' : 'b');
  const who = mover === userColor ? 'you' : 'your opponent';
  const side = mover === 'w' ? 'White' : 'Black';
  const badge = m ? LABEL_INFO[m.label].badge : '';

  return (
    <section className="panel explain-panel" aria-label="Move explanation">
      {ply === 0 || !san ? (
        <>
          <h2 className="move-head">Starting position</h2>
          <p className="muted">Use ← → or click a move to step through the game.</p>
        </>
      ) : (
        <>
          <h2 className="move-head">{`Move ${Math.ceil(ply / 2)} (${who}, ${side}): ${san}${badge}`}</h2>
          {m ? (
            <>
              <p className="chips">
                <span className={`chip label-${m.label}`}>{LABEL_INFO[m.label].name}</span>
                {m.missedWin && <span className="chip missed-win">Missed win</span>}
              </p>
              <Assessment m={m} showExplanation={p.showExplanation} />
            </>
          ) : (
            <p className="muted">Not analysed yet.</p>
          )}
        </>
      )}

      {p.line ? (
        <LineStepper line={p.line} onLineStep={p.onLineStep} onLineBack={p.onLineBack} />
      ) : (
        <div className="controls row">
          <button type="button" onClick={p.onShowLine} disabled={!p.canShowLine}>Show line ▶</button>
          <button type="button" onClick={p.onTryIt} disabled={!p.canTry} title={p.tryHint}>Try it</button>
        </div>
      )}

      <div className="controls row mistake-nav">
        <button type="button" disabled={p.prevMistake === undefined}
          onClick={() => p.prevMistake !== undefined && p.onGoto(p.prevMistake)}>‹ Prev mistake</button>
        <button type="button" disabled={p.nextMistake === undefined}
          onClick={() => p.nextMistake !== undefined && p.onGoto(p.nextMistake)}>Next mistake ›</button>
      </div>
    </section>
  );
}
