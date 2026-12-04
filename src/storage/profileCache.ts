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

export function saveCachedProfile(c: CachedProfile): Promise<void> {
  return set(key(c.profile.site, c.profile.username), c, store);
}

/** Fresh cache is returned untouched; otherwise fetch, falling back to the stale cache on failure. */
export async function loadProfile(
  site: SiteProfile['site'], u: string, fetcher: (u: string) => Promise<CachedProfile>, now: number = Date.now(),
): Promise<{ data?: CachedProfile; error?: FetchError; stale: boolean }> {
  const cached = await getCachedProfile(site, u);
  if (cached && now - cached.profile.fetchedAt < PROFILE_MAX_AGE_MS) return { data: cached, stale: false };
  try {
    const data = await fetcher(u);
    await saveCachedProfile(data);
    return { data, stale: false };
  } catch (e) {
    const error = e instanceof FetchError ? e : new FetchError('network', "Couldn't load that profile.");
    return { data: cached, error, stale: true };
  }
}
