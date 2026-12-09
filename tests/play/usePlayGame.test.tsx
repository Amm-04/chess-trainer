import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { timeoutResult, usePlayGame } from '../../src/play/usePlayGame';
import { endReason, parseGame } from '../../src/import/pgn';
import { EngineError, type AnalyseOptions, type Engine } from '../../src/engine/engine';
import type { EngineLine } from '../../src/analysis/types';
import { getGame, store } from '../../src/storage/db';
import { playSound } from '../../src/sound/sounds';

vi.mock('../../src/sound/sounds', async (orig) => ({
  ...await orig<typeof import('../../src/sound/sounds')>(), playSound: vi.fn(),
}));
const sounds = () => vi.mocked(playSound).mock.calls.map(c => c[0]);

const failSave = vi.hoisted(() => ({ on: false }));
vi.mock('../../src/storage/db', async (orig) => {
  const mod = await orig<typeof import('../../src/storage/db')>();
  return { ...mod, saveGames: (g: Parameters<typeof mod.saveGames>[0]) =>
    failSave.on ? Promise.reject(new Error('idb down')) : mod.saveGames(g) };
});

const line = (uci: string): EngineLine => ({ multipv: 1, depth: 1, eval: { cp: 0 }, pv: [uci] });

/** Engine that plays a fixed list of UCI moves, or defers to `handler`. */
class ScriptedEngine implements Engine {
  options: [string, string | number][] = [];
  calls: { kind: 'analyse' | 'bestMove'; fen: string; opts: AnalyseOptions }[] = [];
  handler?: (signal?: AbortSignal) => Promise<EngineLine[]>;
  private i = 0;
  constructor(private script: string[] = []) {}
  async analyse(fen: string, opts: AnalyseOptions, _u?: unknown, signal?: AbortSignal) {
    this.calls.push({ kind: 'analyse', fen, opts });
    if (this.handler) return this.handler(signal);
    return [line(this.script[this.i++])];
  }
  async bestMove(fen: string, opts: AnalyseOptions, signal?: AbortSignal) {
    this.calls.push({ kind: 'bestMove', fen, opts });
    if (this.handler) return (await this.handler(signal))[0]?.pv[0] ?? null;
    return this.script[this.i++];
  }
  setOption(n: string, v: string | number) { this.options.push([n, v]); }
  newGame() {}
  dispose() {}
}

beforeEach(async () => {
  failSave.on = false; vi.mocked(playSound).mockClear(); await clear(store); });

