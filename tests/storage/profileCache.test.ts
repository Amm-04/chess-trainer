import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { store } from '../../src/storage/db';
import {
  getCachedProfile, saveCachedProfile, loadProfile, PROFILE_MAX_AGE_MS, type CachedProfile,
} from '../../src/storage/profileCache';
import { FetchError } from '../../src/import/fetchers';

const cached = (fetchedAt: number, rating = 1500): CachedProfile => ({
  profile: { site: 'lichess', username: 'Alice', url: 'u', ratings: [{ cls: 'blitz', rating, games: 5 }], fetchedAt },
});

beforeEach(async () => { await clear(store); });

describe('profile cache', () => {
  it('round-trips with case-insensitive username', async () => {
    await saveCachedProfile(cached(1));
    expect((await getCachedProfile('lichess', 'ALICE'))?.profile.fetchedAt).toBe(1);
    expect(await getCachedProfile('chess.com', 'alice')).toBeUndefined();
  });

  it('returns a fresh cache without fetching', async () => {
    await saveCachedProfile(cached(1000));
    const fetcher = vi.fn();
    const r = await loadProfile('lichess', 'alice', fetcher, 1000 + PROFILE_MAX_AGE_MS - 1);
    expect(fetcher).not.toHaveBeenCalled();
    expect(r).toMatchObject({ stale: false });
    expect(r.data?.profile.fetchedAt).toBe(1000);
  });

  it('fetches and stores when the cache is stale', async () => {
    await saveCachedProfile(cached(1000));
    const fresh = cached(5_000_000_000, 1700);
    const r = await loadProfile('lichess', 'alice', async () => fresh, 1000 + PROFILE_MAX_AGE_MS);
    expect(r).toEqual({ data: fresh, stale: false });
    expect((await getCachedProfile('lichess', 'alice'))?.profile.ratings[0].rating).toBe(1700);
  });

  it('keeps cached profile on network error', async () => {
    await saveCachedProfile(cached(1000));
    const err = new FetchError('network', 'down');
    const r = await loadProfile('lichess', 'alice', async () => { throw err; }, 1000 + PROFILE_MAX_AGE_MS + 1);
    expect(r.stale).toBe(true);
    expect(r.error).toBe(err);
    expect(r.data?.profile.fetchedAt).toBe(1000);
  });

  it('returns only the error with nothing cached', async () => {
    const r = await loadProfile('lichess', 'alice', async () => { throw new Error('boom'); }, 5);
    expect(r.data).toBeUndefined();
    expect(r.stale).toBe(true);
    expect(r.error).toBeInstanceOf(FetchError);
  });
});
