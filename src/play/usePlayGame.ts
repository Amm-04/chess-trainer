import { Chess, type Move, type Square } from 'chess.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { refreshBackgroundAnalysis } from '../analysis/backgroundAnalyzer';
import type { Color } from '../analysis/types';
import { canMate } from '../chess/material';
import { tcToTag, type TimeControl } from '../chess/timeControl';
import { EngineError, type Engine } from '../engine/engine';
import { LEVELS, pickEngineMove, type LevelNumber } from '../engine/levels';
import { parseGame } from '../import/pgn';
import { playSound, soundForMove } from '../sound/sounds';
import { saveGames } from '../storage/db';
import { aiThinkBudget } from './aiTime';
import {
  createClock, flaggedSide, isLowTime, pressClock, startClock, stopClock, timeLeft, type ClockState,
} from './clock';

export type PlayStatus = 'playing' | 'checkmate' | 'stalemate' | 'draw' | 'resigned' | 'timeout';

export interface PlayClock {
  white: number;
  black: number;
  running: Color | null;
  low: Record<Color, boolean>;
}

const SAVE_ERROR = "Couldn't save this game to your library.";
const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
/** Re-render and flag-check cadence while a clock runs; the time itself comes from timestamps. */
const TICK_MS = 100;

/** Result when `flagged` runs out of time: a loss, or a draw if the opponent has no mating material. */
export function timeoutResult(fen: string, flagged: Color): string {
  const winner = other(flagged);
  if (!canMate(fen, winner)) return '1/2-1/2';
  return winner === 'w' ? '1-0' : '0-1';
}

/** PGN clock comment, whole seconds rounded down: `[%clk h:mm:ss]`. */
function clkComment(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `[%clk ${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}]`;
}

/** Resolves after `ms` (at once if <= 0); rejects with AbortError when `signal` aborts first. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onAbort = () => { clearTimeout(id); reject(new DOMException('Aborted', 'AbortError')); };
    const id = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

/**
 * `getEngine` is read at each new game, so a failed engine is replaced by a fresh one
 * (getSharedEngine does that); call it only from handlers, never during render.
 */