describe('usePlayGame', () => {
  test('user move triggers engine reply; undo reverts both', async () => {
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, null));
    let ok = false;
    act(() => { ok = result.current.userMove('e2', 'e4'); });
    expect(ok).toBe(true);
    await waitFor(() => expect(result.current.history).toEqual(['e4', 'e5']));
    expect(result.current.thinking).toBe(false);
    expect(engine.calls[0]).toMatchObject({ kind: 'bestMove', opts: { depth: 18, skill: 20 } });
    expect(engine.options).toEqual([]);
    act(() => result.current.undo());
    expect(result.current.history).toEqual([]);
    expect(result.current.userMove('e2', 'e5')).toBe(false);
  });

  test('level 8 asks the engine for its bestmove at Skill Level 14', async () => {
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 8, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toEqual(['e4', 'e5']));
    expect(engine.calls).toEqual([{ kind: 'bestMove', fen: expect.any(String), opts: { depth: 10, skill: 14 } }]);
    expect(engine.options).toEqual([]);
  });

  test('a multi-line level analyses at full strength and picks among the lines', async () => {
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 5, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toEqual(['e4', 'e5']));
    expect(engine.calls).toEqual([{ kind: 'analyse', fen: expect.any(String), opts: { depth: 5, multiPV: 2 } }]);
  });

  test('engine plays first when user is Black; undo keeps its first move', async () => {
    const engine = new ScriptedEngine(['e2e4', 'g1f3']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('b', 10, null));
    await waitFor(() => expect(result.current.history).toEqual(['e4']));
    expect(result.current.userColor).toBe('b');
    act(() => { result.current.userMove('e7', 'e5'); });
    await waitFor(() => expect(result.current.history).toEqual(['e4', 'e5', 'Nf3']));
    act(() => result.current.undo());
    expect(result.current.history).toEqual(['e4']);
  });

  test('checkmate detected and game saved', async () => {
    const engine = new ScriptedEngine(['e7e5', 'd8h4']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, null));
    act(() => { result.current.userMove('f2', 'f3'); });
    await waitFor(() => expect(result.current.history).toHaveLength(2));
    act(() => { result.current.userMove('g2', 'g4'); });
    await waitFor(() => expect(result.current.status).toBe('checkmate'));
    expect(result.current.result).toBe('0-1');
    await waitFor(() => expect(result.current.savedGameId).toBeDefined());
    const saved = await getGame(result.current.savedGameId!);
    expect(saved).toMatchObject({
      source: 'play', white: 'You', black: 'Stockfish level 10', result: '0-1',
      sanMoves: ['f3', 'e5', 'g4', 'Qh4#'],
    });
    expect(saved!.id).toMatch(/^play:\d+$/);
    expect(result.current.pgn()).toContain('[Event "Casual game"]');
    expect(saved!.pgn).toContain('[Termination "Normal"]');
    expect(endReason(saved!)).toBe('checkmate');
  });


  test('resign after moves sets status, result and saves', async () => {
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 2, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toHaveLength(2));
    act(() => result.current.resign());
    expect(result.current.status).toBe('resigned');
    expect(result.current.result).toBe('0-1');
    await waitFor(() => expect(result.current.savedGameId).toBeDefined());
    const saved = (await getGame(result.current.savedGameId!))!;
    expect(saved.black).toBe('Stockfish level 2');
    expect(saved.termination).toBe('White resigns');
    expect(endReason(saved)).toBe('resignation');
  });

  test('engine failure is exposed and newGame recovers', async () => {
    const engine = new ScriptedEngine();
    engine.handler = async () => { throw new EngineError('boom'); };
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 5, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.engineError).toBe('boom'));
    expect(result.current.thinking).toBe(false);
    act(() => result.current.newGame('w', 5, null));
    expect(result.current.engineError).toBeUndefined();
    expect(result.current.history).toEqual([]);
  });

  test('newGame re-reads the engine getter, so a dead engine is replaced', async () => {
    const dead = new ScriptedEngine();
    dead.handler = async () => { throw new EngineError('The chess engine stopped unexpectedly.'); };
    const fresh = new ScriptedEngine(['e7e5']);
    let current: Engine = dead;
    const { result } = renderHook(() => usePlayGame(() => current));
    act(() => result.current.newGame('w', 10, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.engineError).toBeDefined());
    current = fresh; // what getSharedEngine() returns once the old worker has failed
    act(() => result.current.newGame('w', 10, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toEqual(['e4', 'e5']));
    expect(fresh.calls).toHaveLength(1);
  });

  test('stale engine reply is ignored after newGame', async () => {
    const engine = new ScriptedEngine();
    let release!: (l: EngineLine[]) => void;
    let seen: AbortSignal | undefined;
    engine.handler = (signal) => { seen = signal; return new Promise(r => { release = r; }); };
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 5, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.thinking).toBe(true));
    act(() => result.current.newGame('w', 5, null));
    expect(seen!.aborted).toBe(true);
    await act(async () => { release([line('e7e5')]); });
    expect(result.current.history).toEqual([]);
    expect(result.current.thinking).toBe(false);
  });

  test('undo while thinking takes back only the user move', async () => {
    const engine = new ScriptedEngine();
    engine.handler = () => new Promise(() => {});
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 5, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.thinking).toBe(true));
    act(() => result.current.undo());
    expect(result.current.history).toEqual([]);
    expect(result.current.thinking).toBe(false);
  });

  test('a failing save sets saveError, cleared by newGame', async () => {
    failSave.on = true;
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 2, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toHaveLength(2));
    act(() => result.current.resign());
    await waitFor(() => expect(result.current.saveError).toBe("Couldn't save this game to your library."));
    expect(result.current.savedGameId).toBeUndefined();
    act(() => result.current.newGame('w', 2, null));
    expect(result.current.saveError).toBeUndefined();
  });
});

