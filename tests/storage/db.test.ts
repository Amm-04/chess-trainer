import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clear } from 'idb-keyval';
import { saveGames, listGames, getGame, deleteGame, getAnalysis, saveAnalysis, store } from '../../src/storage/db';
import { ANALYSIS_VERSION, type GameAnalysis } from '../../src/analysis/types';
import type { ImportedGame } from '../../src/import/pgn';

const game = (id: string, date: string, importedAt = 1): ImportedGame => ({
  id, site: 'other', white: 'a', black: 'b', result: '1-0', date,
  sanMoves: ['e4'], pgn: '1. e4', importedAt, source: 'paste',
});
const analysis = (gameId: string, depth: number, version = ANALYSIS_VERSION): GameAnalysis => ({
  gameId, depth, version, complete: true, moves: [],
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
