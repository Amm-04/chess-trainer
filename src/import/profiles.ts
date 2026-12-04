import { FetchError, readJson, request } from './fetchers';

export type RatedClass = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily' | 'puzzle';
export interface SiteProfile {
  site: 'lichess' | 'chess.com'; username: string; url: string; avatarUrl?: string; country?: string;
  ratings: { cls: RatedClass; rating: number; best?: number; /** absent when the site gives no game count (Chess.com puzzles) */ games?: number; provisional?: boolean }[];
  record?: { win: number; loss: number; draw: number }; fetchedAt: number;
}
export interface RatingPoint { date: string; rating: number }
export type RatingHistory = Partial<Record<RatedClass, RatingPoint[]>>;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

const LICHESS_PERFS: [string, RatedClass][] = [
  ['bullet', 'bullet'], ['blitz', 'blitz'], ['rapid', 'rapid'], ['classical', 'classical'],
  ['correspondence', 'daily'], ['puzzle', 'puzzle'],
];
const LICHESS_HISTORY_NAMES: Record<string, RatedClass> = {
  Bullet: 'bullet', Blitz: 'blitz', Rapid: 'rapid', Classical: 'classical', Correspondence: 'daily', Puzzles: 'puzzle',
};

export function parseLichessUser(json: unknown, now: number): SiteProfile {
  const u = obj(json);
  const perfs = obj(u.perfs);
  const ratings: SiteProfile['ratings'] = [];
  for (const [key, cls] of LICHESS_PERFS) {
    const p = obj(perfs[key]);
    const rating = num(p.rating), games = num(p.games);
    if (rating === undefined || !games) continue;
    ratings.push({ cls, rating, games, ...(p.prov === true ? { provisional: true } : {}) });
  }
  const count = obj(u.count);
  const record = num(count.win) !== undefined && num(count.loss) !== undefined && num(count.draw) !== undefined
    ? { win: count.win as number, loss: count.loss as number, draw: count.draw as number } : undefined;
  const username = str(u.username) ?? str(u.id) ?? '';
  return {
    site: 'lichess', username, url: str(u.url) ?? `https://lichess.org/@/${username}`,
    country: str(obj(u.profile).country), ratings, record, fetchedAt: now,
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function parseLichessHistory(json: unknown): RatingHistory {
  const out: RatingHistory = {};
  if (!Array.isArray(json)) return out;
  for (const entry of json) {
    const e = obj(entry);
    const cls = typeof e.name === 'string' ? LICHESS_HISTORY_NAMES[e.name] : undefined;
    if (!cls || !Array.isArray(e.points)) continue;
    const points: RatingPoint[] = [];
    for (const p of e.points) {
      if (!Array.isArray(p)) continue;
      const [y, m, d, rating] = p.map(num);
      if (y === undefined || m === undefined || d === undefined || rating === undefined) continue;
      points.push({ date: `${y}-${pad(m + 1)}-${pad(d)}`, rating });
    }
    if (points.length) out[cls] = points;
  }
  return out;
}

const CHESSCOM_STATS: [string, RatedClass][] = [
  ['chess_bullet', 'bullet'], ['chess_blitz', 'blitz'], ['chess_rapid', 'rapid'], ['chess_daily', 'daily'],
];

export function parseChessComProfile(player: unknown, stats: unknown, now: number): SiteProfile {
  const pl = obj(player), st = obj(stats);
  const ratings: SiteProfile['ratings'] = [];
  const record = { win: 0, loss: 0, draw: 0 };
  for (const [key, cls] of CHESSCOM_STATS) {
    const s = obj(st[key]);
    const rating = num(obj(s.last).rating);
    const rec = obj(s.record);
    const w = num(rec.win) ?? 0, l = num(rec.loss) ?? 0, d = num(rec.draw) ?? 0;
    const games = w + l + d;
    if (rating === undefined || !games) continue;
    record.win += w; record.loss += l; record.draw += d;
    const best = num(obj(s.best).rating);
    ratings.push({ cls, rating, games, ...(best !== undefined ? { best } : {}) });
  }
  const puzzle = num(obj(obj(st.tactics).highest).rating);
  if (puzzle !== undefined) ratings.push({ cls: 'puzzle', rating: puzzle });
  const username = str(pl.username) ?? '';
  return {
    site: 'chess.com', username, url: str(pl.url) ?? `https://www.chess.com/member/${username}`,
    avatarUrl: str(pl.avatar), country: str(pl.country)?.split('/').pop(), ratings,
    record: ratings.some(r => r.cls !== 'puzzle') ? record : undefined, fetchedAt: now,
  };
}

function assertRecognised(p: SiteProfile, u: string): void {
  if (!p.username && !p.ratings.length) {
    throw new FetchError('not-found', `No ${p.site === 'lichess' ? 'Lichess' : 'Chess.com'} user named "${u}".`);
  }
}

export async function fetchLichessProfile(
  u: string, fetchFn: typeof fetch = fetch,
): Promise<{ profile: SiteProfile; history: RatingHistory }> {
  const base = `https://lichess.org/api/user/${encodeURIComponent(u)}`;
  const user = await readJson(await request(fetchFn, base, undefined, 'Lichess', u), 'Lichess');
  const hist = await readJson(await request(fetchFn, `${base}/rating-history`, undefined, 'Lichess', u), 'Lichess');
  const profile = parseLichessUser(user, Date.now());
  assertRecognised(profile, u);
  return { profile, history: parseLichessHistory(hist) };
}

export async function fetchChessComProfile(u: string, fetchFn: typeof fetch = fetch): Promise<SiteProfile> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}`;
  const player = await readJson(await request(fetchFn, base, undefined, 'Chess.com', u), 'Chess.com');
  const stats = await readJson(await request(fetchFn, `${base}/stats`, undefined, 'Chess.com', u), 'Chess.com');
  const profile = parseChessComProfile(player, stats, Date.now());
  assertRecognised(profile, u);
  return profile;
}