const ONE_MINUTE = { initialMs: 60000, incrementMs: 0 };
// fake-indexeddb schedules with setImmediate, so leave that real
const fakeClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('usePlayGame timed', () => {
  afterEach(() => { vi.useRealTimers(); });

  test('unlimited games have no clock', () => {
    const engine = new ScriptedEngine();
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, null));
    expect(result.current.clock).toBeNull();
    expect(result.current.timeControl).toBeNull();
  });

  test('1+0: clock starts after White\'s first move, engine thinks with a budget, user flags', async () => {
    fakeClock();
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, ONE_MINUTE));
    expect(result.current.timeControl).toEqual(ONE_MINUTE);
    expect(result.current.clock).toEqual({ white: 60000, black: 60000, running: null, low: { w: false, b: false } });

    act(() => { result.current.userMove('e2', 'e4'); });
    expect(result.current.clock!.running).toBe('b');
    expect(result.current.lastMove).toEqual({ from: 'e2', to: 'e4' });
    expect(engine.calls[0]).toMatchObject({ kind: 'bestMove', opts: { depth: 18, skill: 20, movetime: 2000 } });

    // level 10 waits at least 0.8 x movetime (1600 ms) before playing its move
    await advance(1000);
    expect(result.current.history).toEqual(['e4']);
    await advance(700);
    expect(result.current.history).toEqual(['e4', 'e5']);
    expect(result.current.lastMove).toEqual({ from: 'e7', to: 'e5' });
    expect(result.current.clock!.running).toBe('w');
    expect(result.current.clock!.black).toBe(58400);

    await advance(61000);
    expect(result.current.status).toBe('timeout');
    expect(result.current.result).toBe('0-1');
    expect(result.current.clock).toMatchObject({ white: 0, running: null, low: { w: true, b: false } });
    expect(result.current.userMove('d2', 'd4')).toBe(false);

    vi.useRealTimers();
    await waitFor(() => expect(result.current.savedGameId).toBeDefined());
    const saved = await getGame(result.current.savedGameId!);
    expect(saved).toMatchObject({ result: '0-1', timeControl: '60', sanMoves: ['e4', 'e5'] });
    expect(saved!.pgn).toContain('[TimeControl "60"]');
    expect(saved!.pgn).toContain('{[%clk 0:01:00]}');
    expect(saved!.pgn).toContain('{[%clk 0:00:58]}');
    expect(saved!.termination).toBe('Time forfeit');
    expect(endReason(saved!)).toBe('timeout');
  });

  test('engine flags while thinking: search aborted, game lost on time', async () => {
    fakeClock();
    const engine = new ScriptedEngine();
    let seen: AbortSignal | undefined;
    engine.handler = (signal) => { seen = signal; return new Promise(() => {}); };
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 5, ONE_MINUTE));
    act(() => { result.current.userMove('e2', 'e4'); });
    expect(engine.calls[0].opts).toEqual({ depth: 5, multiPV: 2, movetime: 2000 });
    await advance(60100);
    expect(seen!.aborted).toBe(true);
    expect(result.current.status).toBe('timeout');
    expect(result.current.result).toBe('1-0');
    expect(result.current.thinking).toBe(false);
  });

  test('undo is a no-op in timed games', async () => {
    fakeClock();
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, ONE_MINUTE));
    act(() => { result.current.userMove('e2', 'e4'); });
    await advance(2000);
    expect(result.current.history).toEqual(['e4', 'e5']);
    act(() => result.current.undo());
    expect(result.current.history).toEqual(['e4', 'e5']);
  });

  test('a timed game\'s PGN carries %clk comments and still imports', async () => {
    fakeClock();
    const engine = new ScriptedEngine(['e7e5', 'b8c6']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, { initialMs: 180000, incrementMs: 2000 }));
    act(() => { result.current.userMove('e2', 'e4'); });
    await advance(8000); // budget 180000/30 + 0.8 x 2000 = 7600 ms; plays after 0.8 of that
    act(() => { result.current.userMove('g1', 'f3'); });
    await advance(8000);
    expect(result.current.history).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    const pgn = result.current.pgn();
    expect(pgn).toContain('[TimeControl "180+2"]');
    expect(pgn.match(/\[%clk \d:\d\d:\d\d\]/g)).toHaveLength(4);
    const parsed = parseGame(pgn, 'play');
    expect('game' in parsed && parsed.game.sanMoves).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect('game' in parsed && parsed.game.timeControl).toBe('180+2');
  });

  test('a new game cancels the running clock', async () => {
    fakeClock();
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, ONE_MINUTE));
    act(() => { result.current.userMove('e2', 'e4'); });
    act(() => result.current.newGame('w', 10, ONE_MINUTE));
    await advance(120000);
    expect(result.current.status).toBe('playing');
    expect(result.current.history).toEqual([]);
    expect(result.current.clock).toEqual({ white: 60000, black: 60000, running: null, low: { w: false, b: false } });
  });
});

