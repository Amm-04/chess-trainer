import { Chess } from 'chess.js';
import { START_FEN } from '../chess/notation';
import { EngineError } from '../engine/engine';
import type { Engine } from '../engine/engine';
import { materialSwing } from '../explain/detectors';
import type { Explanation } from '../explain/types';
import { ANALYSIS_VERSION } from './types';
import type { AnalyzedMove, Color, Eval, EngineLine, GameAnalysis, MoveLabel } from './types';
import { classify, gameAccuracy, isMissedWin, moveAccuracy, winPercent } from './winprob';

export interface AnalyzeInput { gameId: string; startFen?: string; sanMoves: string[]; userColor: Color | null }

export interface AnalyzeOptions {
  depth: number;
  explainer?: (m: AnalyzedMove, all: AnalyzedMove[]) => Explanation | undefined;
  onProgress?: (partial: GameAnalysis, done: number, total: number) => void;
  signal?: AbortSignal;
}

interface PositionResult { eval: Eval; lines: EngineLine[] }
interface MoveSkeleton { san: string; uci: string; color: Color }

const LABELS: MoveLabel[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
const emptyCounts = (): Record<MoveLabel, number> =>
  Object.fromEntries(LABELS.map(l => [l, 0])) as Record<MoveLabel, number>;

/** Terminal eval for checkmate/stalemate (only these skip the engine), else undefined. */
function terminalEval(chess: Chess): Eval | undefined {
  if (chess.isCheckmate()) return { mate: 0, matedSide: chess.turn() };
  if (chess.isStalemate()) return { cp: 0 };
  return undefined;
}

export async function analyzeGame(input: AnalyzeInput, engine: Engine, opts: AnalyzeOptions): Promise<GameAnalysis> {
  const startFen = input.startFen ?? START_FEN;
  const chess = new Chess(startFen);
  const fens = [chess.fen()];
  const moves: MoveSkeleton[] = [];
  for (const san of input.sanMoves) {
    const color = chess.turn();
    const m = chess.move(san);
    moves.push({ san: m.san, uci: m.from + m.to + (m.promotion ?? ''), color });
    fens.push(chess.fen());
  }
  const total = fens.length;
  const results: PositionResult[] = [];
  const explained = new Map<number, Explanation | undefined>();

  const build = (final = false): GameAnalysis => {
    const built: AnalyzedMove[] = [];
    const perColor: Record<Color, number[]> = { w: [], b: [] };
    const counts = { w: emptyCounts(), b: emptyCounts() };
    for (let i = 0; i < moves.length && i + 1 < results.length; i++) {
      const { color, san, uci } = moves[i];
      const before = results[i];
      const after = results[i + 1];
      const winBefore = winPercent(before.eval, color);
      const winAfter = winPercent(after.eval, color);
      const winLoss = Math.max(0, winBefore - winAfter);
      const bestLine = before.lines[0];
      const label = classify({ playedUci: uci, bestUci: bestLine?.pv[0] ?? '', winLoss });
      perColor[color].push(moveAccuracy(winBefore, winAfter));
      counts[color][label]++;
      built.push({
        ply: i + 1, color, san, uci,
        fenBefore: fens[i], fenAfter: fens[i + 1],
        evalBefore: before.eval, evalAfter: after.eval,
        bestLines: before.lines,
        replyLine: after.lines[0],
        label, winLoss,
        missedWin: bestLine
          ? isMissedWin(bestLine, { label, evalAfter: after.eval }, color, materialSwing(fens[i], bestLine.pv, color))
          : false,
      });
      const m = built[built.length - 1];
      if (opts.explainer && (label === 'inaccuracy' || label === 'mistake' || label === 'blunder')) {
        // computed once, as soon as both positions of the move are known
        if (!explained.has(i)) explained.set(i, opts.explainer(m, built));
        m.explanation = explained.get(i);
      }
    }
    return {
      gameId: input.gameId, depth: opts.depth, version: ANALYSIS_VERSION, complete: final, userColor: input.userColor,
      moves: built,
      accuracy: { w: gameAccuracy(perColor.w), b: gameAccuracy(perColor.b) },
      counts,
    };
  };

  try {
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const pos = new Chess(fens[i]);
      const terminal = terminalEval(pos);
      if (terminal) {
        results.push({ eval: terminal, lines: [] });
      } else {
        const side = pos.turn();
        const multiPV = input.userColor === null || input.userColor === side ? 3 : 1;
        const lines = await engine.analyse(fens[i], { depth: opts.depth, multiPV }, undefined, opts.signal);
        if (lines.length === 0) throw new EngineError('The chess engine returned no analysis.');
        results.push({ eval: lines[0].eval, lines });
      }
      opts.onProgress?.(build(), i + 1, total);
    }
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') opts.onProgress?.(build(), results.length, total);
    throw e;
  }
  return build(true);
}
