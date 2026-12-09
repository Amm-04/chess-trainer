import { Chess, type Square } from 'chess.js';
import type { AnalyzedMove, Color, Eval, EngineLine, MoveLabel } from '../analysis/types';
import { classify, gameAccuracy, isMissedWin, moveAccuracy, winPercent } from '../analysis/winprob';
import { pieceName } from '../chess/material';
import { uciToSan, uciToSquares } from '../chess/notation';
import { findFork, mateIn, materialSwing } from '../explain/detectors';
import { explain } from '../explain/ruleExplainer';
import type { Arrow } from '../explain/types';

/*
 * The training coach's judgement, from engine lines only. Everything here is pure: the hook
 * (useCoach) runs the searches and hands the lines in. Explanations come from the rule
 * explainer, so the coach never claims anything the engine line does not show.
 */

export type CoachStyle = 'guide' | 'coach' | 'quiet';

/** Coach searches stop at this depth or this many milliseconds, whichever comes first. */
export const COACH_SEARCH = { depth: 14, movetime: 1200 } as const;

export const LABEL_TEXT: Record<MoveLabel, string> = {
  best: 'Best move', good: 'Good move', inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder',
};

const ERRORS: MoveLabel[] = ['inaccuracy', 'mistake', 'blunder'];
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const sideOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

function safeSan(fen: string, uci: string): string | null {
  try { return uciToSan(fen, uci); } catch { return null; }
}

function arrowOf(uci: string, kind: Arrow['kind']): Arrow {
  const { from, to } = uciToSquares(uci);
  return { from, to, kind };
}

function terminalEval(chess: Chess): Eval | undefined {
  if (chess.isCheckmate()) return { mate: 0, matedSide: chess.turn() };
  if (chess.isStalemate() || chess.isDraw()) return { cp: 0 };
  return undefined;
}

/**
 * The user's move as an analysed move, from the lines of the position before it (MultiPV,
 * best first) and of the position after it (empty when the game ended with the move).
 */
export function buildMove(
  fenBefore: string, uci: string, before: EngineLine[], after: EngineLine[], ply: number,
): AnalyzedMove {
  const chess = new Chess(fenBefore);
  const color = chess.turn();
  const m = chess.move(uciToSquares(uci));
  const fenAfter = chess.fen();
  const evalBefore = before[0]?.eval ?? { cp: 0 };
  const evalAfter = terminalEval(chess) ?? after[0]?.eval ?? evalBefore;
  const winBefore = winPercent(evalBefore, color);
  const winAfter = winPercent(evalAfter, color);
  const winLoss = Math.max(0, winBefore - winAfter);
  const bestLine = before[0];
  const label = classify({ playedUci: m.from + m.to + (m.promotion ?? ''), bestUci: bestLine?.pv[0] ?? '', winLoss });
  return {
    ply, color, san: m.san, uci: m.from + m.to + (m.promotion ?? ''),
    fenBefore, fenAfter, evalBefore, evalAfter,
    bestLines: before,
    replyLine: terminalEval(chess) ? undefined : after[0],
    label, winLoss,
    missedWin: bestLine
      ? isMissedWin(bestLine, { label, evalAfter }, color, materialSwing(fenBefore, bestLine.pv, color))
      : false,
  };
}

export interface LegendItem { kind: Arrow['kind']; san: string; text: string }

export interface Feedback {
  label: MoveLabel;
  headline: string;
  why?: string;
  better?: string;
  arrows: Arrow[];
  legend: LegendItem[];
}

const LEGEND_TEXT: Partial<Record<Arrow['kind'], string>> = {
  played: 'you played', best: 'better', reply: 'their reply',
};

/** What the coach says about the user's move, with arrows matching the words. */
export function feedbackFor(m: AnalyzedMove, previous?: Pick<AnalyzedMove, 'uci' | 'fenBefore'>): Feedback {
  const bestUci = m.bestLines[0]?.pv[0];
  const bestSan = bestUci ? safeSan(m.fenBefore, bestUci) : null;
  if (m.label === 'best') return { label: m.label, headline: 'Best move.', arrows: [], legend: [] };
  if (m.label === 'good') {
    if (!bestUci || !bestSan) return { label: m.label, headline: 'Good move.', arrows: [], legend: [] };
    return {
      label: m.label,
      headline: `Good move. The engine's top choice was ${bestSan}.`,
      arrows: [arrowOf(bestUci, 'best')],
      legend: [{ kind: 'best', san: bestSan, text: 'top choice' }],
    };
  }
  const ex = explain(m, { perspective: 'you', previous });
  const legend: LegendItem[] = [];
  for (const a of ex.arrows) {
    const fen = a.kind === 'reply' ? m.fenAfter : m.fenBefore;
    const uci = a.kind === 'played' ? m.uci : a.kind === 'best' ? bestUci : m.replyLine?.pv[0];
    const san = uci ? safeSan(fen, uci) : null;
    if (san) legend.push({ kind: a.kind, san, text: LEGEND_TEXT[a.kind] ?? '' });
  }
  return {
    label: m.label,
    headline: `${LABEL_TEXT[m.label]}. ${ex.cost}`,
    why: ex.why,
    better: ex.better || undefined,
    arrows: ex.arrows,
    legend,
  };
}

/** Whether the coach stops the game for a retry after a move with this label. */
export function pausesOn(style: CoachStyle, label: MoveLabel): boolean {
  if (style === 'guide') return ERRORS.includes(label);
  if (style === 'coach') return label === 'mistake' || label === 'blunder';
  return false;
}

