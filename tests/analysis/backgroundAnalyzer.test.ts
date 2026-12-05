import { afterEach, describe, expect, test, vi } from 'vitest';
import { BACKGROUND_DEPTH, createBackgroundAnalyzer, type BackgroundAnalyzer } from '../../src/analysis/backgroundAnalyzer';
import type { GameAnalysis } from '../../src/analysis/types';
import { EngineError, type AnalyseOptions, type Engine } from '../../src/engine/engine';
import { holdEngine } from '../../src/engine/foreground';
import type { ImportedGame } from '../../src/import/pgn';
import type { UsernameLists } from '../../src/storage/settings';
import { FakeEngine } from '../fixtures/fakeEngine';
import { SCHOLAR, scholarFixture } from '../fixtures/scholar';

const game = (id: string, date: string): ImportedGame => ({
  id, site: 'lichess', white: 'alice', black: 'bob', result: '1-0', date,
  sanMoves: SCHOLAR, pgn: '', importedAt: 0, source: 'paste',
});

/** FakeEngine (scholar lines) that can run a hook just before a search starts. */
class HookedEngine extends FakeEngine {
  beforeSearch: (() => void) | null = null;
  fail: Error | null = null;
  emptyOnce = false;
  constructor() { super(scholarFixture().map); }
  override analyse(fen: string, opts: AnalyseOptions, u?: Parameters<Engine['analyse']>[2], signal?: AbortSignal) {
    const hook = this.beforeSearch;
    this.beforeSearch = null;
    hook?.();
    if (this.fail) return Promise.reject(this.fail);
    if (this.emptyOnce) { this.emptyOnce = false; return Promise.resolve([]); }
    return super.analyse(fen, opts, u, signal);
  }
}

interface Harness {
  analyzer: BackgroundAnalyzer;
  engine: HookedEngine;
  engineGetter: ReturnType<typeof vi.fn>;
  saved: GameAnalysis[];
  games: ImportedGame[];
  analysed: Set<string>;
  settings: { enabled: boolean; names: UsernameLists };
  onSave: ((a: GameAnalysis) => void) | null;
  saveError: Error | null;
}

let current: Harness | null = null;
const releases: (() => void)[] = [];
const hold = () => { const r = holdEngine(); releases.push(r); return r; };

function setup(games: ImportedGame[], analysed: string[] = []): Harness {
  const engine = new HookedEngine();
  const h: Harness = {
    analyzer: null as unknown as BackgroundAnalyzer,
    engine,
    engineGetter: vi.fn(() => engine),
    saved: [],
    games,
    analysed: new Set(analysed),
    settings: { enabled: true, names: { chesscom: [], lichess: [] } },
    onSave: null,
    saveError: null,
  };
  h.analyzer = createBackgroundAnalyzer({
    engine: h.engineGetter as () => Engine,
    listGames: async () => [...h.games],
    analysedIds: async () => new Set(h.analysed),
    save: async a => { if (h.saveError) throw h.saveError; h.saved.push(a); if (a.complete) h.analysed.add(a.gameId); h.onSave?.(a); },
    gameExists: async id => h.games.some(g => g.id === id),
    names: () => h.settings.names,
    enabled: () => h.settings.enabled,
  });
  current = h;
  return h;
}

const settle = async (h: Harness, state: string) =>
  vi.waitFor(() => expect(h.analyzer.status().state).toBe(state));

afterEach(() => {
  current?.analyzer.dispose();
  current = null;
  for (const r of releases.splice(0)) r();
});

