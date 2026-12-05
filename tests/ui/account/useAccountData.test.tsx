import 'fake-indexeddb/auto';
import { renderHook, waitFor } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { useAccountData } from '../../../src/analytics/useAccountData';
import { getBestAnalyses, listGames, store } from '../../../src/storage/db';

vi.mock('../../../src/storage/db', async orig => {
  const actual = await orig<typeof import('../../../src/storage/db')>();
  return { ...actual, listGames: vi.fn(actual.listGames), getBestAnalyses: vi.fn(actual.getBestAnalyses) };
});

const FILTER = { includeComputer: false };

beforeEach(async () => { await clear(store); localStorage.clear(); vi.mocked(listGames).mockClear(); vi.mocked(getBestAnalyses).mockClear(); });

describe('useAccountData', () => {
  test('one load reads the games once and the analyses once', async () => {
    const { result } = renderHook(() => useAccountData(FILTER));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(listGames).toHaveBeenCalledTimes(1);
    expect(getBestAnalyses).toHaveBeenCalledTimes(1);
  });

  test('reloads after the reload key changes, at most once per throttle interval', async () => {
    const { result, rerender } = renderHook(({ k }) => useAccountData(FILTER, k, 300), { initialProps: { k: 0 } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(listGames).toHaveBeenCalledTimes(1);
    rerender({ k: 1 });
    rerender({ k: 2 });
    rerender({ k: 3 });
    expect(listGames).toHaveBeenCalledTimes(1); // nothing straight away
    await waitFor(() => expect(listGames).toHaveBeenCalledTimes(2));
    await new Promise(r => setTimeout(r, 400));
    expect(listGames).toHaveBeenCalledTimes(2); // the burst became one reload
  });
});
