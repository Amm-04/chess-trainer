import type { Color, EngineLine } from '../analysis/types';
import { parseBestMove, parseInfo } from './uci';

export interface AnalyseOptions {
  depth?: number; movetime?: number; multiPV?: number; infinite?: boolean;
  /** Stockfish "Skill Level" (0-20) for this search; defaults to 20 (full strength). */
  skill?: number;
}

export interface Engine {
  /** Resolves with final lines (sorted by multipv). Rejects with AbortError when aborted. */
  analyse(fen: string, opts: AnalyseOptions, onUpdate?: (lines: EngineLine[]) => void,
          signal?: AbortSignal): Promise<EngineLine[]>;
  /**
   * Resolves with the engine's `bestmove` (UCI; null if none), which is where Skill Level takes
   * effect. Same queueing and abort semantics as analyse.
   */
  bestMove(fen: string, opts: AnalyseOptions, signal?: AbortSignal): Promise<string | null>;
  setOption(name: string, value: string | number): void;
  newGame(): void;
  dispose(): void;
}

const DEFAULT_DEPTH = 16;
const UPDATE_INTERVAL_MS = 100;

const INIT_TIMEOUT_MS = 15000;

/** Rejected when the worker fails to load, crashes or stops answering. Message is user-facing. */
export class EngineError extends Error {
  constructor(message = 'The chess engine failed to load.') {
    super(message);
    this.name = 'EngineError';
  }
}

/** The engine answered but gave no line for one position: that game can't be analysed, the engine is fine. */
export class NoAnalysisError extends EngineError {
  constructor() { super('The chess engine returned no analysis.'); }
}

const abortError = () => new DOMException('Aborted', 'AbortError');
const disposedError = () => new Error('Engine disposed');

export class StockfishEngine implements Engine {
  private worker: Worker;
  private listener: ((line: string) => void) | null = null;
  private tail: Promise<unknown>;
  private disposed = false;
  private failure: EngineError | null = null;
  private initDone = false;
  private rejecters = new Set<(e: unknown) => void>();

  constructor(workerFactory: () => Worker = () => new Worker(import.meta.env.BASE_URL + 'stockfish/stockfish.js')) {
    this.worker = workerFactory();
    this.worker.onmessage = (e: MessageEvent) => {
      const data = typeof e.data === 'string' ? e.data : String(e.data);
      for (const line of data.split('\n')) {
        const l = line.trim();
        if (l) this.listener?.(l);
      }
    };
    const onFault = () => this.fail(new EngineError(this.initDone
      ? 'The chess engine stopped unexpectedly.' : 'The chess engine failed to load.'));
    this.worker.onerror = onFault;
    this.worker.onmessageerror = onFault;
    const timer = setTimeout(() => {
      if (!this.initDone) this.fail(new EngineError('The chess engine failed to load (timed out).'));
    }, INIT_TIMEOUT_MS);
    const init = this.init().then(() => { this.initDone = true; }).finally(() => clearTimeout(timer));
    init.catch(() => {});
    this.tail = init;
  }

  /** The error that killed the engine, if any (for the UI). */
  get error(): EngineError | null { return this.failure; }

  private fail(err: EngineError) {
    if (this.failure || this.disposed) return;
    this.failure = err;
    this.listener = null;
    try { this.worker.terminate(); } catch { /* ignore */ }
    for (const reject of [...this.rejecters]) reject(err);
  }

  private deadError(): Error | null {
    return this.failure ?? (this.disposed ? disposedError() : null);
  }

  private send(cmd: string) { this.worker.postMessage(cmd); }

