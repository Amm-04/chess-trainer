import type { AnalyzedMove, Color } from '../../analysis/types';
import { numberedMoves, uciToSan } from '../../chess/notation';
import type { Motif } from '../../explain/types';
import { Badge } from '../kit/Badge';
import { Button } from '../kit/Button';
import { cn } from '../kit/cn';
import { whiteEvalText } from './EvalGraph';
import { LABEL_INFO, LABEL_TEXT, LabelIcon } from './MoveList';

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

/** Short name of what went wrong, shown as a badge beside the explanation. */
export const MOTIF_NAME: Record<Motif, string> = {
  'allowed-mate': 'Allows mate',
  'missed-mate': 'Missed mate',
  'hung-piece': 'Hangs a piece',
  fork: 'Fork',
  pin: 'Pin',
  'material-loss': 'Loses material',
  positional: 'Positional',
};

function safeSan(fen: string, uci: string): string | null {
  try { return uciToSan(fen, uci); } catch { return null; }
}

function Assessment({ m, showExplanation }: { m: AnalyzedMove; showExplanation: boolean }) {
  if (isMistake(m)) {
    if (m.explanation && showExplanation) {
      return (
        <div className="flex flex-col gap-2.5">
          <p className="m-0 font-semibold text-fg">{m.explanation.cost}</p>
          <div className="flex flex-col gap-1">
            <h3 className="m-0 text-xs font-semibold text-muted">Why it's wrong</h3>
            <p className="m-0 text-fg/90">{m.explanation.why}</p>
          </div>
          {m.explanation.better && (
            <p className="m-0 rounded-md border border-best/30 bg-best/10 px-3 py-2 text-[#b9e4c9]">
              {m.explanation.better}
            </p>
          )}
        </div>
      );
    }
    if (!showExplanation) {
      return (
        <p className="m-0 text-sm text-muted">
          Explanations for your opponent's moves are hidden. Turn on "Show both sides" in Settings to see them.
        </p>
      );
    }
    return <p className="m-0">Evaluation (White's view): {whiteEvalText(m.evalBefore)} → {whiteEvalText(m.evalAfter)}.</p>;
  }
  if (m.label === 'best') {
    return <p className="m-0">This is the engine's top move. Evaluation (White's view): {whiteEvalText(m.evalAfter)}.</p>;
  }
  const best = m.bestLines[0];
  const bestSan = best?.pv[0] ? safeSan(m.fenBefore, best.pv[0]) : null;
  return (
    <p className="m-0">
      A good move. Evaluation (White's view): {whiteEvalText(m.evalAfter)}.
      {best && bestSan && ` The engine slightly preferred ${bestSan} (${whiteEvalText(best.eval)}).`}
    </p>
  );
}

function LineStepper({ line, onLineStep, onLineBack }: Pick<Props, 'onLineStep' | 'onLineBack'> & { line: LineView }) {
  const moves = numberedMoves(line.start, line.sans);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-raised/60 p-3">
      <h3 className="m-0 text-xs font-semibold text-muted">{line.title}</h3>
      <p className="m-0 flex flex-wrap gap-x-2 gap-y-1 text-sm tabular-nums">
        {moves.map((mv, i) => (
          <span key={i} className={cn(
            'rounded-sm px-1',
            i + 1 === line.idx ? 'bg-accent font-semibold text-accent-fg' : i + 1 > line.idx ? 'text-muted' : 'text-fg',
          )}>
            {mv.prefix ? `${mv.prefix} ${mv.san}` : mv.san}
          </span>
        ))}
      </p>
      <div className="flex items-center gap-2">
        <Button size="sm" aria-label="Previous line move" disabled={line.idx === 0}
          onClick={() => onLineStep(-1)}>‹</Button>
        <Button size="sm" aria-label="Next line move" disabled={line.idx === line.fens.length}
          onClick={() => onLineStep(1)}>›</Button>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={onLineBack}>Back</Button>
      </div>
    </div>
  );
}

/** The selected move: its label, motif and explanation, and the line / try-it / mistake navigation. */
export default function ExplanationPanel(p: Props) {
  const { ply, san, move: m, userColor } = p;
  const mover: Color = m?.color ?? (ply % 2 === 1 ? 'w' : 'b');
  const who = mover === userColor ? 'you' : 'your opponent';
  const side = mover === 'w' ? 'White' : 'Black';
  const badge = m ? LABEL_INFO[m.label].badge : '';
  const motif = m?.explanation && p.showExplanation ? MOTIF_NAME[m.explanation.motif] : null;

  return (
    <section aria-label="Move explanation" className="flex flex-col rounded-lg border border-line bg-surface">
      <div className="flex flex-col gap-3 px-4 py-4">
        {ply === 0 || !san ? (
          <>
            <h2 className="m-0 text-base font-semibold text-fg">Starting position</h2>
            <p className="m-0 text-sm text-muted">Use ← → or click a move to step through the game.</p>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              {m && (
                <p className={cn('m-0 flex items-center gap-2 text-lg font-bold tracking-tight', LABEL_TEXT[m.label])}>
                  <LabelIcon label={m.label} className="size-6 text-xs" />
                  {LABEL_INFO[m.label].name}
                </p>
              )}
              <h2 className="m-0 text-sm font-semibold text-muted">
                {`Move ${Math.ceil(ply / 2)} (${who}, ${side}): ${san}${badge}`}
              </h2>
              {(motif || m?.missedWin) && (
                <p className="m-0 flex flex-wrap gap-1.5">
                  {motif && <Badge variant={m!.label}>{motif}</Badge>}
                  {m?.missedWin && <Badge variant="missed-win">Missed win</Badge>}
                </p>
              )}
            </div>
            {m ? <Assessment m={m} showExplanation={p.showExplanation} /> : <p className="m-0 text-sm text-muted">Not analysed yet.</p>}
          </>
        )}

        {p.line ? (
          <LineStepper line={p.line} onLineStep={p.onLineStep} onLineBack={p.onLineBack} />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={p.onShowLine} disabled={!p.canShowLine}>Show line ▶</Button>
            <Button size="sm" onClick={p.onTryIt} disabled={!p.canTry} title={p.tryHint}>Try it</Button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2.5">
        <Button size="sm" variant="ghost" disabled={p.prevMistake === undefined}
          onClick={() => p.prevMistake !== undefined && p.onGoto(p.prevMistake)}>‹ Prev mistake</Button>
        <Button size="sm" variant="ghost" disabled={p.nextMistake === undefined}
          onClick={() => p.nextMistake !== undefined && p.onGoto(p.nextMistake)}>Next mistake ›</Button>
      </div>
    </section>
  );
}
