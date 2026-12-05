import { useCallback, useEffect, useRef, useState } from 'react';
import type { FetchError } from '../../import/fetchers';
import { fetchChessComProfile, fetchLichessProfile, type RatedClass, type SiteProfile } from '../../import/profiles';
import { loadProfile, type CachedProfile } from '../../storage/profileCache';
import { Button } from '../kit/Button';
import { Card } from '../kit/Card';
import { Skeleton } from '../kit/Skeleton';

export type Site = SiteProfile['site'];
export const SITE_NAME: Record<Site, string> = { lichess: 'Lichess', 'chess.com': 'Chess.com' };
export const CLASS_NAME: Record<RatedClass, string> = {
  bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', daily: 'Daily', puzzle: 'Puzzles',
};

export interface ProfileState {
  data?: CachedProfile; error?: FetchError; loading: boolean; refreshing: boolean; refresh: () => void;
}

const FETCHERS: Record<Site, (u: string) => Promise<CachedProfile>> = {
  lichess: u => fetchLichessProfile(u),
  'chess.com': u => fetchChessComProfile(u).then(profile => ({ profile })),
};

/** Cached public profile (refetched when older than a day); `refresh` fetches now, keeping the cache on failure. */
export function useProfile(site: Site, username: string | undefined): ProfileState {
  const [state, setState] = useState<Omit<ProfileState, 'refresh'>>({ loading: !!username, refreshing: false });
  const req = useRef(0);
  const run = useCallback((force: boolean) => {
    if (!username) { setState({ loading: false, refreshing: false }); return; }
    const id = ++req.current;
    setState(s => ({ ...s, loading: !s.data, refreshing: force }));
    // An infinite "now" makes any cached copy look stale, so loadProfile fetches.
    void loadProfile(site, username, FETCHERS[site], force ? Number.POSITIVE_INFINITY : Date.now()).then(r => {
      if (id !== req.current) return;
      setState({ data: r.data, error: r.error, loading: false, refreshing: false });
    });
  }, [site, username]);
  useEffect(() => {
    run(false);
    return () => { req.current++; };
  }, [run]);
  return { ...state, refresh: () => run(true) };
}

function flag(country: string | undefined): string | null {
  if (!country || !/^[A-Za-z]{2}$/.test(country)) return null;
  return [...country.toUpperCase()].map(c => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join('');
}

const MINUTE = 60_000;
export function ago(t: number, now = Date.now()): string {
  const d = Math.max(0, now - t);
  if (d < MINUTE) return 'just now';
  if (d < 60 * MINUTE) return `${Math.floor(d / MINUTE)} min ago`;
  if (d < 24 * 60 * MINUTE) return `${Math.floor(d / (60 * MINUTE))} h ago`;
  const days = Math.floor(d / (24 * 60 * MINUTE));
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/** Highest rating in the site's own history for a class (Lichess); Chess.com reports its best directly. */
function peak(data: CachedProfile, cls: RatedClass): number | undefined {
  const pts = data.history?.[cls];
  return pts?.length ? Math.max(...pts.map(p => p.rating)) : undefined;
}

/** The URL if it parses as https, else undefined: profile data comes from the sites' APIs, unchecked. */
function httpsUrl(u: string | undefined): string | undefined {
  if (!u) return undefined;
  try {
    return new URL(u).protocol === 'https:' ? u : undefined;
  } catch {
    return undefined;
  }
}

export function ProfileCard({ site, username, state }: { site: Site; username: string; state: ProfileState }) {
  const { data, error, loading, refreshing, refresh } = state;
  const p = data?.profile;
  const name = SITE_NAME[site];
  const f = flag(p?.country);
  const [failedAvatar, setFailedAvatar] = useState<string | undefined>(undefined);
  const avatarUrl = httpsUrl(p?.avatarUrl);
  const profileUrl = httpsUrl(p?.url);
  return (
    <Card aria-label={`${name} profile`} className="flex min-w-0 flex-col gap-4 p-5">
      <header className="flex items-center gap-3">
        {avatarUrl && failedAvatar !== avatarUrl
          ? (
            <img src={avatarUrl} alt="" referrerPolicy="no-referrer" loading="lazy"
              onError={() => setFailedAvatar(avatarUrl)}
              className="size-11 shrink-0 rounded-md border border-line object-cover" />
          )
          : (
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-md border border-line bg-raised text-lg font-semibold text-muted">
              {(p?.username || username).slice(0, 1).toUpperCase()}
            </span>
          )}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs text-muted">{name}</span>
          <span className="flex min-w-0 items-center gap-2">
            {p && profileUrl ? (
              <a href={profileUrl} target="_blank" rel="noreferrer" className="truncate font-semibold text-fg hover:underline">{p.username || username}</a>
            ) : <span className="truncate font-semibold text-fg">{p?.username || username}</span>}
            {f && <span title={p!.country} aria-label={`Country ${p!.country}`}>{f}</span>}
          </span>
        </div>
        <Button size="sm" variant="ghost" onClick={refresh} disabled={loading || refreshing}>
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </Button>
      </header>

      {loading && !data && (
        <div className="flex flex-col gap-2" aria-label={`Loading ${name} profile`}>
          <Skeleton className="h-5" /><Skeleton className="h-5" /><Skeleton className="h-5 w-2/3" />
        </div>
      )}

      {error && (
        <p role="alert" className="m-0 rounded-md border border-danger/45 bg-danger/12 px-3 py-2 text-sm text-danger-fg">
          {error.message}
          {data && <span className="text-muted"> Showing the copy saved {ago(data.profile.fetchedAt)}.</span>}
        </p>
      )}

      {p && (
        p.ratings.length === 0
          ? <p className="m-0 text-sm text-muted">No rated games on {name} yet.</p>
          : (
            <table className="w-full border-collapse text-sm tabular-nums">
              <caption className="sr-only">{name} ratings</caption>
              <thead className="text-xs text-muted">
                <tr>
                  <th className="pb-1 text-left font-medium">Class</th>
                  <th className="pb-1 text-right font-medium">Rating</th>
                  <th className="pb-1 text-right font-medium">Best</th>
                  <th className="pb-1 text-right font-medium">Games</th>
                </tr>
              </thead>
              <tbody>
                {p.ratings.map(r => {
                  // Chess.com gives only the highest puzzle rating, not a current one.
                  const highestOnly = site === 'chess.com' && r.cls === 'puzzle';
                  const best = highestOnly ? r.rating : r.best ?? peak(data!, r.cls);
                  return (
                    <tr key={r.cls} className="border-t border-line">
                      <th scope="row" className="py-1.5 text-left font-normal text-muted">{CLASS_NAME[r.cls]}</th>
                      <td className="py-1.5 text-right font-semibold text-fg">
                        {highestOnly ? <span className="font-normal text-muted">—</span> : r.rating}
                        {r.provisional && <span title="Provisional rating" className="text-muted">?</span>}
                      </td>
                      <td className="py-1.5 text-right text-muted">{best ?? '—'}</td>
                      <td className="py-1.5 text-right text-muted">{r.games ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
      )}

      {p && (
        <p className="m-0 text-xs text-subtle">
          {p.record && <>{p.record.win + p.record.draw + p.record.loss} games on {name} · </>}
          {site === 'lichess' && 'Best is the peak in the rating history · '}
          Updated {ago(p.fetchedAt)}
        </p>
      )}
    </Card>
  );
}