export interface Critical { kind: 'mate' | 'win' | 'only-move'; message: string }

/**
 * A moment worth stopping to think: the user can mate, can win material with one clearly best
 * move, or has only one move that holds. `lines` are the position's MultiPV lines, best first.
 */
export function criticalMoment(fen: string, lines: EngineLine[], color: Color): Critical | null {
  const best = lines[0];
  if (!best || best.pv.length === 0) return null;
  if (mateIn(best.eval, color) !== null) {
    return { kind: 'mate', message: 'Critical moment: there is a checkmate here. Can you find it?' };
  }
  const winBest = winPercent(best.eval, color);
  const second = lines[1];
  const gap = second ? winBest - winPercent(second.eval, color) : Infinity;
  if (materialSwing(fen, best.pv, color) >= 2 && winBest >= 60 && gap >= 10) {
    return { kind: 'win', message: "Critical moment: there's a tactic here that wins material." };
  }
  if (second && gap >= 20) {
    return { kind: 'only-move', message: 'Careful: only one move holds your position here.' };
  }
  return null;
}

export interface Hint { text: string; square?: Square; arrow?: Arrow }

/** Three hints, each giving away more: the idea, the piece, the move. Empty without a line. */
export function hintLadder(fen: string, lines: EngineLine[], color: Color): Hint[] {
  const uci = lines[0]?.pv[0];
  const san = uci ? safeSan(fen, uci) : null;
  if (!uci || !san) return [];
  const { from, to } = uciToSquares(uci);
  const chess = new Chess(fen);
  const piece = chess.get(from);
  const critical = criticalMoment(fen, lines, color);
  let idea: string;
  if (critical?.kind === 'mate') idea = 'Look for a checkmate. Start with checks.';
  else if (critical?.kind === 'win') {
    const after = new Chess(fen);
    after.move(uciToSquares(uci));
    const fork = findFork(after.fen(), to);
    if (fork && after.get(to)?.color === color) idea = 'Look for a fork: one piece attacking two at once.';
    else if (chess.get(to) && chess.get(to)!.color !== color) idea = "There's a piece you can win. Look at your captures.";
    else idea = 'A move here wins material. Look for checks, captures and threats.';
  } else if (critical?.kind === 'only-move') {
    idea = 'Most moves lose ground here. First ask: what is your opponent threatening?';
  } else {
    idea = 'No tactic here. Look for the move that improves your worst-placed piece.';
  }
  return [
    { text: idea },
    { text: `Move your ${piece ? pieceName(piece.type) : 'piece'} on ${from}.`, square: from },
    { text: `Play ${san}.`, square: from, arrow: arrowOf(uci, 'hint') },
  ];
}

/**
 * The position with the other side to move (a "null move"), used to ask what the side that
 * just moved now threatens. Null when the side to move is in check, where passing is illegal.
 */
export function nullMoveFen(fen: string): string | null {
  try {
    if (new Chess(fen).inCheck()) return null;
  } catch {
    return null;
  }
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  const flipped = parts.join(' ');
  try {
    new Chess(flipped);
  } catch {
    return null;
  }
  return flipped;
}

export interface Threat { san: string; text: string; arrow: Arrow }

/** What the opponent would do if the user passed: mate, or a line winning ≥ 2 points. */
export function threatFrom(nullFen: string, lines: EngineLine[], userColor: Color): Threat | null {
  const best = lines[0];
  const uci = best?.pv[0];
  const san = uci ? safeSan(nullFen, uci) : null;
  if (!best || !uci || !san) return null;
  const opp = other(userColor);
  if (sideOf(nullFen) !== opp) return null;
  const n = mateIn(best.eval, opp);
  if (n !== null) {
    const text = n === 1
      ? `Your opponent threatens ${san}, checkmate.`
      : `Your opponent threatens checkmate in ${n}, starting with ${san}.`;
    return { san, text, arrow: arrowOf(uci, 'threat') };
  }
  const gain = materialSwing(nullFen, best.pv, opp);
  if (gain >= 2) {
    return { san, text: `Your opponent threatens ${san}, winning material.`, arrow: arrowOf(uci, 'threat') };
  }
  return null;
}

export interface FirstTry {
  ply: number; san: string; label: MoveLabel; winLoss: number; accuracy: number; feedback: Feedback;
}

export interface TrainingReport {
  /** Accuracy of the user's first tries, 0-100. */
  accuracy: number;
  counts: Record<MoveLabel, number>;
  retries: number;
  hints: number;
  /** The first try that cost the most, when any was an error. */
  biggest?: FirstTry;
}

export function firstTryOf(m: AnalyzedMove, feedback: Feedback): FirstTry {
  const winBefore = winPercent(m.evalBefore, m.color);
  const winAfter = winPercent(m.evalAfter, m.color);
  return {
    ply: m.ply, san: m.san, label: m.label, winLoss: m.winLoss,
    accuracy: moveAccuracy(winBefore, winAfter), feedback,
  };
}

export function reportOf(tries: FirstTry[], retries: number, hints: number): TrainingReport {
  const counts: Record<MoveLabel, number> = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  for (const t of tries) counts[t.label]++;
  const errors = tries.filter(t => ERRORS.includes(t.label));
  const biggest = errors.reduce<FirstTry | undefined>((b, t) => (!b || t.winLoss > b.winLoss ? t : b), undefined);
  return { accuracy: gameAccuracy(tries.map(t => t.accuracy)), counts, retries, hints, biggest };
}
