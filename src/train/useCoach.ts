import { Chess } from 'chess.js';
import { useEffect, useRef, useState } from 'react';
import type { AnalyzedMove, Color, EngineLine } from '../analysis/types';
import { playLine, uciToSan, uciToSquares } from '../chess/notation';
import type { Engine } from '../engine/engine';
import type { Arrow } from '../explain/types';
import type { usePlayGame } from '../play/usePlayGame';
import type { Highlight } from '../ui/components/Board';
import {
  buildMove, COACH_SEARCH, criticalMoment, feedbackFor, firstTryOf, hintLadder, nullMoveFen, pausesOn, reportOf,
  threatFrom, type CoachStyle, type Critical, type Feedback, type FirstTry, type Hint, type Threat, type TrainingReport,
} from './coach';

type Game = ReturnType<typeof usePlayGame>;

/** Plies of the punishing line "Show me" plays after the user's move, and the pace. */
const SHOW_PLIES = 6;
const SHOW_STEP_MS = 800;

const isAbort = (e: unknown) => (e as { name?: string })?.name === 'AbortError';
function sanOf(fen: string, uci: string): string | null {
  try { return uciToSan(fen, uci); } catch { return null; }
}
const sideOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/** Ply number (1 = White's first move) of the move about to be played from `fen`. */
function plyAt(fen: string): number {
  const full = Number(fen.split(' ')[5]) || 1;
  return (full - 1) * 2 + (sideOf(fen) === 'w' ? 1 : 2);
}

interface Position { fen: string; lines: EngineLine[]; critical: Critical | null; hints: Hint[] }

export interface CoachState {
  /** The coach is judging the user's last move. */
  judging: boolean;
  /** Shown before the user's move (Guide only). */
  critical: Critical | null;
  /** Hints revealed so far for this position. */
  hints: Hint[];
  canHint: boolean;
  feedback: Feedback | null;
  /** The feedback's arrows are on the board (until retry, continue or the next move). */
  showingArrows: boolean;
  /** The game is stopped for a retry. */
  paused: boolean;
  threat: Threat | null;
  /** The position "Show me" is playing through, or null. */
  previewFen: string | null;
  report: TrainingReport | null;
  /** Legend chip the user is pointing at: only that arrow is drawn. */
  focus: Arrow['kind'] | null;
  arrows: Arrow[];
  highlights: Partial<Record<string, Highlight>>;
  error: string | null;
  /** After an Undo: the engine's best move in the position you went back to. */
  best: { san: string; text: string } | null;
  canUndo: boolean;
}

/**
 * Runs the training coach around a game from usePlayGame: searches each position on the
 * user's turn (for hints and critical moments), judges each user move, pauses for retries,
 * and looks for threats after the AI's moves. Call `reset()` before every new game.
 */
