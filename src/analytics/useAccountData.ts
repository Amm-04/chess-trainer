import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadOpenings, type OpeningIndex } from '../openings/lookup';
import { getBestAnalyses, listGames } from '../storage/db';
import { useSettings } from '../storage/SettingsContext';
import { gameFacts, type GameFacts } from './facts';
import { applyFilter, summarize, type Filter, type Summary } from './summaries';

export interface AccountData {
  /** The games that pass `filter`. */
  facts: GameFacts[];
  summary: Summary;
  /** Every stored game, unfiltered (rating history from imported games, empty states). */
  all: GameFacts[];
  /** Each stored game's PGN TimeControl tag, by id. */
  timeControls: Map<string, string | undefined>;
  /** False when the opening names couldn't be loaded: no game has an opening then. */
  openingsLoaded: boolean;
  /** True until the first load finishes; later reloads keep the previous data on screen. */
  loading: boolean;
  /** The last load failed (the stored games couldn't be read). */
  error: boolean;
  retry: () => void;
}

/** While the background analyzer keeps finishing games, reload at most this often. */
export const RELOAD_INTERVAL_MS = 5000;

/**
 * Calls `bump` after `reloadKey` changes, at most once per `throttleMs`: a pending reload waits until
 * throttleMs after the last load started. Set the returned ref to Date.now() when a load starts.
 */
export function useThrottledReload(
  reloadKey: unknown, throttleMs: number, bump: (f: (n: number) => number) => void,
): { current: number } {
  const lastLoad = useRef(0);
  const prevKey = useRef(reloadKey);
  useEffect(() => {
    if (Object.is(prevKey.current, reloadKey)) return;
    prevKey.current = reloadKey;
    const t = setTimeout(() => bump(n => n + 1), Math.max(0, lastLoad.current + throttleMs - Date.now()));
    return () => clearTimeout(t);
  }, [reloadKey, throttleMs, bump]);
  return lastLoad;
}

/**
 * Facts for every stored game and the summary of those passing `filter`. Reloads when the usernames
 * change, and after `reloadKey` changes (e.g. the analyzer's done count), at most once per `throttleMs`.
 */
export function useAccountData(filter: Filter, reloadKey: unknown = 0, throttleMs = RELOAD_INTERVAL_MS): AccountData {
  const [settings] = useSettings();
  const names = settings.usernames;
  const [loaded, setLoaded] = useState<{ all: GameFacts[]; timeControls: Map<string, string | undefined>; openings: boolean } | null>(null);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  const lastLoad = useThrottledReload(reloadKey, throttleMs, setTick);

  useEffect(() => {
    let alive = true;
    lastLoad.current = Date.now();
    (async () => {
      const [games, analyses, openings] = await Promise.all([
        listGames(),
        getBestAnalyses(),
        loadOpenings().catch((): OpeningIndex | null => null),
      ]);
      if (!alive) return;
      setLoaded({
        all: games.map(g => gameFacts(g, analyses.get(g.id), names, openings)),
        timeControls: new Map(games.map(g => [g.id, g.timeControl])),
        openings: openings !== null,
      });
      setError(false);
    })().catch((e: unknown) => {
      console.error('Account data failed to load', e);
      if (alive) setError(true);
    });
    return () => { alive = false; };
  }, [names, tick]);

  const retry = useCallback(() => { setError(false); setTick(n => n + 1); }, []);
  const all = loaded?.all;
  const facts = useMemo(() => applyFilter(all ?? [], filter), [all, filter]);
  const summary = useMemo(() => summarize(facts), [facts]);
  return {
    facts, summary, all: all ?? [], timeControls: loaded?.timeControls ?? new Map(), openingsLoaded: loaded?.openings ?? false,
    loading: loaded === null && !error, error, retry,
  };
}
