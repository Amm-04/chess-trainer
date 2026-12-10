import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { Chess } from 'chess.js';
import { describe, expect, test, vi } from 'vitest';
import type { EngineLine, Eval } from '../../src/analysis/types';
import type { AnalyseOptions, Engine } from '../../src/engine/engine';
import { usePlayGame } from '../../src/play/usePlayGame';
import type { CoachStyle } from '../../src/train/coach';
import { useCoach } from '../../src/train/useCoach';

vi.mock('../../src/sound/sounds', async (orig) => ({
  ...await orig<typeof import('../../src/sound/sounds')>(), playSound: vi.fn(),
}));

const L = (pv: string[], ev: Eval, multipv = 1): EngineLine => ({ multipv, depth: 14, eval: ev, pv });
const fenAfter = (...sans: string[]) => { const c = new Chess(); sans.forEach(s => c.move(s)); return c.fen(); };
const START = new Chess().fen();

/** Answers known positions from a map; anything else gets its first legal move at 0.00. */
class MapEngine implements Engine {
  calls: { fen: string; opts: AnalyseOptions }[] = [];
  constructor(private lines: Map<string, EngineLine[]>) {}
  async analyse(fen: string, opts: AnalyseOptions) {
    this.calls.push({ fen, opts });
    const known = this.lines.get(fen);
    if (known) return known;
    const m = new Chess(fen).moves({ verbose: true })[0];
    return m ? [L([m.from + m.to], { cp: 0 })] : [];
  }
  async bestMove(fen: string, opts: AnalyseOptions) { return (await this.analyse(fen, opts))[0]?.pv[0] ?? null; }
  setOption() {}
  newGame() {}
  dispose() {}
}

function setup(style: CoachStyle, afterF3: Eval) {
  const engine = new MapEngine(new Map([
    [START, [L(['e2e4', 'e7e5'], { cp: 30 }), L(['d2d4'], { cp: 25 }, 2)]],
    [fenAfter('f3'), [L(['e7e5'], afterF3)]],
    [fenAfter('e4'), [L(['e7e5'], { cp: 30 })]],
  ]));
  const hook = renderHook(({ s }) => {
    const game = usePlayGame(() => engine);
    const coach = useCoach(game, s, () => engine);
    return { game, coach };
  }, { initialProps: { s: style } });
  act(() => { hook.result.current.coach.reset(); hook.result.current.game.newGame('w', 10, null, { training: true }); });
  return { engine, result: hook.result };
}

describe('useCoach', () => {
  test('Guide pauses on a mistake with arrows; Try again takes it back; the report counts the first try', async () => {
    const { result } = setup('guide', { cp: -150 });
    await waitFor(() => expect(result.current.coach.canHint).toBe(true));
    act(() => { result.current.coach.userMove('f2', 'f3'); });
    await waitFor(() => expect(result.current.coach.paused).toBe(true));
    expect(result.current.coach.feedback?.label).toBe('mistake');
    expect(result.current.coach.arrows.map(a => a.kind)).toContain('played');
    expect(result.current.game.history).toEqual(['f3']); // the AI has not replied

    act(() => result.current.coach.retry());
    expect(result.current.game.fen).toBe(START);
    expect(result.current.coach.paused).toBe(false);

    act(() => { result.current.coach.userMove('e2', 'e4'); });
    await waitFor(() => expect(result.current.game.history).toEqual(['e4', 'e5']));
    expect(result.current.coach.feedback?.label).toBe('best');

    act(() => result.current.game.resign());
    await waitFor(() => expect(result.current.coach.report).not.toBeNull());
    const r = result.current.coach.report!;
    expect(r.counts.mistake).toBe(1); // the first try at ply 1, not the retry
    expect(r.counts.best).toBe(0);
    expect(r.retries).toBe(1);
  });

  test('Coach style lets an inaccuracy through: the AI replies', async () => {
    const { result } = setup('coach', { cp: -60 });
    await waitFor(() => expect(result.current.coach.canHint).toBe(true));
    act(() => { result.current.coach.userMove('f2', 'f3'); });
    await waitFor(() => expect(result.current.game.history).toHaveLength(2));
    expect(result.current.coach.feedback?.label).toBe('inaccuracy');
    expect(result.current.coach.paused).toBe(false);
  });

  test('hints reveal the idea, the piece, then a blue arrow', async () => {
    const { result } = setup('guide', { cp: -150 });
    await waitFor(() => expect(result.current.coach.canHint).toBe(true));
    act(() => result.current.coach.requestHint());
    act(() => result.current.coach.requestHint());
    expect(result.current.coach.highlights).toEqual({ e2: 'hint' });
    act(() => result.current.coach.requestHint());
    expect(result.current.coach.arrows).toEqual([{ from: 'e2', to: 'e4', kind: 'hint' }]);
    expect(result.current.coach.canHint).toBe(false);
  });

  test('Undo takes back your move and the reply, then shows the best move with a green arrow', async () => {
    const { result } = setup('quiet', { cp: -150 });
    await waitFor(() => expect(result.current.coach.canUndo).toBe(false));
    act(() => { result.current.coach.userMove('f2', 'f3'); });
    await waitFor(() => expect(result.current.game.history).toHaveLength(2)); // quiet never pauses
    expect(result.current.coach.canUndo).toBe(true);
    act(() => result.current.coach.undo());
    expect(result.current.game.history).toEqual([]);
    await waitFor(() => expect(result.current.coach.best).toEqual({ san: 'e4', text: "The engine's best move here is e4." }));
    expect(result.current.coach.arrows).toEqual([{ from: 'e2', to: 'e4', kind: 'best' }]);
    act(() => { result.current.coach.userMove('e2', 'e4'); });
    expect(result.current.coach.best).toBeNull();
    await waitFor(() => expect(result.current.game.history).toEqual(['e4', 'e5']));
    act(() => result.current.game.resign());
    await waitFor(() => expect(result.current.coach.report?.retries).toBe(1));
    expect(result.current.coach.report?.counts.mistake).toBe(1); // the first try stays in the report
  });
});
