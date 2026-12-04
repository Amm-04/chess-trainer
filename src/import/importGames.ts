import { saveGames } from '../storage/db';
import type { Settings } from '../storage/settings';
import { fetchChessComGames, fetchLichessPgn } from './fetchers';
import { importPgnText, splitPgn, type ImportedGame } from './pgn';

export type FetchSite = 'chesscom' | 'lichess';
export interface ImportItem { text: string; siteAccuracy?: ImportedGame['siteAccuracy'] }
export interface ImportOutcome {
  added: number;
  /** In-batch duplicates plus games already stored. */
  duplicates: number;
  empty: number;
  /** One message per game that couldn't be read. */
  errors: string[];
}

/** Fetch a user's recent games as PGN texts (Chess.com's come with its accuracy, when it reviewed the game). */
export async function fetchItems(site: FetchSite, name: string, chesscomFetch: Settings['chesscomFetch']): Promise<ImportItem[]> {
  if (site === 'lichess') return [{ text: await fetchLichessPgn(name) }];
  const fetched = await fetchChessComGames(name, chesscomFetch);
  return fetched.map(g => ({ text: g.pgn, siteAccuracy: g.siteAccuracy }));
}

/** Parse and store PGN texts. The caller refreshes the background analyzer when games were added. */
export async function importItems(items: ImportItem[], source: ImportedGame['source']): Promise<ImportOutcome> {
  let duplicates = 0;
  let empty = 0;
  const errors: string[] = [];
  const games: ImportedGame[] = [];
  for (const { text, siteAccuracy } of items) {
    const r = importPgnText(text, source);
    // importPgnText drops in-batch duplicates silently; count them from the difference.
    duplicates += splitPgn(text).length - r.games.length - r.errors.length - r.empty;
    empty += r.empty;
    errors.push(...r.errors.map(e => e.error));
    for (const g of r.games) games.push(siteAccuracy ? { ...g, siteAccuracy } : g);
  }
  const saved = await saveGames(games);
  return { added: saved.added, duplicates: duplicates + saved.duplicates, empty, errors };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function importSummary(o: ImportOutcome): string {
  return `Imported ${plural(o.added, 'game', 'games')} (${plural(o.duplicates, 'duplicate', 'duplicates')} skipped)`
    + (o.empty > 0 ? `. ${plural(o.empty, 'empty game', 'empty games')} skipped.` : '');
}

export const unreadableSummary = (n: number) => `${plural(n, 'game', 'games')} couldn't be read.`;