describe('usePlayGame timed: robustness', () => {
  afterEach(() => { vi.useRealTimers(); });

  test('an engine failure in a timed game stops the clock and is not saved as a win on time', async () => {
    fakeClock();
    const engine = new ScriptedEngine();
    engine.handler = async () => { throw new EngineError('boom'); };
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, ONE_MINUTE));
    act(() => { result.current.userMove('e2', 'e4'); });
    await advance(0);
    expect(result.current.engineError).toBe('boom');
    expect(result.current.clock!.running).toBeNull();
    const black = result.current.clock!.black;
    await advance(120000);
    expect(result.current.status).toBe('playing');
    expect(result.current.clock!.black).toBe(black);
    vi.useRealTimers();
    await new Promise(r => setTimeout(r, 50));
    expect(result.current.savedGameId).toBeUndefined();
    expect(sounds()).not.toContain('end');
  });

  test('the flag is checked as soon as the tab becomes visible again', async () => {
    fakeClock();
    const engine = new ScriptedEngine();
    engine.handler = () => new Promise(() => {});
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, ONE_MINUTE));
    act(() => { result.current.userMove('e2', 'e4'); });
    // a hidden tab's timers are throttled: time passes without the ticker running
    vi.setSystemTime(Date.now() + 61000);
    expect(result.current.status).toBe('playing');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(result.current.status).toBe('timeout');
    expect(result.current.result).toBe('1-0');
  });

  test('the engine movetime is never 0 (Stockfish would search without limit)', () => {
    fakeClock();
    const engine = new ScriptedEngine();
    engine.handler = () => new Promise(() => {});
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, { initialMs: 2, incrementMs: 0 }));
    act(() => { result.current.userMove('e2', 'e4'); });
    expect(engine.calls[0].opts.movetime).toBe(1);
  });
});

