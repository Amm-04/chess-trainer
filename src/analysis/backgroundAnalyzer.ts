import { useEffect, useSyncExternalStore } from 'react';
import { EngineError, NoAnalysisError, type Engine } from '../engine/engine';
import { engineHeld, onEngineHeldChange } from '../engine/foreground';
import { getSharedEngine } from '../engine/sharedEngine';
import { userColor, type ImportedGame } from '../import/pgn';
import { getGame, listAnalysedGameIds, listGames, saveAnalysis } from '../storage/db';
import { useSettings } from '../storage/SettingsContext';
import { loadSettings, type UsernameLists } from '../storage/settings';
import { analyzeGame } from './analyzeGame';
import { explainerFor } from './explainerFor';
import { BACKGROUND_DEPTH, type GameAnalysis } from './types';

export { BACKGROUND_DEPTH };
export const SAVE_ERROR = "Couldn't save analyses — storage may be full.";

export interface AnalyzerStatus {
  state: 'idle' | 'running' | 'waiting' | 'paused' | 'done' | 'error';
  /** Games with a complete analysis, out of `total` stored games. */
  done: number;
  total: number;
  /** Unanalysed games skipped this session because they can't be analysed (unreadable moves, no engine answer). */
  skipped: number;
  error?: string;
}

export interface BackgroundAnalyzer {
  start(): void;
  pause(): void;
  resume(): void;
  /** Rescan the stored games (after imports, saves or a settings change). */
  refresh(): void;
  status(): AnalyzerStatus;
  subscribe(cb: (s: AnalyzerStatus) => void): () => void;
  dispose(): void;
}

export interface AnalyzerDeps {
  /** Called only when a game is actually analysed, so the worker is not started needlessly. */
  engine: () => Engine;
  /** Newest first (as `listGames` sorts them); games are analysed in this order. */
  listGames: () => Promise<ImportedGame[]>;
  analysedIds: () => Promise<Set<string>>;
  save: (a: GameAnalysis) => Promise<void>;
  /** Checked before saving, so a game deleted mid-analysis leaves no orphan analysis behind. */
  gameExists: (id: string) => Promise<boolean>;
  names: () => UsernameLists;
  enabled: () => boolean;
}

const isAbort = (e: unknown) => (e as { name?: string })?.name === 'AbortError';

/**
 * Analyses every stored game without a complete analysis, one at a time, newest first. Yields the
 * engine whenever the foreground holds it (aborting the current game, which is redone later).
 */
