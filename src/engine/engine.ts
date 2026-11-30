import type { Color, EngineLine } from '../analysis/types';
import { parseBestMove, parseInfo } from './uci';

export interface AnalyseOptions { depth?: number; movetime?: number; multiPV?: number; infinite?: boolean }

export interface Engine {
  /** Resolves with final lines (sorted by multipv). Rejects with AbortError when aborted. */
  analyse(fen: string, opts: AnalyseOptions, onUpdate?: (lines: EngineLine[]) => void,
          signal?: AbortSignal): Promise<EngineLine[]>;
  setOption(name: string, value: string | number): void;
  newGame(): void;
  dispose(): void;
}

const DEFAULT_DEPTH = 16;
const UPDATE_INTERVAL_MS = 100;

const abortError = () => new DOMException('Aborted', 'AbortError');
const disposedError = () => new Error('Engine disposed');

export class StockfishEngine implements Engine {
  private worker: Worker;
  private listener: ((line: string) => void) | null = null;
  private tail: Promise<unknown>;
  private disposed = false;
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
    const init = this.init();
    init.catch(() => {});
    this.tail = init;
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
      () => { if (this.disposed) throw disposedError(); return task(); },
      () => { if (this.disposed) throw disposedError(); return task(); },
    );
    this.tail = p.catch(() => {});
    return p;
  }

  analyse(fen: string, opts: AnalyseOptions, onUpdate?: (lines: EngineLine[]) => void,
          signal?: AbortSignal): Promise<EngineLine[]> {
    return this.enqueue(() => this.runSearch(fen, opts, onUpdate, signal));
  }

  private runSearch(fen: string, opts: AnalyseOptions, onUpdate?: (lines: EngineLine[]) => void,
                    signal?: AbortSignal): Promise<EngineLine[]> {
    if (signal?.aborted) return Promise.reject(abortError());
    const side: Color = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const byPv = new Map<number, EngineLine>();
    const sorted = () => [...byPv.values()].sort((a, b) => a.multipv - b.multipv);

    return new Promise<EngineLine[]>((resolve, reject) => {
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
          resolve(sorted());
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

      this.send(`setoption name MultiPV value ${opts.multiPV ?? 1}`);
      this.send(`position fen ${fen}`);
      if (opts.infinite) this.send('go infinite');
      else if (opts.movetime !== undefined) this.send(`go movetime ${opts.movetime}`);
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
