import { Chess } from 'chess.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Color } from '../analysis/types';
import { EngineError, type Engine } from '../engine/engine';
import { LEVELS, pickEngineMove, type LevelNumber } from '../engine/levels';
import { parseGame } from '../import/pgn';
import { saveGames } from '../storage/db';

export type PlayStatus = 'playing' | 'checkmate' | 'stalemate' | 'draw' | 'resigned';

const SAVE_ERROR = "Couldn't save this game to your library.";
const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

function today(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

export function usePlayGame(engine: Engine) {
  const chess = useRef<Chess | null>(null);
  chess.current ??= new Chess();
  const [, setTick] = useState(0);
  const refresh = () => setTick(t => t + 1);
  const [userColor, setUserColor] = useState<Color>('w');
  const [level, setLevel] = useState<LevelNumber>(1);
  const [resigned, setResigned] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [engineError, setEngineError] = useState<string | undefined>();
  const [savedGameId, setSavedGameId] = useState<string | undefined>();
  const [saveError, setSaveError] = useState<string | undefined>();
  const abort = useRef<AbortController | null>(null);
  const gen = useRef(0);
  // Current settings, readable from async callbacks without stale closures.
  const cfg = useRef({ color: 'w' as Color, level: 1 as LevelNumber });

  const statusOf = (resignedNow = resigned): PlayStatus => {
    const c = chess.current!;
    if (resignedNow) return 'resigned';
    if (c.isCheckmate()) return 'checkmate';
    if (c.isStalemate()) return 'stalemate';
    if (c.isDraw()) return 'draw';
    return 'playing';
  };

  const resultOf = (status: PlayStatus): string | undefined => {
    if (status === 'playing') return undefined;
    if (status === 'draw' || status === 'stalemate') return '1/2-1/2';
    if (status === 'resigned') return cfg.current.color === 'w' ? '0-1' : '1-0';
    return chess.current!.turn() === 'w' ? '0-1' : '1-0';
  };

  const buildPgn = (result?: string): string => {
    const replay = new Chess();
    for (const san of chess.current!.history()) replay.move(san);
    const { color, level: lvl } = cfg.current;
    const me = 'You', bot = `Stockfish level ${lvl}`;
    replay.setHeader('Event', 'Casual game');
    replay.setHeader('Site', 'Chess Trainer');
    replay.setHeader('Date', today());
    replay.setHeader('White', color === 'w' ? me : bot);
    replay.setHeader('Black', color === 'w' ? bot : me);
    replay.setHeader('Result', result ?? '*');
    return replay.pgn();
  };

  const saveFinished = async (result: string, myGen: number) => {
    if (chess.current!.history().length === 0) return; // nothing to save
    const fail = () => { if (gen.current === myGen) setSaveError(SAVE_ERROR); };
    try {
      const parsed = parseGame(buildPgn(result), 'play');
      if ('error' in parsed) { fail(); return; }
      const game = parsed.game;
      game.id = `play:${Date.now()}`;
      await saveGames([game]);
      if (gen.current === myGen) setSavedGameId(game.id);
    } catch {
      fail();
    }
  };

  const finishIfOver = (resignedNow = false): boolean => {
    const status = statusOf(resignedNow);
    if (status === 'playing') return false;
    void saveFinished(resultOf(status)!, gen.current);
    return true;
  };

  const runEngine = async () => {
    const myGen = gen.current;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const settings = LEVELS[cfg.current.level];
    const fen = chess.current!.fen();
    setThinking(true);
    try {
      let uci: string | null;
      if (settings.multiPV <= 1) {
        // Skill Level only affects Stockfish's bestmove, so single-line levels ask for it directly
        uci = await engine.bestMove(fen, { depth: settings.depth, skill: settings.skill }, ctrl.signal);
      } else {
        // multi-line levels: a full-strength search, then the random-move chance or a weighted
        // pick among the top lines
        const lines = await engine.analyse(fen, { depth: settings.depth, multiPV: settings.multiPV }, undefined, ctrl.signal);
        uci = pickEngineMove(fen, lines, settings);
      }
      if (gen.current !== myGen) return;
      if (!uci) throw new EngineError('The chess engine returned no move.');
      chess.current!.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      setThinking(false);
      refresh();
      finishIfOver();
    } catch (e) {
      if (gen.current !== myGen || isAbort(e)) return;
      setThinking(false);
      setEngineError(e instanceof EngineError ? e.message : 'The chess engine failed.');
    }
  };

  const cancelSearch = () => {
    gen.current++;
    abort.current?.abort();
    abort.current = null;
    setThinking(false);
  };

  const newGame = useCallback((color: Color | 'random', lvl: LevelNumber) => {
    cancelSearch();
    const c: Color = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
    chess.current = new Chess();
    cfg.current = { color: c, level: lvl };
    setUserColor(c);
    setLevel(lvl);
    setResigned(false);
    setEngineError(undefined);
    setSavedGameId(undefined);
    setSaveError(undefined);
    engine.newGame();
    refresh();
    if (c === 'b') void runEngine();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  const userMove = (from: string, to: string, promotion?: string): boolean => {
    if (thinking || resigned || statusOf() !== 'playing' || chess.current!.turn() !== cfg.current.color) return false;
    try {
      chess.current!.move({ from, to, promotion: promotion ?? 'q' });
    } catch {
      return false;
    }
    setEngineError(undefined);
    refresh();
    if (!finishIfOver()) void runEngine();
    return true;
  };

  const undo = () => {
    if (resigned || statusOf() !== 'playing') return;
    const c = chess.current!;
    const floor = cfg.current.color === 'b' ? 1 : 0; // keep the engine's opening move
    if (c.history().length <= floor) return;
    cancelSearch();
    while (c.history().length > floor) {
      c.undo();
      if (c.turn() === cfg.current.color) break;
    }
    setEngineError(undefined);
    refresh();
  };

  const resign = () => {
    if (resigned || statusOf() !== 'playing') return;
    cancelSearch();
    setResigned(true);
    finishIfOver(true);
  };

  useEffect(() => () => { gen.current++; abort.current?.abort(); }, []);

  const status = statusOf();
  return {
    fen: chess.current!.fen(),
    history: chess.current!.history(),
    userColor, level, status, result: resultOf(status), thinking, engineError, savedGameId, saveError,
    newGame, userMove, undo, resign,
    pgn: () => buildPgn(resultOf(status)),
  };
}
