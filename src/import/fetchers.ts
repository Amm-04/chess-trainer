export type FetchErrorKind = 'not-found' | 'rate-limited' | 'network' | 'empty' | 'unknown';

export class FetchError extends Error {
  kind: FetchErrorKind;
  constructor(kind: FetchErrorKind, message: string) {
    super(message);
    this.name = 'FetchError';
    this.kind = kind;
  }
}

type FetchFn = typeof fetch;

function cleanName(username: string): string {
  const u = username.trim();
  if (!u) throw new FetchError('not-found', 'Enter a username first.');
  return u;
}

/** Fetch a response, mapping failures to FetchError. `site` is the display name. */
export async function request(
  fetchFn: FetchFn, url: string, init: RequestInit | undefined, site: string, username: string,
): Promise<Response> {
  let res: Response;
  try {
    res = init ? await fetchFn(url, init) : await fetchFn(url);
  } catch {
    throw new FetchError('network', `Couldn't reach ${site}. Check your connection.`);
  }
  if (res.ok) return res;
  if (res.status === 404) throw new FetchError('not-found', `No ${site} user named "${username}".`);
  if (res.status === 429) {
    throw new FetchError('rate-limited', `${site} is rate-limiting requests — wait a minute and try again.`);
  }
  throw new FetchError('network', `Couldn't reach ${site}. Check your connection.`);
}

async function readText(res: Response, site: string): Promise<string> {
  try { return await res.text(); } catch {
    throw new FetchError('network', `Couldn't reach ${site}. Check your connection.`);
  }
}

export async function readJson<T>(res: Response, site: string): Promise<T> {
  try { return (await res.json()) as T; } catch {
    throw new FetchError('network', `Couldn't reach ${site}. Check your connection.`);
  }
}

const emptyError = (u: string) => new FetchError('empty', `No games found for "${u}".`);

export async function fetchLichessPgn(username: string, max = 100, fetchFn: FetchFn = fetch): Promise<string> {
  const u = cleanName(username);
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(u)}?max=${max}&clocks=false&evals=false&opening=false`;
  const res = await request(fetchFn, url, { headers: { Accept: 'application/x-chess-pgn' } }, 'Lichess', u);
  const text = (await readText(res, 'Lichess')).trim();
  if (!text) throw emptyError(u);
  return text;
}

interface ChessComGame { pgn?: string; rules?: string; accuracies?: { white?: unknown; black?: unknown } }

export interface FetchedGame { pgn: string; siteAccuracy?: { white: number; black: number } }

function siteAccuracyOf(a: ChessComGame['accuracies']): FetchedGame['siteAccuracy'] {
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100;
  return ok(a?.white) && ok(a?.black) ? { white: a.white, black: a.black } : undefined;
}

const CHESSCOM_API = 'https://api.chess.com/pub/';

/** Newest-first standard-chess games from the user's most recent `months` archives, at most `maxGames`. */
export async function fetchChessComGames(
  username: string, o: { months: number; maxGames: number }, fetchFn: FetchFn = fetch,
): Promise<FetchedGame[]> {
  const u = cleanName(username);
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}/games/archives`;
  const list = await readJson<{ archives?: unknown[] }>(await request(fetchFn, base, undefined, 'Chess.com', u), 'Chess.com');
  // the list comes from the network: never follow a URL off Chess.com's public API
  const archives = (Array.isArray(list.archives) ? list.archives : [])
    .filter((a): a is string => typeof a === 'string' && a.startsWith(CHESSCOM_API))
    .slice(-Math.max(1, o.months)).reverse();
  const out: FetchedGame[] = [];
  for (const archiveUrl of archives) {
    if (out.length >= o.maxGames) break;
    const data = await readJson<{ games?: ChessComGame[] }>(
      await request(fetchFn, archiveUrl, undefined, 'Chess.com', u), 'Chess.com');
    const games = [...(data.games ?? [])].reverse(); // newest game is last within a month
    for (const g of games) {
      if (out.length >= o.maxGames) break;
      if (g.rules === 'chess' && g.pgn) out.push({ pgn: g.pgn.trim(), siteAccuracy: siteAccuracyOf(g.accuracies) });
    }
  }
  if (!out.length) throw emptyError(u);
  return out;
}
