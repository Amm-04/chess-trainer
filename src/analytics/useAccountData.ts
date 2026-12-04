import { useEffect, useMemo, useState } from 'react';
import type { GameAnalysis } from '../analysis/types';
import { loadOpenings, type OpeningIndex } from '../openings/lookup';
import { getBestAnalysis, listAnalysedGameIds, listGames } from '../storage/db';
import { useSettings } from '../storage/SettingsContext';
import { gameFacts, type GameFacts } from './facts';
import { applyFilter, summarize, type Filter, type Summary } from './summaries';

export interface AccountData {
  /** The games that pass `filter`. */
  facts: GameFacts[];
  summary: Summary;
  /** Every stored game, unfiltered (rating history from imported games, empty states). */
  all: GameFacts[];
  /** False when the opening names couldn't be loaded: no game has an opening then. */
  openingsLoaded: boolean;
  /** True until the first load finishes; later reloads keep the previous data on screen. */
  loading: boolean;
}

/**
 * Facts for every stored game and the summary of those passing `filter`. Reloads when the usernames
 * change or `reloadKey` does (e.g. the background analyzer's done count).
 */
export function useAccountData(filter: Filter, reloadKey: unknown = 0): AccountData {
  const [settings] = useSettings();
  const names = settings.usernames;
  const [all, setAll] = useState<GameFacts[] | null>(null);
  const [openingsLoaded, setOpeningsLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [games, analysedIds, openings] = await Promise.all([
        listGames(),
        listAnalysedGameIds(),
        loadOpenings().catch((): OpeningIndex | null => null),
      ]);
      // Only complete analyses count, so only those games need their analysis read.
      const analyses = new Map<string, GameAnalysis | undefined>();
      await Promise.all(games.filter(g => analysedIds.has(g.id)).map(async g => {
        analyses.set(g.id, await getBestAnalysis(g.id));
      }));
      if (!alive) return;
      setAll(games.map(g => gameFacts(g, analyses.get(g.id), names, openings)));
      setOpeningsLoaded(openings !== null);
    })().catch((e: unknown) => {
      console.error('Account data failed to load', e);
      if (alive) setAll(prev => prev ?? []);
    });
    return () => { alive = false; };
  }, [names, reloadKey]);

  const facts = useMemo(() => applyFilter(all ?? [], filter), [all, filter]);
  const summary = useMemo(() => summarize(facts), [facts]);
  return { facts, summary, all: all ?? [], openingsLoaded, loading: all === null };
}