describe('background analyzer', () => {
  test('analyses 2 unanalysed games newest-first and saves complete analyses at depth 12', async () => {
    const h = setup([game('newer', '2024.05.02'), game('older', '2024.05.01')]);
    expect(h.analyzer.status()).toEqual({ state: 'idle', done: 0, total: 0, skipped: 0 });
    h.analyzer.start();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['newer', 'older']);
    expect(h.saved.every(a => a.complete && a.depth === BACKGROUND_DEPTH)).toBe(true);
    expect(BACKGROUND_DEPTH).toBe(12);
    expect(h.engine.calls.every(c => c.opts.depth === 12)).toBe(true);
    // nobody's names listed: the side is unknown and both sides are analysed
    expect(h.saved[0].userColor).toBeNull();
    expect(h.analyzer.status()).toEqual({ state: 'done', done: 2, total: 2, skipped: 0 });
  });

  test('skips games that already have a complete analysis', async () => {
    const h = setup([game('newer', '2024.05.02'), game('older', '2024.05.01')], ['newer']);
    h.analyzer.start();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['older']);
    expect(h.analyzer.status()).toEqual({ state: 'done', done: 2, total: 2, skipped: 0 });
  });

  test('never creates the engine when there is nothing to do', async () => {
    const h = setup([game('a', '2024.05.02')], ['a']);
    h.analyzer.start();
    await settle(h, 'done');
    expect(h.engineGetter).not.toHaveBeenCalled();
  });

  test('aborts on hold and redoes the game later', async () => {
    const h = setup([game('newer', '2024.05.02'), game('older', '2024.05.01')]);
    let release: () => void = () => {};
    h.engine.beforeSearch = () => { release = hold(); };
    const states: string[] = [];
    h.analyzer.subscribe(s => states.push(s.state));
    h.analyzer.start();
    await settle(h, 'waiting');
    expect(h.saved).toEqual([]); // the partial is discarded
    expect(h.analyzer.status()).toMatchObject({ done: 0, total: 2 });
    release();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['newer', 'older']);
    expect(h.saved.every(a => a.complete)).toBe(true);
    expect(states).toContain('running');
  });

  test('waits without searching while the engine is already held', async () => {
    const release = hold();
    const h = setup([game('a', '2024.05.02')]);
    h.analyzer.start();
    await settle(h, 'waiting');
    expect(h.engine.calls).toHaveLength(0);
    release();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['a']);
  });

  test('pause() stops before the next game; resume() carries on', async () => {
    const h = setup([game('newer', '2024.05.02'), game('older', '2024.05.01')]);
    h.onSave = () => { h.onSave = null; h.analyzer.pause(); };
    h.analyzer.start();
    await settle(h, 'paused');
    await new Promise(r => setTimeout(r, 20));
    expect(h.saved.map(a => a.gameId)).toEqual(['newer']);
    expect(h.analyzer.status()).toMatchObject({ state: 'paused', done: 1, total: 2 });
    h.analyzer.resume();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['newer', 'older']);
  });

  test('pause() during a game abandons it without saving', async () => {
    const h = setup([game('a', '2024.05.02')]);
    h.engine.beforeSearch = () => h.analyzer.pause();
    h.analyzer.start();
    await settle(h, 'paused');
    await new Promise(r => setTimeout(r, 20));
    expect(h.saved).toEqual([]);
    h.analyzer.resume();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['a']);
  });

  test('disabled in settings: paused, no engine use; enabling + refresh() runs it', async () => {
    const h = setup([game('a', '2024.05.02')]);
    h.settings.enabled = false;
    h.analyzer.start();
    await settle(h, 'paused');
    expect(h.engineGetter).not.toHaveBeenCalled();
    h.analyzer.resume(); // still disabled
    await settle(h, 'paused');
    h.settings.enabled = true;
    h.analyzer.refresh();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['a']);
  });

  test('engine failure: error with the message, stops; resume() retries', async () => {
    const h = setup([game('newer', '2024.05.02'), game('older', '2024.05.01')]);
    h.engine.fail = new EngineError('The chess engine stopped unexpectedly.');
    h.analyzer.start();
    await settle(h, 'error');
    expect(h.analyzer.status().error).toBe('The chess engine stopped unexpectedly.');
    expect(h.saved).toEqual([]);
    h.analyzer.refresh(); // an import does not clear the error
    await new Promise(r => setTimeout(r, 20));
    expect(h.analyzer.status().state).toBe('error');
    h.engine.fail = null;
    h.analyzer.resume();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['newer', 'older']);
    expect(h.analyzer.status().error).toBeUndefined();
  });

  test('a game deleted mid-analysis is not saved (no orphan analysis)', async () => {
    const h = setup([game('newer', '2024.05.02'), game('older', '2024.05.01')]);
    h.engine.beforeSearch = () => { h.games = h.games.filter(g => g.id !== 'newer'); };
    h.analyzer.start();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['older']);
    expect(h.analyzer.status()).toEqual({ state: 'done', done: 1, total: 1, skipped: 0 });
  });

  test('refresh() picks up newly imported games', async () => {
    const h = setup([game('a', '2024.05.01')]);
    h.analyzer.start();
    await settle(h, 'done');
    h.games.unshift(game('b', '2024.05.02'));
    h.analyzer.refresh();
    await vi.waitFor(() => expect(h.saved.map(a => a.gameId)).toEqual(['a', 'b']));
    await settle(h, 'done');
    expect(h.analyzer.status()).toMatchObject({ done: 2, total: 2 });
  });

  test('start() twice runs a single loop, one analysis at a time', async () => {
    const h = setup([game('newer', '2024.05.02'), game('older', '2024.05.01')]);
    let active = 0;
    let maxActive = 0;
    const inner = h.engine.analyse.bind(h.engine);
    h.engine.analyse = async (...args) => {
      active++; maxActive = Math.max(maxActive, active);
      try { return await inner(...args); } finally { active--; }
    };
    h.analyzer.start();
    h.analyzer.start();
    h.analyzer.refresh();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['newer', 'older']);
    expect(maxActive).toBe(1);
  });

  test('a game that cannot be analysed is skipped, not fatal', async () => {
    const bad = { ...game('bad', '2024.05.03'), sanMoves: ['e4', 'Ke7??x'] };
    const h = setup([bad, game('ok', '2024.05.01')]);
    h.analyzer.start();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['ok']);
    expect(h.analyzer.status()).toMatchObject({ done: 1, total: 2, skipped: 1 });
  });

  test('a position the engine returns no analysis for skips that game; the queue continues', async () => {
    const h = setup([game('newer', '2024.05.02'), game('older', '2024.05.01')]);
    h.engine.emptyOnce = true;
    h.analyzer.start();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['older']);
    expect(h.analyzer.status()).toEqual({ state: 'done', done: 1, total: 2, skipped: 1 });
  });

  test('a failed save is an error, not a skipped game; resume() retries', async () => {
    const h = setup([game('a', '2024.05.02')]);
    h.saveError = new Error('QuotaExceededError');
    h.analyzer.start();
    await settle(h, 'error');
    expect(h.analyzer.status()).toMatchObject({
      error: "Couldn't save analyses — storage may be full.", skipped: 0, done: 0,
    });
    h.saveError = null;
    h.analyzer.resume();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['a']);
  });

  test('resume() after an engine failure uses the fresh engine the getter returns', async () => {
    const h = setup([game('a', '2024.05.02')]);
    const dead = new HookedEngine();
    dead.fail = new EngineError('The chess engine stopped unexpectedly.');
    let engine: Engine = dead;
    h.engineGetter.mockImplementation(() => engine);
    h.analyzer.start();
    await settle(h, 'error');
    engine = h.engine; // what getSharedEngine() does once the old worker has failed
    h.analyzer.resume();
    await settle(h, 'done');
    expect(h.saved.map(a => a.gameId)).toEqual(['a']);
  });
});
