import { describe, expect, test, vi } from 'vitest';
import { EngineError, StockfishEngine } from '../../src/engine/engine';
import { START_FEN } from '../../src/chess/notation';

const FEN_B = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';

class FakeWorker {
  onmessage: ((e: { data: string }) => void) | null = null;
  sent: string[] = [];
  terminated = false;
  /** if true, `go` is answered only after the test calls finishSearch(). */
  hold = false;
  /** if true, never answers anything (init hangs). */
  silent = false;
  /** if true, `stop` does not end the search; test calls finishSearch(). */
  ignoreStop = false;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  private searching = false;
  reply(...lines: string[]) { this.onmessage?.({ data: lines.join('\n') }); }
  postMessage(msg: string) {
    this.sent.push(msg);
    queueMicrotask(() => this.handle(msg));
  }
  terminate() { this.terminated = true; }
  finishSearch() { this.searching = false; this.reply('bestmove e2e4'); }
  private handle(msg: string) {
    if (this.terminated || this.silent) return;
    if (msg === 'uci') this.reply('id name Fake', 'uciok');
    else if (msg === 'isready') this.reply('readyok');
    else if (msg.startsWith('go')) {
      this.searching = true;
      this.reply('info depth 5 multipv 1 score cp 10 pv e2e4 e7e5', 'info depth 5 multipv 2 score cp 5 pv d2d4');
      if (!this.hold && !msg.includes('infinite')) this.finishSearch();
    } else if (msg === 'stop' && this.searching && !this.ignoreStop) this.finishSearch();
  }
}

function make() {
  const w = new FakeWorker();
  const engine = new StockfishEngine(() => w as unknown as Worker);
  return { w, engine };
}

const tick = () => new Promise(r => setTimeout(r, 10));

