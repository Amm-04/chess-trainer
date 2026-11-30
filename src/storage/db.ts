import { createStore, delMany, entries, get, getMany, keys, set, setMany } from 'idb-keyval';
import { ANALYSIS_VERSION, type GameAnalysis } from '../analysis/types';
import type { ImportedGame } from '../import/pgn';

export const store = createStore('chess-trainer', 'kv');

const gameKey = (id: string) => `game:${id}`;
const analysisKey = (gameId: string, depth: number) => `analysis:${gameId}:${depth}`;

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
  const all = await entries<string, ImportedGame>(store);
  return all
    .filter(([k]) => k.startsWith('game:'))
    .map(([, g]) => g)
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

export function saveAnalysis(a: GameAnalysis): Promise<void> {
  return set(analysisKey(a.gameId, a.depth), a, store);
}

