import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clear } from 'idb-keyval';
import {
  saveGames, listGames, getGame, deleteGame, getAnalysis, saveAnalysis, store, getBestAnalysis, getBestAnalyses, listAnalysedGameIds,
} from '../../src/storage/db';
import { ANALYSIS_VERSION, type GameAnalysis } from '../../src/analysis/types';
import type { ImportedGame } from '../../src/import/pgn';

const game = (id: string, date: string, importedAt = 1): ImportedGame => ({
  id, site: 'other', white: 'a', black: 'b', result: '1-0', date,
  sanMoves: ['e4'], pgn: '1. e4', importedAt, source: 'paste',
});
const analysis = (gameId: string, depth: number, version = ANALYSIS_VERSION, complete = true): GameAnalysis => ({
  gameId, depth, version, complete, moves: [],
  accuracy: { w: 90, b: 80 },
  counts: {
    w: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    b: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
  },
});

beforeEach(async () => { await clear(store); });

describe('game library', () => {
  it('counts duplicates and does not overwrite them', async () => {
    expect(await saveGames([game('1', '2024.01.01'), game('2', '2024.01.02')])).toEqual({ added: 2, duplicates: 0 });
    const r = await saveGames([{ ...game('1', '2024.01.01'), white: 'changed' }, game('3', '2024.01.03')]);
    expect(r).toEqual({ added: 1, duplicates: 1 });
    expect((await getGame('1'))?.white).toBe('a');
  });

  it('lists newest date first, ties by importedAt, unknown dates last', async () => {
    await saveGames([
      game('old', '2023.05.05'), game('unk', '????.??.??'),
      game('newA', '2024.02.02', 1), game('newB', '2024.02.02', 5),
    ]);
    expect((await listGames()).map(g => g.id)).toEqual(['newB', 'newA', 'old', 'unk']);
  });

  it('deleteGame cascades to all analyses of that game only', async () => {
    await saveGames([game('1', '2024.01.01'), game('2', '2024.01.01')]);
    await saveAnalysis(analysis('1', 12));
    await saveAnalysis(analysis('1', 16));
    await saveAnalysis(analysis('2', 16));
    await deleteGame('1');
    expect(await getGame('1')).toBeUndefined();
    expect(await getAnalysis('1', 12)).toBeUndefined();
    expect(await getAnalysis('1', 16)).toBeUndefined();
    expect(await getAnalysis('2', 16)).toBeDefined();
    expect((await listGames()).map(g => g.id)).toEqual(['2']);
  });
});

describe('analysis cache', () => {
  it('round-trips by game and depth', async () => {
    await saveAnalysis(analysis('1', 16));
    expect((await getAnalysis('1', 16))?.accuracy.w).toBe(90);
    expect(await getAnalysis('1', 20)).toBeUndefined();
  });

  it('hides analyses with a stale version', async () => {
    await saveAnalysis(analysis('1', 16, ANALYSIS_VERSION - 1));
    expect(await getAnalysis('1', 16)).toBeUndefined();
  });
});

describe('best stored analysis', () => {
  it('prefers a complete analysis over a deeper partial one', async () => {
    await saveAnalysis(analysis('1', 12));
    await saveAnalysis(analysis('1', 20, ANALYSIS_VERSION, false));
    expect(await getBestAnalysis('1')).toMatchObject({ depth: 12, complete: true });
  });

  it('prefers the deeper of two complete analyses', async () => {
    await saveAnalysis(analysis('1', 12));
    await saveAnalysis(analysis('1', 16));
    expect(await getBestAnalysis('1')).toMatchObject({ depth: 16, complete: true });
  });

  it('falls back to the deepest partial analysis', async () => {
    await saveAnalysis(analysis('1', 12, ANALYSIS_VERSION, false));
    await saveAnalysis(analysis('1', 16, ANALYSIS_VERSION, false));
    expect(await getBestAnalysis('1')).toMatchObject({ depth: 16, complete: false });
  });

  it('ignores analyses with a stale version', async () => {
    await saveAnalysis(analysis('1', 20, ANALYSIS_VERSION - 1));
    await saveAnalysis(analysis('1', 12));
    expect(await getBestAnalysis('1')).toMatchObject({ depth: 12, version: ANALYSIS_VERSION });
    await saveAnalysis(analysis('2', 20, ANALYSIS_VERSION - 1));
    expect(await getBestAnalysis('2')).toBeUndefined();
  });

  it('does not mix up games whose ids share a prefix', async () => {
    await saveAnalysis(analysis('a:b', 20));
    await saveAnalysis(analysis('a', 12));
    expect(await getBestAnalysis('a')).toMatchObject({ gameId: 'a', depth: 12 });
    expect(await getBestAnalysis('x')).toBeUndefined();
  });

  it('reads the best analysis of every game in one pass, by the same rule', async () => {
    await saveAnalysis(analysis('1', 12));
    await saveAnalysis(analysis('1', 16));
    await saveAnalysis(analysis('2', 20, ANALYSIS_VERSION, false));
    await saveAnalysis(analysis('2', 12));
    await saveAnalysis(analysis('3', 16, ANALYSIS_VERSION, false));
    await saveAnalysis(analysis('stale', 16, ANALYSIS_VERSION - 1));
    await saveGames([game('unanalysed', '2024.01.01')]);
    const best = await getBestAnalyses();
    expect([...best.keys()].sort()).toEqual(['1', '2', '3']);
    expect(best.get('1')).toMatchObject({ depth: 16, complete: true });
    expect(best.get('2')).toMatchObject({ depth: 12, complete: true });
    expect(best.get('3')).toMatchObject({ depth: 16, complete: false });
  });

  it('lists the ids with a complete current-version analysis at any depth', async () => {
    await saveAnalysis(analysis('done12', 12));
    await saveAnalysis(analysis('lichess:XYZ', 20));
    await saveAnalysis(analysis('partial', 16, ANALYSIS_VERSION, false));
    await saveAnalysis(analysis('stale', 16, ANALYSIS_VERSION - 1));
    await saveGames([game('unanalysed', '2024.01.01')]);
    expect(await listAnalysedGameIds()).toEqual(new Set(['done12', 'lichess:XYZ']));
  });
});

describe('deleteGame id prefix collisions', () => {
  it.each([['abc', 'abc2'], ['a', 'a:b'], ['lichess', 'lichess:XYZ']])(
    'deleting %s keeps analyses of %s', async (a, b) => {
      await saveGames([game(a, '2024.01.01'), game(b, '2024.01.01')]);
      await saveAnalysis(analysis(a, 16));
      await saveAnalysis(analysis(b, 16));
      await deleteGame(a);
      expect(await getAnalysis(a, 16)).toBeUndefined();
      expect(await getAnalysis(b, 16)).toBeDefined();
      expect(await getGame(b)).toBeDefined();
    });
});
