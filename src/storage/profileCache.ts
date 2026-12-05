import { get, set } from 'idb-keyval';
import { FetchError } from '../import/fetchers';
import type { RatingHistory, SiteProfile } from '../import/profiles';
import { store } from './db';

export interface CachedProfile { profile: SiteProfile; history?: RatingHistory }
export const PROFILE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const key = (site: SiteProfile['site'], u: string) => `profile:${site}:${u.trim().toLowerCase()}`;

export function getCachedProfile(site: SiteProfile['site'], u: string): Promise<CachedProfile | undefined> {
  return get<CachedProfile>(key(site, u), store);
}

/** Keyed by `u` (the username that was requested) when given, else the profile's own username. */
export function saveCachedProfile(c: CachedProfile, u: string = c.profile.username): Promise<void> {
  return set(key(c.profile.site, u), c, store);
}

/** Fresh cache is returned untouched; otherwise fetch, falling back to the stale cache on failure. Never rejects. */
export async function loadProfile(
  site: SiteProfile['site'], u: string, fetcher: (u: string) => Promise<CachedProfile>, now: number = Date.now(),
): Promise<{ data?: CachedProfile; error?: FetchError; stale: boolean }> {
  let cached: CachedProfile | undefined;
  try { cached = await getCachedProfile(site, u); } catch (e) { console.error('Profile cache read failed', e); }
  const age = cached ? now - cached.profile.fetchedAt : Infinity;
  if (cached && age >= 0 && age < PROFILE_MAX_AGE_MS) return { data: cached, stale: false };
  try {
    const data = await fetcher(u);
    try { await saveCachedProfile(data, u); } catch (e) { console.error('Profile cache write failed', e); }
    return { data, stale: false };
  } catch (e) {
    let error: FetchError;
    if (e instanceof FetchError) error = e;
    else {
      console.error(e);
      error = new FetchError('unknown', 'Something went wrong loading this profile.');
    }
    return { data: cached, error, stale: true };
  }
}
