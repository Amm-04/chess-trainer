import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Chess } from 'chess.js';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { analyzeGame } from '../../src/analysis/analyzeGame';
import { ANALYSIS_VERSION, type EngineLine } from '../../src/analysis/types';
import { EngineError } from '../../src/engine/engine';
import { engineHeld } from '../../src/engine/foreground';
import type { AnalyseOptions, Engine } from '../../src/engine/engine';
import type { ImportedGame } from '../../src/import/pgn';
import { getAnalysis, saveAnalysis, saveGames, store } from '../../src/storage/db';
import { loadOpenings } from '../../src/openings/lookup';
import ReviewPage from '../../src/ui/pages/ReviewPage';
import { FakeEngine } from '../fixtures/fakeEngine';
import { SCHOLAR, scholarFixture } from '../fixtures/scholar';

vi.mock('../../src/openings/lookup', async orig => {
  const actual = await orig<typeof import('../../src/openings/lookup')>();
  return { ...actual, loadOpenings: vi.fn(actual.loadOpenings) };
});

// Drag and drop is impractical in jsdom: a stand-in Board exposes what it was asked to draw.
vi.mock('../../src/ui/components/Board', () => ({
  default: ({ fen, arrows, orientation }: { fen: string; arrows?: unknown[]; orientation: string }) => (
    <div data-testid="board" data-fen={fen} data-orientation={orientation} data-arrows={JSON.stringify(arrows ?? [])} />
  ),
}));

/**
 * Engine answering from an fen -> lines map. Calls beyond `limit` wait until `release()`;
 * every call rejects with AbortError when its signal aborts. Infinite searches report their
 * lines through onUpdate and then keep "searching" until aborted.
 */
class ControlledEngine implements Engine {
  calls: { fen: string; opts: AnalyseOptions; signal?: AbortSignal }[] = [];
  aborts = 0;
  limit = Infinity;
  fail: Error | null = null;
  failAfter = 0; // `fail` applies only to calls after this many
  private waiting: (() => void)[] = [];
  constructor(private map: Map<string, EngineLine[]>) {}

  analyse(fen: string, opts: AnalyseOptions, onUpdate?: (l: EngineLine[]) => void,
          signal?: AbortSignal): Promise<EngineLine[]> {
    this.calls.push({ fen, opts, signal });
    const n = this.calls.length;
    return new Promise((resolve, reject) => {
      const onAbort = () => { this.aborts++; reject(new DOMException('Aborted', 'AbortError')); };
      if (signal?.aborted) { onAbort(); return; }
      signal?.addEventListener('abort', onAbort, { once: true });
      const go = () => {
        if (signal?.aborted) return;
        const lines = this.map.get(fen);
        if (opts.infinite && lines) { onUpdate?.(lines); return; }
        signal?.removeEventListener('abort', onAbort);
        if (this.fail && n > this.failAfter) reject(this.fail);
        else if (lines) resolve(lines);
        else reject(new Error(`unknown FEN ${fen}`));
      };
      if (n > this.limit) this.waiting.push(go);
      else void Promise.resolve().then(go);
    });
  }
  async bestMove(fen: string, opts: AnalyseOptions, signal?: AbortSignal): Promise<string | null> {
    return (await this.analyse(fen, opts, undefined, signal))[0]?.pv[0] ?? null;
  }
  release() { this.limit = Infinity; this.waiting.splice(0).forEach(go => go()); }
  setOption(): void {}
  newGame(): void {}
  dispose(): void {}
}

const GAME: ImportedGame = {
  id: 'g', site: 'lichess', white: 'alice_test', black: 'bob_test', result: '1-0', date: '2024.01.01',
  sanMoves: SCHOLAR, pgn: '', importedAt: 0, source: 'paste',
};

function setUsername(name: string) {
  localStorage.setItem('chess-trainer:settings', JSON.stringify({ usernames: { lichess: name }, depth: 16, showBothSides: false }));
}

function renderReview(engine: Engine) {
  return render(<ReviewPage gameId="g" engine={() => engine} navigate={vi.fn()} />);
}

const board = () => screen.getByTestId('board');
const panel = () => screen.getByRole('region', { name: 'Move explanation' });

async function waitComplete() {
  await waitFor(async () => expect(await getAnalysis('g', 16)).toMatchObject({ complete: true }));
  await waitFor(() => expect(screen.queryByText(/Analyzing…/)).not.toBeInTheDocument());
}

afterEach(() => { cleanup(); });
beforeEach(async () => {
  await clear(store);
  localStorage.clear();
  await saveGames([GAME]);
});