  /** Wait until `onLine` returns true (or reject on dispose). */
  private waitFor(onLine: (line: string) => boolean): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const done = () => { this.listener = null; this.rejecters.delete(fail); };
      const fail = (e: unknown) => { done(); reject(e); };
      this.rejecters.add(fail);
      this.listener = line => { if (onLine(line)) { done(); resolve(); } };
    });
  }

  private async init() {
    const uciok = this.waitFor(l => l === 'uciok');
    this.send('uci');
    await uciok;
    const ready = this.waitFor(l => l === 'readyok');
    this.send('isready');
    await ready;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const p = this.tail.then(
      () => { const d = this.deadError(); if (d) throw d; return task(); },
      () => { const d = this.deadError(); if (d) throw d; return task(); },
    );
    this.tail = p.catch(() => {});
    return p;
  }

  analyse(fen: string, opts: AnalyseOptions, onUpdate?: (lines: EngineLine[]) => void,
          signal?: AbortSignal): Promise<EngineLine[]> {
    const dead = this.deadError();
    if (dead) return Promise.reject(dead);
    return this.enqueue(() => this.runSearch(fen, opts, onUpdate, signal)).then(r => r.lines);
  }

  bestMove(fen: string, opts: AnalyseOptions, signal?: AbortSignal): Promise<string | null> {
    const dead = this.deadError();
    if (dead) return Promise.reject(dead);
    return this.enqueue(() => this.runSearch(fen, opts, undefined, signal)).then(r => r.bestMove);
  }

  private runSearch(fen: string, opts: AnalyseOptions, onUpdate?: (lines: EngineLine[]) => void,
                    signal?: AbortSignal): Promise<{ lines: EngineLine[]; bestMove: string | null }> {
    if (signal?.aborted) return Promise.reject(abortError());
    const side: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const byPv = new Map<number, EngineLine>();
    const sorted = () => [...byPv.values()].sort((a, b) => a.multipv - b.multipv);

    return new Promise<{ lines: EngineLine[]; bestMove: string | null }>((resolve, reject) => {
      let aborted = false;
      let lastEmit = 0;
      let dirty = false;
      const cleanup = () => {
        this.listener = null;
        this.rejecters.delete(fail);
        signal?.removeEventListener('abort', onAbort);
      };
      const fail = (e: unknown) => { cleanup(); reject(e); };
      const onAbort = () => { if (!aborted) { aborted = true; this.send('stop'); } };
      this.rejecters.add(fail);
      signal?.addEventListener('abort', onAbort);

      this.listener = line => {
        const best = parseBestMove(line);
        if (best !== undefined) {
          cleanup();
          if (aborted) { reject(abortError()); return; }
          if (dirty) onUpdate?.(sorted());
          resolve({ lines: sorted(), bestMove: best });
          return;
        }
        const info = parseInfo(line, side);
        if (!info || aborted) return;
        const prev = byPv.get(info.multipv);
        byPv.set(info.multipv, info);
        if (!prev || info.depth > prev.depth) {
          dirty = true;
          const now = Date.now();
          if (onUpdate && now - lastEmit >= UPDATE_INTERVAL_MS) {
            lastEmit = now;
            dirty = false;
            onUpdate(sorted());
          }
        }
      };

      // set per search so a weakened Play search never leaks into a later analysis
      this.send(`setoption name Skill Level value ${opts.skill ?? 20}`);
      this.send(`setoption name MultiPV value ${opts.multiPV ?? 1}`);
      this.send(`position fen ${fen}`);
      if (opts.infinite) this.send('go infinite');
      else if (opts.movetime !== undefined) {
        // with a depth too, Stockfish stops at whichever limit it reaches first
        const depth = opts.depth !== undefined ? `depth ${opts.depth} ` : '';
        this.send(`go ${depth}movetime ${Math.round(opts.movetime)}`);
      }
      else this.send(`go depth ${opts.depth ?? DEFAULT_DEPTH}`);
    });
  }

  setOption(name: string, value: string | number): void {
    this.enqueue(async () => this.send(`setoption name ${name} value ${value}`)).catch(() => {});
  }

  newGame(): void {
    this.enqueue(async () => this.send('ucinewgame')).catch(() => {});
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.worker.terminate();
    this.listener = null;
    for (const fail of [...this.rejecters]) fail(disposedError());
  }
}
