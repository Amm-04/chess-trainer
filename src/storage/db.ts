import { createStore, delMany, get, getMany, keys, set, setMany } from 'idb-keyval';
import { ANALYSIS_VERSION, BACKGROUND_DEPTH, type GameAnalysis } from '../analysis/types';
import type { ImportedGame } from '../import/pgn';
import { DEPTH_OPTIONS } from './settings';

export const store = createStore('chess-trainer', 'kv');

const gameKey = (id: string) => `game:${id}`;
const analysisKey = (gameId: string, depth: number) => `analysis:${gameId}:${depth}`;
/** Every depth an analysis is saved at: the Settings choices and the background analyzer's. */
const ANALYSIS_DEPTHS = [...new Set<number>([...DEPTH_OPTIONS, BACKGROUND_DEPTH])];

/** The game id of an `analysis:<id>:<depth>` key, or null for any other key. */
function analysisGameId(k: string): string | null {
  if (!k.startsWith('analysis:')) return null;
  const cut = k.lastIndexOf(':');
  return /^\d+$/.test(k.slice(cut + 1)) ? k.slice('analysis:'.length, cut) : null;
}

/** Reads only the given keys (never the whole store, which would deserialise every record). */
async function readKeys<T>(ks: string[]): Promise<(T | undefined)[]> {
  return ks.length ? getMany<T | undefined>(ks, store) : [];
}

export async function saveGames(games: ImportedGame[]): Promise<{ added: number; duplicates: number }> {
  const existing = await getMany(games.map(g => gameKey(g.id)), store);
  const seen = new Set<string>();
  const fresh: ImportedGame[] = [];
  let duplicates = 0;
  games.forEach((g, i) => {
    if (existing[i] !== undefined || seen.has(g.id)) { duplicates++; return; }
    seen.add(g.id);
    fresh.push(g);
  });
  await setMany(fresh.map(g => [gameKey(g.id), g] as [string, ImportedGame]), store);
  return { added: fresh.length, duplicates };
}

export async function listGames(): Promise<ImportedGame[]> {
  const gameKeys = (await keys<string>(store)).filter(k => typeof k === 'string' && k.startsWith('game:'));
  return (await readKeys<ImportedGame>(gameKeys))
    .filter((g): g is ImportedGame => g !== undefined) // deleted between the two reads
    .sort((a, b) => {
      const da = a.date.includes('?') ? '' : a.date; // unknown dates sort last
      const db = b.date.includes('?') ? '' : b.date;
      return da < db ? 1 : da > db ? -1 : b.importedAt - a.importedAt;
    });
}

export function getGame(id: string): Promise<ImportedGame | undefined> {
  return get<ImportedGame>(gameKey(id), store);
}

export async function deleteGame(id: string): Promise<void> {
  const prefix = `analysis:${id}:`;
  const all = await keys<string>(store);
  await delMany([gameKey(id), ...all.filter(k => k.startsWith(prefix) && /^\d+$/.test(k.slice(prefix.length)))], store);
}

export async function getAnalysis(gameId: string, depth: number): Promise<GameAnalysis | undefined> {
  const a = await get<GameAnalysis>(analysisKey(gameId, depth), store);
  return a && a.version === ANALYSIS_VERSION ? a : undefined;
}

/** Every stored analysis of the current version, with the game id parsed from its key. */
async function currentAnalyses(): Promise<{ gameId: string; a: GameAnalysis }[]> {
  const found: { gameId: string; k: string }[] = [];
  for (const k of await keys<string>(store)) {
    const gameId = typeof k === 'string' ? analysisGameId(k) : null;
    if (gameId !== null) found.push({ gameId, k });
  }
  const values = await readKeys<GameAnalysis>(found.map(f => f.k));
  const out: { gameId: string; a: GameAnalysis }[] = [];
  found.forEach(({ gameId }, i) => {
    const a = values[i];
    if (a?.version === ANALYSIS_VERSION) out.push({ gameId, a });
  });
  return out;
}

/** Complete beats partial, then deeper wins. */
const better = (a: GameAnalysis, than: GameAnalysis | undefined) =>
  !than || (a.complete && !than.complete) || (a.complete === than.complete && a.depth > than.depth);

/** The most useful stored analysis of a game at any depth the app saves at: complete beats partial, then deeper wins. */
export async function getBestAnalysis(gameId: string): Promise<GameAnalysis | undefined> {
  let best: GameAnalysis | undefined;
  for (const a of await readKeys<GameAnalysis>(ANALYSIS_DEPTHS.map(d => analysisKey(gameId, d)))) {
    if (a?.version === ANALYSIS_VERSION && better(a, best)) best = a;
  }
  return best;
}

/** `getBestAnalysis` for every analysed game, reading only the analysis records. */
export async function getBestAnalyses(): Promise<Map<string, GameAnalysis>> {
  const best = new Map<string, GameAnalysis>();
  for (const { gameId, a } of await currentAnalyses()) {
    if (better(a, best.get(gameId))) best.set(gameId, a);
  }
  return best;
}

/** Ids of the games that have a complete analysis (current version) at any depth. */
export async function listAnalysedGameIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const { gameId, a } of await currentAnalyses()) if (a.complete) ids.add(gameId);
  return ids;
}

export function saveAnalysis(a: GameAnalysis): Promise<void> {
  return set(analysisKey(a.gameId, a.depth), a, store);
}