describe('usePlayGame sounds', () => {
  afterEach(() => { vi.useRealTimers(); });

  test("'start' on a new game", () => {
    const { result } = renderHook(() => usePlayGame(() => new ScriptedEngine()));
    act(() => result.current.newGame('w', 10, null));
    expect(sounds()).toEqual(['start']);
  });

  test("a mating move plays 'checkmate' and not 'end'", async () => {
    const engine = new ScriptedEngine(['e7e5', 'd8h4']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, null));
    act(() => { result.current.userMove('f2', 'f3'); });
    await waitFor(() => expect(result.current.history).toHaveLength(2));
    act(() => { result.current.userMove('g2', 'g4'); });
    await waitFor(() => expect(result.current.status).toBe('checkmate'));
    expect(sounds()).toContain('checkmate');
    expect(sounds()).not.toContain('end');
  });

  test("'end' on resign", async () => {
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, null));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toHaveLength(2));
    act(() => result.current.resign());
    expect(sounds().filter(s => s === 'end')).toHaveLength(1);
    expect(sounds().at(-1)).toBe('end');
  });

  test("'end' on timeout", async () => {
    fakeClock();
    const engine = new ScriptedEngine();
    engine.handler = () => new Promise(() => {});
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, ONE_MINUTE));
    act(() => { result.current.userMove('e2', 'e4'); });
    await advance(60100);
    expect(result.current.status).toBe('timeout');
    expect(sounds().filter(s => s === 'end')).toHaveLength(1);
  });

  test("'lowtime' plays once, and only for the user's clock", async () => {
    fakeClock();
    const engine = new ScriptedEngine();
    let n = 0;
    engine.handler = () => (n++ === 0 ? Promise.resolve([line('e7e5')]) : new Promise(() => {}));
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 10, { initialMs: 20000, incrementMs: 0 }));
    act(() => { result.current.userMove('e2', 'e4'); });
    await advance(1000);
    expect(result.current.history).toEqual(['e4', 'e5']);
    const lowtime = () => sounds().filter(s => s === 'lowtime').length;
    expect(lowtime()).toBe(0);
    await advance(11000); // White under 10 s
    expect(result.current.clock!.low.w).toBe(true);
    expect(lowtime()).toBe(1);
    await advance(3000);
    expect(lowtime()).toBe(1);
    act(() => { result.current.userMove('g1', 'f3'); });
    await advance(11000); // the engine's (Black's) clock under 10 s, its search hanging
    expect(result.current.clock!.low.b).toBe(true);
    expect(lowtime()).toBe(1);
    await advance(3000);
    expect(lowtime()).toBe(1);
    expect(result.current.status).toBe('playing');
  });
});

describe('rejected moves', () => {
  test("a rejected move on the user's turn plays no sound", () => {
    const { result } = renderHook(() => usePlayGame(() => new ScriptedEngine(['e7e5'])));
    act(() => result.current.newGame('w', 10, null));
    const before = sounds().length;
    let ok = true;
    act(() => { ok = result.current.userMove('e2', 'e5'); });
    expect(ok).toBe(false);
    expect(sounds().length).toBe(before);
  });
});

describe('timeoutResult', () => {
  test('flagged side loses unless the opponent cannot mate', () => {
    // white flagged; black has only king + knight
    expect(timeoutResult('4k3/8/8/8/8/8/8/n3K2Q w - - 0 1', 'w')).toBe('1/2-1/2');
    // black has a rook
    expect(timeoutResult('4k3/8/8/8/8/8/8/r3K2Q w - - 0 1', 'w')).toBe('0-1');
    expect(timeoutResult('4k3/8/8/8/8/8/8/r3K2Q b - - 0 1', 'b')).toBe('1-0');
  });
});

describe('usePlayGame training', () => {
  test('the AI waits for continueGame, takeBack restores the position, the game is untimed', async () => {
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(() => engine));
    act(() => result.current.newGame('w', 5, { initialMs: 60000, incrementMs: 0 }, { training: true }));
    expect(result.current.training).toBe(true);
    expect(result.current.clock).toBeNull();
    const start = result.current.fen;
    act(() => { result.current.userMove('e2', 'e4'); });
    expect(result.current.history).toEqual(['e4']);
    expect(engine.calls).toHaveLength(0);
    let took = false;
    act(() => { took = result.current.takeBack(); });
    expect(took).toBe(true);
    expect(result.current.fen).toBe(start);
    act(() => { result.current.userMove('d2', 'd4'); });
    act(() => result.current.continueGame());
    await waitFor(() => expect(result.current.history).toEqual(['d4', 'e5']));
    // the AI has replied: nothing of the user's to take back
    act(() => { took = result.current.takeBack(); });
    expect(took).toBe(false);
    expect(result.current.pgn()).toContain('[Event "Training game"]');
  });
});