export function createBackgroundAnalyzer(deps: AnalyzerDeps): BackgroundAnalyzer {
  let status: AnalyzerStatus = { state: 'idle', done: 0, total: 0, skipped: 0 };
  const listeners = new Set<(s: AnalyzerStatus) => void>();
  let started = false;
  let disposed = false;
  let userPaused = false;
  let looping = false;
  let rescan = false;
  let current: AbortController | null = null;
  let stopHeldWatch: (() => void) | null = null;
  /** Games that can't be analysed (unreadable moves, no engine answer); not retried this session. */
  const skipped = new Set<string>();

  const set = (patch: Partial<AnalyzerStatus>) => {
    const next: AnalyzerStatus = { ...status, ...patch };
    if (next.state !== 'error') delete next.error;
    if (next.state === status.state && next.done === status.done && next.total === status.total
        && next.skipped === status.skipped && next.error === status.error) return;
    status = next;
    for (const cb of [...listeners]) cb(status);
  };

  const halted = () => disposed || userPaused || !deps.enabled();

  function kick() {
    if (!started || disposed || status.state === 'error') return;
    rescan = true;
    if (looping) return;
    looping = true;
    loop().catch((e: unknown) => {
      set({ state: 'error', error: e instanceof Error ? e.message : 'Background analysis failed.' });
    }).finally(() => {
      looping = false;
      if (rescan) kick(); // a release or refresh raced the loop's exit
    });
  }

  async function loop(): Promise<void> {
    while (rescan) {
      rescan = false;
      if (disposed) return;
      if (halted()) { set({ state: 'paused' }); return; }
      const [games, analysed] = await Promise.all([deps.listGames(), deps.analysedIds()]);
      if (disposed) return;
      const todo = games.filter(g => !analysed.has(g.id) && !skipped.has(g.id));
      let done = games.filter(g => analysed.has(g.id)).length;
      let skippedNow = games.filter(g => !analysed.has(g.id) && skipped.has(g.id)).length;
      set({ done, total: games.length, skipped: skippedNow });

      for (const g of todo) {
        if (rescan) break; // newer imports go first
        if (halted()) { if (!disposed) set({ state: 'paused' }); return; }
        if (engineHeld()) { set({ state: 'waiting' }); return; } // the release restarts the loop
        set({ state: 'running' });
        const ctrl = new AbortController();
        current = ctrl;
        try {
          const color = userColor(g, deps.names());
          const a = await analyzeGame({ gameId: g.id, sanMoves: g.sanMoves, userColor: color }, deps.engine(), {
            depth: BACKGROUND_DEPTH, explainer: explainerFor(color), signal: ctrl.signal,
          });
          if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          if (!(await deps.gameExists(g.id))) { rescan = true; break; } // deleted: recount without it
          if (disposed) return;
          try {
            await deps.save(a);
          } catch {
            if (!disposed) set({ state: 'error', error: SAVE_ERROR });
            return;
          }
          set({ done: ++done });
        } catch (e) {
          if (disposed) return;
          if (isAbort(e)) {
            // held, paused or disabled mid-game: the partial is discarded and the game redone later
            if (halted()) set({ state: 'paused' });
            else if (engineHeld()) set({ state: 'waiting' });
            else { rescan = true; break; }
            return;
          }
          if (e instanceof EngineError && !(e instanceof NoAnalysisError)) {
            set({ state: 'error', error: e.message }); // the engine itself failed: stop
            return;
          }
          skipped.add(g.id);
          set({ skipped: ++skippedNow });
        } finally {
          if (current === ctrl) current = null;
        }
      }
      if (!rescan) set({ state: 'done' });
    }
  }

  return {
    start() {
      if (started || disposed) return;
      started = true;
      stopHeldWatch = onEngineHeldChange(held => {
        if (held) current?.abort();
        else kick();
      });
      kick();
    },
    pause() {
      userPaused = true;
      current?.abort();
      if (status.state !== 'error' && !looping) set({ state: 'paused' });
    },
    resume() {
      userPaused = false;
      if (status.state === 'error') set({ state: 'idle' });
      kick();
    },
    refresh() {
      if (!deps.enabled()) current?.abort();
      kick();
    },
    status: () => status,
    subscribe(cb) {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    },
    dispose() {
      disposed = true;
      current?.abort();
      stopHeldWatch?.();
      listeners.clear();
    },
  };
}

// ---- the app's single instance ----

let latest = (() => {
  const s = loadSettings();
  return { names: s.usernames, enabled: s.backgroundAnalysis };
})();
let instance: BackgroundAnalyzer | null = null;

function appAnalyzer(): BackgroundAnalyzer {
  return (instance ??= createBackgroundAnalyzer({
    engine: getSharedEngine,
    listGames,
    analysedIds: listAnalysedGameIds,
    save: saveAnalysis,
    gameExists: async id => (await getGame(id)) !== undefined,
    names: () => latest.names,
    enabled: () => latest.enabled,
  }));
}

/** Rescan for unanalysed games (after an import or a saved review). No-op until the app has started the analyzer. */
export function refreshBackgroundAnalysis(): void {
  instance?.refresh();
}

/** Starts the app's background analyzer (once, StrictMode-safe) and follows its status. */
export function useBackgroundAnalyzer(): AnalyzerStatus & { pause(): void; resume(): void; refresh(): void } {
  const [settings] = useSettings();
  const analyzer = appAnalyzer();
  const status = useSyncExternalStore(analyzer.subscribe, analyzer.status);

  useEffect(() => {
    latest = { names: settings.usernames, enabled: settings.backgroundAnalysis };
    analyzer.start(); // idempotent; the instance lives as long as the app
    analyzer.refresh(); // names or the on/off switch changed
  }, [analyzer, settings.usernames, settings.backgroundAnalysis]);

  return { ...status, pause: analyzer.pause, resume: analyzer.resume, refresh: analyzer.refresh };
}