export function useCoach(game: Game, style: CoachStyle, getEngine: () => Engine) {
  const gameRef = useRef(game);
  gameRef.current = game;
  const styleRef = useRef(style);
  styleRef.current = style;
  const gen = useRef(0);
  const abort = useRef<AbortController>(new AbortController());
  const before = useRef(new Map<string, Promise<EngineLine[]>>());
  const threatAsked = useRef(new Set<string>());
  const tries = useRef(new Map<number, FirstTry>());
  const retried = useRef(new Set<number>());
  const counters = useRef({ retries: 0, hints: 0 });
  const judgedMove = useRef<AnalyzedMove | null>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [position, setPosition] = useState<Position | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const [judging, setJudging] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [showingArrows, setShowingArrows] = useState(false);
  const [paused, setPaused] = useState(false);
  const [threat, setThreat] = useState<{ fen: string; threat: Threat } | null>(null);
  const [previewFen, setPreviewFen] = useState<string | null>(null);
  const [focus, setFocus] = useState<Arrow['kind'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Set by Undo: show the best move in the position the user went back to, until they move. */
  const [showBest, setShowBest] = useState(false);

  const search = (fen: string, multiPV: number) =>
    getEngine().analyse(fen, { ...COACH_SEARCH, multiPV }, undefined, abort.current.signal);

  /** The lines of a position, searched once per game and shared. */
  const linesFor = (fen: string): Promise<EngineLine[]> => {
    let p = before.current.get(fen);
    if (!p) {
      p = search(fen, 2);
      p.catch(() => before.current.delete(fen)); // a failed search may be retried
      before.current.set(fen, p);
    }
    return p;
  };

  const stopShow = () => {
    if (showTimer.current !== null) clearTimeout(showTimer.current);
    showTimer.current = null;
    setPreviewFen(null);
  };

  const reset = () => {
    gen.current++;
    abort.current.abort();
    abort.current = new AbortController();
    before.current = new Map();
    threatAsked.current = new Set();
    tries.current = new Map();
    retried.current = new Set();
    counters.current = { retries: 0, hints: 0 };
    judgedMove.current = null;
    stopShow();
    setPosition(null);
    setHintsShown(0);
    setJudging(false);
    setFeedback(null);
    setShowingArrows(false);
    setPaused(false);
    setThreat(null);
    setFocus(null);
    setError(null);
    setShowBest(false);
  };

  useEffect(() => () => { gen.current++; abort.current.abort(); stopShow(); }, []);

  const active = game.training && game.status === 'playing';
  const userTurn = active && !game.thinking && sideOf(game.fen) === game.userColor;

  // The user's turn: search the position for hints and critical moments, and (after an AI move)
  // ask what the AI now threatens.
  useEffect(() => {
    if (!userTurn || judging || paused) return;
    const fen = game.fen;
    const myGen = gen.current;
    if (position?.fen !== fen) {
      linesFor(fen).then(lines => {
        if (gen.current !== myGen || gameRef.current.fen !== fen) return;
        const color = sideOf(fen);
        setPosition({ fen, lines, critical: criticalMoment(fen, lines, color), hints: hintLadder(fen, lines, color) });
        setHintsShown(0);
      }, e => { if (!isAbort(e) && gen.current === myGen) setError('The coach could not analyse this position.'); });
    }
    const aiJustMoved = game.history.length > 0 && sideOf(fen) === game.userColor;
    if (styleRef.current !== 'quiet' && aiJustMoved && !threatAsked.current.has(fen)) {
      threatAsked.current.add(fen);
      const nullFen = nullMoveFen(fen);
      if (nullFen) {
        search(nullFen, 1).then(lines => {
          if (gen.current !== myGen || gameRef.current.fen !== fen) return;
          const t = threatFrom(nullFen, lines, game.userColor);
          if (t) setThreat({ fen, threat: t });
        }, () => { /* a missing threat warning is no reason to stop the game */ });
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userTurn, game.fen, judging, paused]);

  /** Plays the user's move through the coach. Same contract as usePlayGame's userMove. */
  const userMove = (from: string, to: string, promotion?: string): boolean => {
    const g = gameRef.current;
    if (!g.training) return g.userMove(from, to, promotion);
    if (judging || paused || previewFen) return false;
    const fenBefore = g.fen;
    let uci: string;
    let fenAfter: string;
    try {
      const m = new Chess(fenBefore).move({ from, to, promotion: promotion ?? 'q' });
      uci = m.from + m.to + (m.promotion ?? '');
      fenAfter = m.after;
    } catch {
      return false;
    }
    if (!g.userMove(from, to, promotion)) return false;
    const myGen = gen.current;
    const ply = plyAt(fenBefore);
    setShowBest(false);
    setFeedback(null);
    setShowingArrows(false);
    setFocus(null);
    setJudging(true);
    void (async () => {
      try {
        const beforeLines = await linesFor(fenBefore);
        const over = new Chess(fenAfter).isGameOver();
        const afterLines = over ? [] : await search(fenAfter, 1);
        if (gen.current !== myGen) return;
        const m = buildMove(fenBefore, uci, beforeLines, afterLines, ply);
        const fb = feedbackFor(m);
        judgedMove.current = m;
        if (!tries.current.has(ply) && !retried.current.has(ply)) tries.current.set(ply, firstTryOf(m, fb));
        setFeedback(fb);
        setShowingArrows(styleRef.current !== 'quiet' && fb.arrows.length > 0);
        setJudging(false);
        if (over) return;
        if (pausesOn(styleRef.current, m.label)) setPaused(true);
        else gameRef.current.continueGame();
      } catch (e) {
        if (gen.current !== myGen || isAbort(e)) return;
        // without the coach the game still goes on
        setJudging(false);
        setError('The coach could not judge that move.');
        gameRef.current.continueGame();
      }
    })();
    return true;
  };

  const retry = () => {
    if (!paused) return;
    const m = judgedMove.current;
    stopShow();
    if (!gameRef.current.takeBack()) return;
    counters.current.retries++;
    if (m) retried.current.add(m.ply);
    setPaused(false);
    setFeedback(null);
    setShowingArrows(false);
    setFocus(null);
    // the position is the one before the move again: show its hints from scratch
    setPosition(null);
  };

  const userPlies = game.history.length - (game.userColor === 'b' ? 1 : 0); // the AI's first move stays
  const canUndo = game.training && game.status === 'playing' && !judging && !previewFen && userPlies > 0;

  /**
   * Takes back the user's last move (and the AI's reply, if made), paused or not, and shows the
   * engine's best move in that position. Counts as a retry in the report.
   */
  const undo = () => {
    if (!canUndo) return;
    stopShow();
    gameRef.current.undo();
    counters.current.retries++;
    setPaused(false);
    setFeedback(null);
    setShowingArrows(false);
    setFocus(null);
    setPosition(null);
    setShowBest(true);
  };

  const continueGame = () => {
    if (!paused) return;
    stopShow();
    setPaused(false);
    setShowingArrows(false);
    setFocus(null);
    gameRef.current.continueGame();
  };

  /** Plays the user's move and the punishing line on the board, then returns to the position. */
  const showMe = () => {
    const m = judgedMove.current;
    if (!m || !feedback || feedback.label === 'best' || feedback.label === 'good') return;
    stopShow();
    const line = [m.uci, ...(m.replyLine?.pv ?? []).slice(0, SHOW_PLIES)];
    const fens = playLine(m.fenBefore, line);
    if (fens.length === 0) return;
    const myGen = gen.current;
    setPreviewFen(m.fenBefore);
    let i = 0;
    const step = () => {
      if (gen.current !== myGen) return;
      if (i >= fens.length) {
        showTimer.current = setTimeout(() => { showTimer.current = null; setPreviewFen(null); }, SHOW_STEP_MS);
        return;
      }
      setPreviewFen(fens[i++]);
      showTimer.current = setTimeout(step, SHOW_STEP_MS);
    };
    showTimer.current = setTimeout(step, SHOW_STEP_MS / 2);
  };

  const position0 = position?.fen === game.fen && userTurn ? position : null;
  const hints = style === 'quiet' ? [] : (position0?.hints ?? []).slice(0, hintsShown);
  const canHint = style !== 'quiet' && !!position0 && hintsShown < position0.hints.length && !judging && !paused;
  const requestHint = () => {
    if (!canHint) return;
    counters.current.hints++;
    setHintsShown(n => n + 1);
  };

  const bestUci = showBest && position0 ? position0.lines[0]?.pv[0] : undefined;
  const bestSan = bestUci ? sanOf(position0!.fen, bestUci) : null;
  const best = bestUci && bestSan
    ? { san: bestSan, text: `The engine's best move here is ${bestSan}.`, arrow: { ...uciToSquares(bestUci), kind: 'best' as const } }
    : null;

  const threatNow = style !== 'quiet' && threat?.fen === game.fen && userTurn ? threat.threat : null;

  // the feedback's arrows belong to the position right after the user's move: they go once the AI replies
  const arrowsOn = showingArrows && (paused || game.fen === judgedMove.current?.fenAfter);
  let arrows: Arrow[] = [];
  const highlights: Partial<Record<string, Highlight>> = {};
  if (!previewFen) {
    if (arrowsOn && feedback) arrows = feedback.arrows.filter(a => focus === null || a.kind === focus);
    else {
      if (best) arrows.push(best.arrow);
      const hintArrow = hints.at(-1)?.arrow;
      if (hintArrow && !best) arrows.push(hintArrow);
      if (threatNow) arrows.push(threatNow.arrow);
    }
    const sq = hints.at(-1)?.square;
    if (sq && !arrowsOn) highlights[sq] = 'hint';
  } else {
    // during "Show me", mark the move that was just played in the line
    const m = judgedMove.current;
    if (m && previewFen === m.fenAfter) arrows = [{ ...uciToSquares(m.uci), kind: 'played' }];
  }

  const over = game.training && game.status !== 'playing' && !judging;
  const report = over && tries.current.size > 0
    ? reportOf([...tries.current.values()], counters.current.retries, counters.current.hints)
    : null;

  const state: CoachState = {
    judging,
    critical: style === 'guide' ? position0?.critical ?? null : null,
    hints, canHint, feedback, showingArrows: arrowsOn, paused, threat: threatNow, previewFen, report, focus,
    arrows, highlights, error,
    best: best && { san: best.san, text: best.text }, canUndo,
  };
  return { ...state, reset, userMove, retry, continueGame, showMe, requestHint, setFocus, undo };
}