describe('StockfishEngine', () => {
  test('init handshake then analyse resolves with final multipv lines', async () => {
    const { w, engine } = make();
    const lines = await engine.analyse(START_FEN, { depth: 10, multiPV: 2 });
    expect(lines.map(l => l.multipv)).toEqual([1, 2]);
    expect(w.sent.slice(0, 2)).toEqual(['uci', 'isready']);
    expect(w.sent).toContain('setoption name MultiPV value 2');
    expect(w.sent).toContain(`position fen ${START_FEN}`);
    expect(w.sent).toContain('go depth 10');
  });

  test('every analysis search sets full strength (Skill Level 20) before go', async () => {
    const { w, engine } = make();
    await engine.analyse(START_FEN, { depth: 5 });
    await engine.analyse(FEN_B, { depth: 5 });
    const skills = w.sent.filter(m => m.startsWith('setoption name Skill Level'));
    expect(skills).toEqual(['setoption name Skill Level value 20', 'setoption name Skill Level value 20']);
    const firstGo = w.sent.findIndex(m => m.startsWith('go'));
    expect(w.sent.indexOf('setoption name Skill Level value 20')).toBeLessThan(firstGo);
  });

  test('bestMove sends the requested skill and resolves with the bestmove UCI', async () => {
    const { w, engine } = make();
    const uci = await engine.bestMove(START_FEN, { depth: 10, skill: 14 });
    expect(uci).toBe('e2e4');
    expect(w.sent).toContain('setoption name Skill Level value 14');
    expect(w.sent).toContain('go depth 10');
    // a later analysis goes back to full strength
    await engine.analyse(START_FEN, { depth: 5 });
    expect(w.sent.filter(m => m.startsWith('setoption name Skill Level')).at(-1))
      .toBe('setoption name Skill Level value 20');
  });

  test('bestMove is queued and abortable like analyse', async () => {
    const { w, engine } = make();
    w.hold = true;
    const p1 = engine.analyse(START_FEN, { depth: 5 });
    const ac = new AbortController();
    const p2 = engine.bestMove(FEN_B, { depth: 5 }, ac.signal);
    const assertion = expect(p2).rejects.toMatchObject({ name: 'AbortError' });
    await tick();
    expect(w.sent.filter(m => m.startsWith('position'))).toEqual([`position fen ${START_FEN}`]);
    w.finishSearch();
    await p1;
    await tick();
    ac.abort();
    w.finishSearch();
    await assertion;
  });

  test('converts to white POV using the FEN side to move', async () => {
    const { engine } = make();
    const lines = await engine.analyse(FEN_B, { depth: 5 });
    expect(lines[0].eval).toEqual({ cp: -10 });
  });

  test('onUpdate receives lines sorted by multipv', async () => {
    const { engine } = make();
    const updates: number[][] = [];
    await engine.analyse(START_FEN, { depth: 5, multiPV: 2 }, ls => updates.push(ls.map(l => l.multipv)));
    expect(updates.length).toBeGreaterThan(0);
    expect(updates[updates.length - 1]).toEqual([1, 2]);
  });

  test('movetime and default multipv', async () => {
    const { w, engine } = make();
    await engine.analyse(START_FEN, { movetime: 300 });
    expect(w.sent).toContain('go movetime 300');
    expect(w.sent).toContain('setoption name MultiPV value 1');
  });

  test('depth and movetime together: stops at whichever comes first', async () => {
    const { w, engine } = make();
    await engine.bestMove(START_FEN, { depth: 5, movetime: 1234.6 });
    expect(w.sent).toContain('go depth 5 movetime 1235');
  });

  test('abort sends stop and rejects with AbortError', async () => {
    const { w, engine } = make();
    const ac = new AbortController();
    const p = engine.analyse(START_FEN, { infinite: true }, undefined, ac.signal);
    const assertion = expect(p).rejects.toMatchObject({ name: 'AbortError' });
    await tick();
    expect(w.sent).toContain('go infinite');
    expect(w.sent).not.toContain('stop');
    ac.abort();
    await assertion;
    expect(w.sent).toContain('stop');
  });

  test('already aborted signal rejects without go', async () => {
    const { w, engine } = make();
    const ac = new AbortController();
    ac.abort();
    await expect(engine.analyse(START_FEN, { depth: 5 }, undefined, ac.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(w.sent.some(m => m.startsWith('go'))).toBe(false);
  });

  test('second analyse waits for first', async () => {
    const { w, engine } = make();
    w.hold = true;
    const p1 = engine.analyse(START_FEN, { depth: 5 });
    const p2 = engine.analyse(FEN_B, { depth: 5 });
    await tick();
    expect(w.sent.filter(m => m.startsWith('position'))).toEqual([`position fen ${START_FEN}`]);
    w.hold = false;
    w.finishSearch();
    await p1;
    await p2;
    expect(w.sent.filter(m => m.startsWith('position'))).toEqual([`position fen ${START_FEN}`, `position fen ${FEN_B}`]);
  });

  test('setOption and newGame are queued behind a running job', async () => {
    const { w, engine } = make();
    w.hold = true;
    const p1 = engine.analyse(START_FEN, { depth: 5 });
    await tick();
    engine.setOption('Skill Level', 5);
    engine.newGame();
    await tick();
    expect(w.sent).not.toContain('setoption name Skill Level value 5');
    expect(w.sent).not.toContain('ucinewgame');
    w.finishSearch();
    await p1;
    await tick();
    expect(w.sent).toContain('setoption name Skill Level value 5');
    expect(w.sent).toContain('ucinewgame');
  });

  test('dispose terminates worker and rejects pending jobs', async () => {
    const { w, engine } = make();
    w.hold = true;
    const p1 = engine.analyse(START_FEN, { depth: 5 });
    const p2 = engine.analyse(FEN_B, { depth: 5 });
    const a1 = expect(p1).rejects.toThrow('Engine disposed');
    const a2 = expect(p2).rejects.toThrow('Engine disposed');
    await tick();
    engine.dispose();
    await a1;
    await a2;
    expect(w.terminated).toBe(true);
    await expect(engine.analyse(START_FEN, { depth: 1 })).rejects.toThrow('Engine disposed');
  });

  test('late info lines from an aborted job do not leak into the queued job', async () => {
    const { w, engine } = make();
    w.hold = true;
    w.ignoreStop = true;
    const ac = new AbortController();
    const pA = engine.analyse(START_FEN, { depth: 5 }, undefined, ac.signal);
    const aA = expect(pA).rejects.toMatchObject({ name: 'AbortError' });
    await tick();
    const pB = engine.analyse(START_FEN, { depth: 5 });
    ac.abort();
    await tick();
    w.reply('info depth 30 multipv 1 score cp 999 pv a2a3');
    w.hold = false;
    w.ignoreStop = false;
    w.finishSearch();
    await aA;
    const lines = await pB;
    expect(lines.map(l => l.eval)).toEqual([{ cp: 10 }, { cp: 5 }]);
    expect(lines[0].depth).toBe(5);
  });

  describe('failure', () => {
    test('worker error during init rejects analyse with a user-facing EngineError', async () => {
      const { w, engine } = make();
      w.silent = true;
      const p = engine.analyse(START_FEN, { depth: 5 });
      const a = expect(p).rejects.toMatchObject({ name: 'EngineError', message: 'The chess engine failed to load.' });
      await tick();
      w.onerror!();
      await a;
      expect(engine.error?.message).toBe('The chess engine failed to load.');
      await expect(engine.analyse(START_FEN, { depth: 5 })).rejects.toBeInstanceOf(EngineError);
    });

    test('messageerror is handled too', async () => {
      const { w, engine } = make();
      w.silent = true;
      const a = expect(engine.analyse(START_FEN, { depth: 5 })).rejects.toBeInstanceOf(EngineError);
      await tick();
      w.onmessageerror!();
      await a;
    });

    test('init timeout fails the engine', async () => {
      vi.useFakeTimers();
      try {
        const { w, engine } = make();
        w.silent = true;
        const a = expect(engine.analyse(START_FEN, { depth: 5 })).rejects.toBeInstanceOf(EngineError);
        await vi.advanceTimersByTimeAsync(15000);
        await a;
        expect(w.terminated).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    test('error mid-search rejects that job and later calls reject immediately', async () => {
      const { w, engine } = make();
      w.hold = true;
      const p = engine.analyse(START_FEN, { depth: 5 });
      const a = expect(p).rejects.toMatchObject({ name: 'EngineError', message: 'The chess engine stopped unexpectedly.' });
      await tick();
      w.onerror!();
      await a;
      await expect(engine.analyse(START_FEN, { depth: 5 })).rejects.toBeInstanceOf(EngineError);
    });
  });
});
