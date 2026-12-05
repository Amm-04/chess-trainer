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
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await loadProfile('lichess', 'alice', async () => { throw new Error('boom'); }, 5);
    expect(r.data).toBeUndefined();
    expect(r.stale).toBe(true);
    expect(r.error).toBeInstanceOf(FetchError);
    expect(r.error?.kind).toBe('unknown');
    expect(r.error?.message).toBe('Something went wrong loading this profile.');
    spy.mockRestore();
  });

  it('keeps stale cache and reports not-found', async () => {
    await saveCachedProfile(cached(1000));
    const err = new FetchError('not-found', 'gone');
    const r = await loadProfile('lichess', 'alice', async () => { throw err; }, 1000 + PROFILE_MAX_AGE_MS);
    expect(r).toMatchObject({ stale: true, error: err });
    expect(r.data?.profile.fetchedAt).toBe(1000);
  });

  it('treats a cache stamped in the future as stale', async () => {
    await saveCachedProfile(cached(5000));
    const fetcher = vi.fn(async () => cached(10));
    await loadProfile('lichess', 'alice', fetcher, 10);
    expect(fetcher).toHaveBeenCalled();
  });

  it('keys the cache by the requested username', async () => {
    const c = cached(1);
    c.profile.username = '';
    await loadProfile('lichess', 'Alice', async () => c, 1);
    expect(await getCachedProfile('lichess', 'alice')).toBeDefined();
  });

  it('survives cache read and write failures', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const orig = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = () => { throw new Error('idb down'); };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => { throw new Error('idb down'); };
    try {
      const fresh = cached(5);
      expect(await loadProfile('lichess', 'alice', async () => fresh, 5)).toEqual({ data: fresh, stale: false });
    } finally {
      IDBObjectStore.prototype.get = orig; IDBObjectStore.prototype.put = put; spy.mockRestore();
    }
  });
});