describe('ReviewPage', () => {
  test('shows progress then explanation for the blunder', async () => {
    setUsername('bob_test');
    const engine = new ControlledEngine(scholarFixture().map);
    engine.limit = 0;
    renderReview(engine);
    expect(await screen.findByText('Analyzing… 0 / 8')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    act(() => engine.release());
    await waitComplete();

    fireEvent.click(screen.getByRole('button', { name: /next mistake/i }));
    expect(within(panel()).getByText('Move 3 (you, Black): Nf6??')).toBeInTheDocument();
    expect(within(panel()).getByText(/BLUNDER/i)).toBeInTheDocument();
    expect(within(panel()).getByText(/This allows checkmate in 1/)).toBeInTheDocument();
    expect(within(panel()).getByText(/Better was g6/)).toBeInTheDocument();
    expect(board()).toHaveAttribute('data-orientation', 'black');
    const arrows = JSON.parse(board().dataset.arrows!);
    expect(arrows).toEqual([
      { from: 'g8', to: 'f6', kind: 'played' },
      { from: 'g7', to: 'g6', kind: 'best' },
      { from: 'h5', to: 'f7', kind: 'reply' },
    ]);
    // summary for both players
    const summary = screen.getByRole('table', { name: 'Summary' });
    expect(within(summary).getByText('You (Black)')).toBeInTheDocument();
    expect(within(summary).getByText('Opponent (White)')).toBeInTheDocument();
  });

  test('unmount aborts analysis and keeps the finished plies', async () => {
    setUsername('bob_test');
    const engine = new ControlledEngine(scholarFixture().map);
    engine.limit = 2;
    const { unmount } = renderReview(engine);
    await waitFor(() => expect(engine.calls).toHaveLength(3));
    unmount();
    expect(engine.calls[2].signal?.aborted).toBe(true);
    expect(engine.aborts).toBe(1);
    await waitFor(async () => expect(await getAnalysis('g', 16)).toMatchObject({ complete: false, userColor: 'b' }));
    expect((await getAnalysis('g', 16))?.moves).toHaveLength(1);
  });

  test('cancel keeps a partial analysis with Re-run analysis, which re-runs to completion', async () => {
    setUsername('bob_test');
    const engine = new ControlledEngine(scholarFixture().map);
    engine.limit = 3;
    renderReview(engine);
    expect(await screen.findByText('Analyzing… 3 / 8')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const resume = await screen.findByRole('button', { name: 'Re-run analysis' });
    await waitFor(async () => expect(await getAnalysis('g', 16)).toMatchObject({ complete: false }));
    expect((await getAnalysis('g', 16))?.moves).toHaveLength(2);

    act(() => engine.release());
    fireEvent.click(resume);
    await waitComplete();
    expect(screen.queryByRole('button', { name: 'Re-run analysis' })).not.toBeInTheDocument();
  });

  test('a cached analysis opens without running the engine', async () => {
    setUsername('bob_test');
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' },
      new FakeEngine(scholarFixture().map), { depth: 16 });
    await saveAnalysis(a);
    const engine = new ControlledEngine(new Map());
    renderReview(engine);
    expect(await screen.findByRole('table', { name: 'Summary' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nf6??' })).toBeInTheDocument();
    expect(engine.calls).toHaveLength(0);
  });

  test('a cached partial analysis shows Re-run analysis', async () => {
    setUsername('bob_test');
    await saveAnalysis({ gameId: 'g', depth: 16, version: ANALYSIS_VERSION, complete: false, moves: [],
      accuracy: { w: 100, b: 100 }, counts: { w: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 }, b: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } } });
    const engine = new ControlledEngine(scholarFixture().map);
    renderReview(engine);
    fireEvent.click(await screen.findByRole('button', { name: 'Re-run analysis' }));
    await waitComplete();
  });

  test('a game from another site reuses the side stored with its cached analysis', async () => {
    await saveGames([{ ...GAME, site: 'other' }]);
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' },
      new FakeEngine(scholarFixture().map), { depth: 16 });
    await saveAnalysis(a);
    const engine = new ControlledEngine(new Map());
    renderReview(engine);
    expect(await screen.findByRole('table', { name: 'Summary' })).toBeInTheDocument();
    expect(screen.queryByText('Which side were you?')).not.toBeInTheDocument();
    expect(engine.calls).toHaveLength(0);
  });

  test('asks which side the user was when it is unknown', async () => {
    const engine = new ControlledEngine(scholarFixture().map);
    renderReview(engine);
    expect(await screen.findByText('Which side were you?')).toBeInTheDocument();
    expect(engine.calls).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Black' }));
    await waitComplete();
    fireEvent.click(screen.getByRole('button', { name: /next mistake/i }));
    expect(within(panel()).getByText('Move 3 (you, Black): Nf6??')).toBeInTheDocument();
  });

  test('an engine failure shows its message with Retry', async () => {
    setUsername('bob_test');
    const engine = new ControlledEngine(scholarFixture().map);
    engine.fail = new EngineError('The chess engine failed to load.');
    renderReview(engine);
    expect(await screen.findByRole('alert')).toHaveTextContent('The chess engine failed to load.');
    expect(screen.queryByText(/Analyzing…/)).not.toBeInTheDocument();
    engine.fail = null;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitComplete();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('Retry re-reads the engine getter, so a dead engine is replaced', async () => {
    setUsername('bob_test');
    const dead = new ControlledEngine(scholarFixture().map);
    dead.fail = new EngineError('The chess engine stopped unexpectedly.');
    const fresh = new ControlledEngine(scholarFixture().map);
    let current = dead;
    render(<ReviewPage gameId="g" engine={() => current} navigate={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The chess engine stopped unexpectedly.');
    current = fresh; // what getSharedEngine() returns once the old worker has failed
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitComplete();
    expect(fresh.calls.length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('an engine failure mid-run keeps the finished plies', async () => {
    setUsername('bob_test');
    const engine = new ControlledEngine(scholarFixture().map);
    engine.fail = new EngineError('The chess engine stopped unexpectedly.');
    engine.failAfter = 3;
    renderReview(engine);
    expect(await screen.findByRole('alert')).toHaveTextContent('The chess engine stopped unexpectedly.');
    await waitFor(async () => expect(await getAnalysis('g', 16)).toMatchObject({ complete: false }));
    expect((await getAnalysis('g', 16))?.moves).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'e4★' })).toBeInTheDocument();
  });

  test('Re-run analysis closes an open analysis board before analysing', async () => {
    setUsername('bob_test');
    const engine = new ControlledEngine(scholarFixture().map);
    engine.limit = 3;
    renderReview(engine);
    expect(await screen.findByText('Analyzing… 3 / 8')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const resume = await screen.findByRole('button', { name: 'Re-run analysis' });
    act(() => engine.release());

    fireEvent.click(screen.getByRole('button', { name: 'e4★' }));
    const before = engine.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Try it' }));
    await waitFor(() => expect(engine.calls).toHaveLength(before + 1));
    expect(engine.calls[before].opts.infinite).toBe(true);
    expect(screen.getByRole('region', { name: 'Engine lines' })).toBeInTheDocument();

    fireEvent.click(resume);
    expect(engine.calls[before].signal?.aborted).toBe(true);
    expect(screen.queryByRole('region', { name: 'Engine lines' })).not.toBeInTheDocument();
    await waitComplete();
  });

  test('a cached analysis made for the other side is re-analysed', async () => {
    setUsername('bob_test');
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'w' },
      new FakeEngine(scholarFixture().map), { depth: 16 });
    await saveAnalysis(a);
    const engine = new ControlledEngine(scholarFixture().map);
    renderReview(engine);
    await waitFor(async () => expect(await getAnalysis('g', 16)).toMatchObject({ complete: true, userColor: 'b' }));
    expect(engine.calls.length).toBeGreaterThan(0);
  });

  test('keyboard and move list navigation', async () => {
    setUsername('bob_test');
    const { fens, map } = scholarFixture();
    renderReview(new ControlledEngine(map));
    await waitComplete();
    expect(board()).toHaveAttribute('data-fen', fens[0]);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(board()).toHaveAttribute('data-fen', fens[1]);
    expect(screen.getByRole('button', { name: 'e4★' })).toHaveAttribute('aria-current', 'true');
    fireEvent.keyDown(window, { key: 'End' });
    expect(board()).toHaveAttribute('data-fen', fens[7]);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(board()).toHaveAttribute('data-fen', fens[6]);
    fireEvent.keyDown(window, { key: 'Home' });
    expect(board()).toHaveAttribute('data-fen', fens[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Bc4★' }));
    expect(board()).toHaveAttribute('data-fen', fens[3]);
  });

  test('Show line steps through the reply; Try it opens a live analysis board', async () => {
    setUsername('bob_test');
    const { fens, map } = scholarFixture();
    const afterG6 = new Chess(fens[5]);
    afterG6.move('g6');
    map.set(afterG6.fen(), [{ multipv: 1, depth: 12, eval: { cp: 40 }, pv: ['h5f3'] }]);
    const engine = new ControlledEngine(map);
    renderReview(engine);
    await waitComplete();
    fireEvent.click(screen.getByRole('button', { name: /next mistake/i }));

    fireEvent.click(screen.getByRole('button', { name: 'Show line ▶' }));
    expect(board()).toHaveAttribute('data-fen', fens[7]);
    expect(within(panel()).getByText(/4\. Qxf7#/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous line move' }));
    expect(board()).toHaveAttribute('data-fen', fens[6]);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(board()).toHaveAttribute('data-fen', fens[6]);

    const before = engine.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Try it' }));
    expect(board()).toHaveAttribute('data-fen', fens[5]);
    await waitFor(() => expect(engine.calls).toHaveLength(before + 1));
    expect(engine.calls[before].opts).toMatchObject({ infinite: true, multiPV: 3 });
    expect(await screen.findByText('−0.3')).toBeInTheDocument();
    expect(screen.getByText('Depth 10')).toBeInTheDocument();
    expect(screen.getByText("Top 3 moves, evals (White's view):")).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Play g6' }));
    expect(engine.calls[before].signal?.aborted).toBe(true);
    expect(board()).toHaveAttribute('data-fen', afterG6.fen());
    expect(await screen.findByText('+0.4')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back to game' }));
    expect(engine.calls[before + 1].signal?.aborted).toBe(true);
    expect(board()).toHaveAttribute('data-fen', fens[6]);
  });

  test("the opponent's mistakes are not explained or navigated unless both sides are on", async () => {
    setUsername('alice_test');
    renderReview(new ControlledEngine(scholarFixture().map));
    await waitComplete();
    expect(screen.getByRole('button', { name: /next mistake/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Nf6??' }));
    expect(within(panel()).getByText('Move 3 (your opponent, Black): Nf6??')).toBeInTheDocument();
    expect(within(panel()).getByText(/explanations for your opponent's moves are hidden/i)).toBeInTheDocument();
    expect(within(panel()).queryByText(/This allows checkmate/)).not.toBeInTheDocument();
  });

  test('opens the best stored analysis (depth 12) without the engine and states its depth', async () => {
    setUsername('bob_test'); // settings depth 16
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' },
      new FakeEngine(scholarFixture().map), { depth: 12 });
    await saveAnalysis(a);
    const engine = new FakeEngine(new Map());
    const { unmount } = renderReview(engine);
    expect(await screen.findByText(/Analysed at depth 12/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nf6??' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Re-run deeper' })).toBeInTheDocument();
    expect(engine.calls.length).toBe(0);
    expect(engineHeld()).toBe(true);
    unmount();
    expect(engineHeld()).toBe(false);
  });

  test('Re-run deeper analyses at the settings depth', async () => {
    setUsername('bob_test');
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' },
      new FakeEngine(scholarFixture().map), { depth: 12 });
    await saveAnalysis(a);
    const engine = new ControlledEngine(scholarFixture().map);
    renderReview(engine);
    fireEvent.click(await screen.findByRole('button', { name: 'Re-run deeper' }));
    await waitComplete();
    expect(engine.calls.length).toBeGreaterThan(0);
    expect(engine.calls.every(c => c.opts.depth === 16)).toBe(true);
    expect(screen.getByText(/Analysed at depth 16/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Re-run deeper' })).not.toBeInTheDocument();
  });

  test('F flips the board', async () => {
    setUsername('bob_test');
    renderReview(new ControlledEngine(scholarFixture().map));
    await waitComplete();
    expect(board()).toHaveAttribute('data-orientation', 'black');
    fireEvent.keyDown(window, { key: 'f' });
    expect(board()).toHaveAttribute('data-orientation', 'white');
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }));
    expect(board()).toHaveAttribute('data-orientation', 'black');
  });

  test('opens at the requested ply', async () => {
    setUsername('bob_test');
    const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' },
      new FakeEngine(scholarFixture().map), { depth: 16 });
    await saveAnalysis(a);
    render(<ReviewPage gameId="g" ply={6} engine={() => new ControlledEngine(new Map())} navigate={vi.fn()} />);
    await waitFor(() => expect(board()).toHaveAttribute('data-fen', scholarFixture().fens[6]));
    expect(screen.getByRole('button', { name: 'Nf6??' })).toHaveAttribute('aria-current', 'true');
  });

  test("changing game never shows the previous game's opening", async () => {
    setUsername('alice_test');
    await saveGames([{ ...GAME, id: 'h', black: 'carol_test', sanMoves: ['d4', 'd5', 'c4'] }]);
    const engine = new ControlledEngine(new Map());
    engine.limit = 0; // analysis never finishes; only the header matters here
    const { rerender } = render(<ReviewPage gameId="g" engine={() => engine} navigate={vi.fn()} />);
    const first = await waitFor(() => {
      const el = document.querySelector('[data-slot="opening"]');
      expect(el).not.toBeNull();
      return el!.textContent;
    });
    vi.mocked(loadOpenings).mockReturnValueOnce(new Promise(() => {})); // the next game's names never arrive
    rerender(<ReviewPage gameId="h" engine={() => engine} navigate={vi.fn()} />);
    await screen.findByRole('heading', { name: 'alice_test vs carol_test' });
    expect(first).not.toBe('');
    expect(document.querySelector('[data-slot="opening"]')).toBeNull();
  });
});
