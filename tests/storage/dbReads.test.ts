import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clear, entries, getMany } from 'idb-keyval';
import {
  getBestAnalyses, getBestAnalysis, listAnalysedGameIds, listGames, saveAnalysis, saveGames, store,
} from '../../src/storage/db';
import { ANALYSIS_VERSION, type GameAnalysis } from '../../src/analysis/types';
import type { ImportedGame } from '../../src/import/pgn';

vi.mock('idb-keyval', async orig => {
  const actual = await orig<typeof import('idb-keyval')>();
  return { ...actual, entries: vi.fn(actual.entries), getMany: vi.fn(actual.getMany) };
});

const game = (id: string): ImportedGame => ({
  id, site: 'other', white: 'alice', black: 'bob', result: '1-0', date: '2024.01.01',
  sanMoves: ['e4'], pgn: '1. e4', importedAt: 1, source: 'paste',
});
const analysis = (gameId: string, depth: number, version = ANALYSIS_VERSION, complete = true): GameAnalysis => ({
  gameId, depth, version, complete, moves: [],
  accuracy: { w: 90, b: 80 },
  counts: {
    w: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    b: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
  },
});

/** Every key passed to getMany since the last reset. */
const keysRead = () => vi.mocked(getMany).mock.calls.flatMap(([ks]) => ks as string[]);

beforeEach(async () => {
  await clear(store);
  await saveGames([game('1'), game('2')]);
  await saveAnalysis(analysis('1', 12));
  await saveAnalysis(analysis('1', 16));
  await saveAnalysis(analysis('2', 20, ANALYSIS_VERSION - 1));
  vi.mocked(entries).mockClear();
  vi.mocked(getMany).mockClear();
});

describe('targeted store reads', () => {
  it('listGames reads only game records', async () => {
    expect((await listGames()).map(g => g.id).sort()).toEqual(['1', '2']);
    expect(entries).not.toHaveBeenCalled();
    expect(keysRead().every(k => k.startsWith('game:'))).toBe(true);
  });

  it('getBestAnalysis reads only the possible depth keys of that game', async () => {
    expect(await getBestAnalysis('1')).toMatchObject({ depth: 16 });
    expect(entries).not.toHaveBeenCalled();
    expect(keysRead().sort()).toEqual(['analysis:1:12', 'analysis:1:16', 'analysis:1:20']);
  });

  it('getBestAnalysis still skips stale versions at a possible depth', async () => {
    expect(await getBestAnalysis('2')).toBeUndefined();
  });

  it('getBestAnalyses and listAnalysedGameIds never read game records', async () => {
    const best = await getBestAnalyses();
    expect([...best.keys()]).toEqual(['1']);
    expect(await listAnalysedGameIds()).toEqual(new Set(['1']));
    expect(entries).not.toHaveBeenCalled();
    expect(keysRead().length).toBeGreaterThan(0);
    expect(keysRead().every(k => k.startsWith('analysis:'))).toBe(true);
  });
});