export function usePlayGame(getEngine: () => Engine) {
  const engineGetter = useRef(getEngine);
  engineGetter.current = getEngine;
  const engineRef = useRef<Engine | null>(null);
  const chess = useRef<Chess | null>(null);
  chess.current ??= new Chess();
  const [, setTick] = useState(0);
  const refresh = () => setTick(t => t + 1);
  const [userColor, setUserColor] = useState<Color>('w');
  const [level, setLevel] = useState<LevelNumber>(1);
  const [resigned, setResigned] = useState(false);
  const [training, setTraining] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [engineError, setEngineError] = useState<string | undefined>();
  const [savedGameId, setSavedGameId] = useState<string | undefined>();
  const [saveError, setSaveError] = useState<string | undefined>();
  const abort = useRef<AbortController | null>(null);
  const gen = useRef(0);
  // Current settings, readable from async callbacks without stale closures.
  const cfg = useRef({ color: 'w' as Color, level: 1 as LevelNumber, tc: null as TimeControl | null, training: false });
  const [timeControl, setTimeControl] = useState<TimeControl | null>(null);
  const clock = useRef<ClockState | null>(null);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  const flagged = useRef<Color | null>(null);
  const lowWarned = useRef<Record<Color, boolean>>({ w: false, b: false });
  /** Mover's remaining time after each ply (timed games only), for the PGN's %clk comments. */
  const clks = useRef<number[]>([]);
  const lastMove = useRef<{ from: Square; to: Square } | undefined>(undefined);

  const statusOf = (resignedNow = resigned): PlayStatus => {
    const c = chess.current!;
    if (resignedNow) return 'resigned';
    if (flagged.current) return 'timeout';
    if (c.isCheckmate()) return 'checkmate';
    if (c.isStalemate()) return 'stalemate';
    if (c.isDraw()) return 'draw';
    return 'playing';
  };

  const resultOf = (status: PlayStatus): string | undefined => {
    if (status === 'playing') return undefined;
    if (status === 'draw' || status === 'stalemate') return '1/2-1/2';
    if (status === 'resigned') return cfg.current.color === 'w' ? '0-1' : '1-0';
    if (status === 'timeout') return timeoutResult(chess.current!.fen(), flagged.current!);
    return chess.current!.turn() === 'w' ? '0-1' : '1-0';
  };

  /** PGN Termination tag of a finished game, worded so `endReason` reads it back. */
  const terminationOf = (status: PlayStatus): string | undefined => {
    if (status === 'playing') return undefined;
    if (status === 'timeout') return 'Time forfeit';
    if (status === 'resigned') return `${cfg.current.color === 'w' ? 'White' : 'Black'} resigns`;
    return 'Normal';
  };

  const buildPgn = (result?: string, status: PlayStatus = 'playing'): string => {
    const replay = new Chess();
    const sans = chess.current!.history();
    for (const san of sans) replay.move(san);
    const { color, level: lvl, tc } = cfg.current;
    const me = 'You', bot = `Stockfish level ${lvl}`;
    replay.setHeader('Event', cfg.current.training ? 'Training game' : 'Casual game');
    replay.setHeader('Site', 'Chess Trainer');
    replay.setHeader('Date', today());
    replay.setHeader('White', color === 'w' ? me : bot);
    replay.setHeader('Black', color === 'w' ? bot : me);
    replay.setHeader('Result', result ?? '*');
    replay.setHeader('TimeControl', tcToTag(tc));
    const termination = terminationOf(status);
    if (termination) replay.setHeader('Termination', termination);
    const pgn = replay.pgn();
    if (!tc) return pgn;
    // chess.js keys comments by position, so repeated positions would share one; write the
    // movetext here instead, with a %clk comment after every move
    const tokens = sans.map((san, i) =>
      `${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '...'} ${san} {${clkComment(clks.current[i] ?? 0)}}`);
    const head = pgn.slice(0, pgn.lastIndexOf('\n\n'));
    return `${head}\n\n${[...tokens, result ?? '*'].join(' ')}`;
  };

  const saveFinished = async (result: string, status: PlayStatus, myGen: number) => {
    if (chess.current!.history().length === 0) return; // nothing to save
    const fail = () => { if (gen.current === myGen) setSaveError(SAVE_ERROR); };
    try {
      const parsed = parseGame(buildPgn(result, status), 'play');
      if ('error' in parsed) { fail(); return; }
      const game = parsed.game;
      game.id = `play:${Date.now()}`;
      await saveGames([game]);
      refreshBackgroundAnalysis(); // queue the new game; the hold was released before the save landed
      if (gen.current === myGen) setSavedGameId(game.id);
    } catch {
      fail();
    }
  };

  const stopTicker = () => {
    if (ticker.current !== null) clearInterval(ticker.current);
    ticker.current = null;
  };

  const finishIfOver = (resignedNow = false): boolean => {
    const status = statusOf(resignedNow);
    if (status === 'playing') return false;
    if (clock.current) clock.current = stopClock(clock.current, Date.now());
    stopTicker();
    if (status !== 'checkmate') playSound('end'); // the mating move already played the checkmate cue
    void saveFinished(resultOf(status)!, status, gen.current);
    return true;
  };

  const onFlag = (side: Color) => {
    flagged.current = side;
    cancelSearch();
    finishIfOver();
    refresh();
  };

  const tick = () => {
    const c = clock.current;
    if (!c || c.running === null) return;
    const now = Date.now();
    const side = flaggedSide(c, now);
    if (side) { onFlag(side); return; }
    // only the user's clock warns: the engine's running low is no cue for the user
    if (c.running === cfg.current.color && !lowWarned.current[c.running] && isLowTime(c, c.running, now)) {
      lowWarned.current[c.running] = true;
      playSound('lowtime');
    }
    refresh();
  };

  /** The side to move has run out of time (checked before a move is played); handles it if so. */
  const flagIfOut = (): boolean => {
    const side = clock.current && flaggedSide(clock.current, Date.now());
    if (!side) return false;
    onFlag(side);
    return true;
  };

  /** Bookkeeping after any move: clock, %clk, last-move highlight, sound. */
  const afterMove = (move: Move) => {
    const c = clock.current;
    if (c) {
      const now = Date.now();
      if (c.running === null) {
        // White's first move is untimed; Black's clock starts once it is made
        clock.current = startClock(c, other(move.color), now);
        stopTicker();
        ticker.current = setInterval(tick, TICK_MS);
      } else {
        clock.current = pressClock(c, now);
      }
      clks.current.push(timeLeft(clock.current, move.color, now));
    }
    lastMove.current = { from: move.from, to: move.to };
    playSound(soundForMove(move));
  };

  const runEngine = async () => {
    const engine = engineRef.current!;
    const myGen = gen.current;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const { level: lvl, color } = cfg.current;
    const settings = LEVELS[lvl];
    const fen = chess.current!.fen();
    const startedAt = Date.now();
    const c = clock.current;
    const budget = c && aiThinkBudget({
      remainingMs: timeLeft(c, other(color), startedAt),
      incrementMs: c.tc.incrementMs,
      legalMoves: chess.current!.moves().length,
      level: lvl,
    });
    // timed: Stockfish stops at the level's depth or the movetime, whichever comes first
    // at least 1 ms: Stockfish reads movetime 0 as "no limit"
    const limit = budget ? { movetime: Math.max(1, Math.round(budget.movetimeMs)) } : {};
    setThinking(true);
    try {
      let uci: string | null;
      if (settings.multiPV <= 1) {
        // Skill Level only affects Stockfish's bestmove, so single-line levels ask for it directly
        uci = await engine.bestMove(fen, { depth: settings.depth, skill: settings.skill, ...limit }, ctrl.signal);
      } else {
        // multi-line levels: a full-strength search, then the random-move chance or a weighted
        // pick among the top lines
        const lines = await engine.analyse(fen, { depth: settings.depth, multiPV: settings.multiPV, ...limit },
          undefined, ctrl.signal);
        uci = pickEngineMove(fen, lines, settings);
      }
      if (gen.current !== myGen) return;
      if (!uci) throw new EngineError('The chess engine returned no move.');
      // a quick answer still takes a believable amount of time on the clock
      if (budget) await sleep(budget.minThinkMs - (Date.now() - startedAt), ctrl.signal);
      if (gen.current !== myGen || flagIfOut()) return;
      afterMove(chess.current!.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }));
      setThinking(false);
      refresh();
      finishIfOver();
    } catch (e) {
      if (gen.current !== myGen || isAbort(e)) return;
      // the game can't go on without the engine: freeze the clocks rather than let it lose on time
      if (clock.current) clock.current = stopClock(clock.current, Date.now());
      stopTicker();
      setThinking(false);
      setEngineError(e instanceof EngineError ? e.message : 'The chess engine failed.');
    } finally {
      if (abort.current === ctrl) abort.current = null; // no AI search in progress any more
    }
  };

  const cancelSearch = () => {
    gen.current++;
    abort.current?.abort();
    abort.current = null;
    setThinking(false);
  };

  const newGame = useCallback((
    color: Color | 'random', lvl: LevelNumber, tc: TimeControl | null, opts: { training?: boolean } = {},
  ) => {
    cancelSearch();
    stopTicker();
    const c: Color = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
    chess.current = new Chess();
    const training = !!opts.training;
    const timeCtl = training ? null : tc; // training is always untimed
    cfg.current = { color: c, level: lvl, tc: timeCtl, training };
    setTraining(training);
    clock.current = timeCtl ? createClock(timeCtl) : null;
    flagged.current = null;
    lowWarned.current = { w: false, b: false };
    clks.current = [];
    lastMove.current = undefined;
    setTimeControl(timeCtl);
    setUserColor(c);
    setLevel(lvl);
    setResigned(false);
    setEngineError(undefined);
    setSavedGameId(undefined);
    setSaveError(undefined);
    const engine = engineGetter.current();
    engineRef.current = engine;
    engine.newGame();
    playSound('start');
    refresh();
    if (c === 'b') void runEngine();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const userMove = (from: string, to: string, promotion?: string): boolean => {
    if (thinking || resigned || statusOf() !== 'playing' || chess.current!.turn() !== cfg.current.color) return false;
    if (flagIfOut()) return false;
    let move: Move;
    try {
      move = chess.current!.move({ from, to, promotion: promotion ?? 'q' });
    } catch {
      return false; // silent, as on lichess: the piece just snaps back
    }
    afterMove(move);
    setEngineError(undefined);
    refresh();
    // in training the coach decides when the AI replies (continueGame), so a mistake can be retried
    if (!finishIfOver() && !cfg.current.training) void runEngine();
    return true;
  };

  /** Training: the AI replies now, if it is its move in a game still going. */
  const continueGame = () => {
    if (!cfg.current.training || resigned || statusOf() !== 'playing') return;
    if (chess.current!.turn() === cfg.current.color || abort.current) return;
    void runEngine();
  };

  /** Training: takes back the user's last move, before the AI has replied. True if it did. */
  const takeBack = (): boolean => {
    if (!cfg.current.training || resigned || statusOf() !== 'playing') return false;
    const c = chess.current!;
    const last = c.history({ verbose: true }).at(-1);
    if (!last || last.color !== cfg.current.color || abort.current) return false;
    c.undo();
    const prev = c.history({ verbose: true }).at(-1);
    lastMove.current = prev && { from: prev.from, to: prev.to };
    refresh();
    return true;
  };

  const undo = () => {
    if (cfg.current.tc || resigned || statusOf() !== 'playing') return; // no takebacks against the clock
    const c = chess.current!;
    const floor = cfg.current.color === 'b' ? 1 : 0; // keep the engine's opening move
    if (c.history().length <= floor) return;
    cancelSearch();
    while (c.history().length > floor) {
      c.undo();
      if (c.turn() === cfg.current.color) break;
    }
    const last = c.history({ verbose: true }).at(-1);
    lastMove.current = last && { from: last.from, to: last.to };
    setEngineError(undefined);
    refresh();
  };

  const resign = () => {
    if (resigned || statusOf() !== 'playing') return;
    cancelSearch();
    setResigned(true);
    finishIfOver(true);
  };

  useEffect(() => () => { gen.current++; abort.current?.abort(); stopTicker(); }, []);

  // Background tabs throttle the ticker, so check the flag the moment the tab is shown again.
  const latestTick = useRef(tick);
  latestTick.current = tick;
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') latestTick.current(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const status = statusOf();
  const now = Date.now();
  const ck = clock.current;
  const clockView: PlayClock | null = ck && {
    white: timeLeft(ck, 'w', now),
    black: timeLeft(ck, 'b', now),
    running: ck.running,
    low: { w: isLowTime(ck, 'w', now), b: isLowTime(ck, 'b', now) },
  };
  return {
    fen: chess.current!.fen(),
    history: chess.current!.history(),
    userColor, level, status, result: resultOf(status), thinking, engineError, savedGameId, saveError,
    clock: clockView, timeControl, lastMove: lastMove.current,
    training, newGame, userMove, undo, resign, continueGame, takeBack,
    pgn: () => buildPgn(resultOf(status), status),
  };
}
