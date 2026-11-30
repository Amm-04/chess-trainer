import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { usePlayGame } from '../../src/play/usePlayGame';
import { EngineError, type AnalyseOptions, type Engine } from '../../src/engine/engine';
import type { EngineLine } from '../../src/analysis/types';
import { getGame, store } from '../../src/storage/db';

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
  failSave.on = false; await clear(store); });

describe('usePlayGame', () => {
  test('user move triggers engine reply; undo reverts both', async () => {
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('w', 10));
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
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('w', 8));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toEqual(['e4', 'e5']));
    expect(engine.calls).toEqual([{ kind: 'bestMove', fen: expect.any(String), opts: { depth: 10, skill: 14 } }]);
    expect(engine.options).toEqual([]);
  });

  test('a multi-line level analyses at full strength and picks among the lines', async () => {
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('w', 5));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toEqual(['e4', 'e5']));
    expect(engine.calls).toEqual([{ kind: 'analyse', fen: expect.any(String), opts: { depth: 5, multiPV: 2 } }]);
  });

  test('engine plays first when user is Black; undo keeps its first move', async () => {
    const engine = new ScriptedEngine(['e2e4', 'g1f3']);
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('b', 10));
    await waitFor(() => expect(result.current.history).toEqual(['e4']));
    expect(result.current.userColor).toBe('b');
    act(() => { result.current.userMove('e7', 'e5'); });
    await waitFor(() => expect(result.current.history).toEqual(['e4', 'e5', 'Nf3']));
    act(() => result.current.undo());
    expect(result.current.history).toEqual(['e4']);
  });

  test('checkmate detected and game saved', async () => {
    const engine = new ScriptedEngine(['e7e5', 'd8h4']);
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('w', 10));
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
  });


  test('resign after moves sets status, result and saves', async () => {
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('w', 2));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toHaveLength(2));
    act(() => result.current.resign());
    expect(result.current.status).toBe('resigned');
    expect(result.current.result).toBe('0-1');
    await waitFor(() => expect(result.current.savedGameId).toBeDefined());
    expect((await getGame(result.current.savedGameId!))!.black).toBe('Stockfish level 2');
  });

  test('engine failure is exposed and newGame recovers', async () => {
    const engine = new ScriptedEngine();
    engine.handler = async () => { throw new EngineError('boom'); };
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('w', 5));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.engineError).toBe('boom'));
    expect(result.current.thinking).toBe(false);
    act(() => result.current.newGame('w', 5));
    expect(result.current.engineError).toBeUndefined();
    expect(result.current.history).toEqual([]);
  });

  test('stale engine reply is ignored after newGame', async () => {
    const engine = new ScriptedEngine();
    let release!: (l: EngineLine[]) => void;
    let seen: AbortSignal | undefined;
    engine.handler = (signal) => { seen = signal; return new Promise(r => { release = r; }); };
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('w', 5));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.thinking).toBe(true));
    act(() => result.current.newGame('w', 5));
    expect(seen!.aborted).toBe(true);
    await act(async () => { release([line('e7e5')]); });
    expect(result.current.history).toEqual([]);
    expect(result.current.thinking).toBe(false);
  });

  test('undo while thinking takes back only the user move', async () => {
    const engine = new ScriptedEngine();
    engine.handler = () => new Promise(() => {});
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('w', 5));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.thinking).toBe(true));
    act(() => result.current.undo());
    expect(result.current.history).toEqual([]);
    expect(result.current.thinking).toBe(false);
  });

  test('a failing save sets saveError, cleared by newGame', async () => {
    failSave.on = true;
    const engine = new ScriptedEngine(['e7e5']);
    const { result } = renderHook(() => usePlayGame(engine));
    act(() => result.current.newGame('w', 2));
    act(() => { result.current.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.history).toHaveLength(2));
    act(() => result.current.resign());
    await waitFor(() => expect(result.current.saveError).toBe("Couldn't save this game to your library."));
    expect(result.current.savedGameId).toBeUndefined();
    act(() => result.current.newGame('w', 2));
    expect(result.current.saveError).toBeUndefined();
  });
});
