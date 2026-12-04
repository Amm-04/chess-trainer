import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { AnalyzerStatus } from '../../src/analysis/backgroundAnalyzer';
import type { AnalyzedMove, GameAnalysis } from '../../src/analysis/types';
import type { ImportedGame } from '../../src/import/pgn';
import { listGames, saveAnalysis, saveGames, store } from '../../src/storage/db';
import AccountPage from '../../src/ui/pages/AccountPage';

vi.mock('../../src/storage/db', async orig => {
  const actual = await orig<typeof import('../../src/storage/db')>();
  return { ...actual, listGames: vi.fn(actual.listGames) };
});

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function game(id: string, white: string, black: string, result: string, date: string): ImportedGame {
  return {
    id, site: 'lichess', white, black, result, date, timeControl: '180+0', whiteElo: '1500', blackElo: '1520',
    sanMoves: ['e4', 'e5', 'Nf3', 'Nc6'], pgn: '', importedAt: 0, source: 'fetch',
  };
}

const GAMES = [
  game('g1', 'alice', 'bob', '1-0', '2026.11.01'),
  game('g2', 'carol', 'alice', '0-1', '2026.11.02'),
  game('g3', 'alice', 'dave', '0-1', '2026.11.03'),
];

function move(ply: number, blunder = false): AnalyzedMove {
  return {
    ply, color: ply % 2 === 1 ? 'w' : 'b', san: 'e4', uci: 'e2e4', fenBefore: START, fenAfter: START,
    evalBefore: {}, evalAfter: {}, bestLines: [], label: blunder ? 'blunder' : 'best', winLoss: 0, missedWin: false,
    explanation: blunder ? { motif: 'hung-piece', cost: '', why: '', better: '', arrows: [] } : undefined,
  };
}

const ANALYSIS: GameAnalysis = {
  gameId: 'g1', depth: 12, version: 3, complete: true, userColor: 'w', moves: [move(1), move(2), move(3, true), move(4)],
  accuracy: { w: 91.4, b: 80 },
  counts: { w: { best: 2, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 }, b: { best: 2, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } },
};

const STATUS: AnalyzerStatus = { state: 'done', done: 1, total: 3, skipped: 0 };

const setUsernames = (u: object) =>
  localStorage.setItem('chess-trainer:settings', JSON.stringify({ usernames: u }));

function renderPage(navigate = vi.fn(), analysis: AnalyzerStatus = STATUS) {
  render(<AccountPage navigate={navigate} analysis={analysis} />);
  return navigate;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
beforeEach(async () => {
  await clear(store);
  localStorage.clear();
  await saveGames(GAMES);
  await saveAnalysis(ANALYSIS);
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
});

describe('AccountPage', () => {
  test('states the accuracy coverage with the right number', async () => {
    setUsernames({ lichess: ['alice'] });
    renderPage();
    const accuracy = await screen.findByRole('region', { name: 'Accuracy' });
    expect(within(accuracy).getByText(/from 1 analysed game\b/)).toBeInTheDocument();
    expect(within(accuracy).queryByText(/from 1 analysed games/)).not.toBeInTheDocument();
  });

  test('results show 2 wins and 1 loss', async () => {
    setUsernames({ lichess: ['alice'] });
    renderPage();
    const results = await screen.findByRole('region', { name: 'Results' });
    expect(await within(results).findByText('2 wins · 0 draws · 1 loss')).toBeInTheDocument();
  });

  test('shows profile error inline', async () => {
    setUsernames({ lichess: ['alice'] });
    renderPage();
    const card = await screen.findByRole('region', { name: 'Lichess profile' });
    expect(await within(card).findByText(/No Lichess user named/)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
    // the rest of the page still renders
    expect(await screen.findByRole('region', { name: 'Results' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Openings' })).toBeInTheDocument();
  });

  test('an opening opens the Library filtered to it; a motif example opens Review at its ply', async () => {
    setUsernames({ lichess: ['alice'] });
    const navigate = renderPage();
    const openings = await screen.findByRole('region', { name: 'Openings' });
    expect(within(openings).getAllByText('accuracy 1 of 2').length).toBeGreaterThan(0);
    fireEvent.click(within(openings).getByRole('button', { name: /King's Knight Opening/ }));
    expect(navigate).toHaveBeenCalledWith({ name: 'library', opening: "King's Knight Opening", openingSide: 'w', includeComputer: false });
    const mistakes = screen.getByRole('region', { name: 'Mistakes' });
    expect(within(mistakes).getByText(/over 1 analysed game\./)).toBeInTheDocument();
    fireEvent.click(within(mistakes).getByRole('button', { name: 'See example 1: Hangs a piece' }));
    expect(navigate).toHaveBeenCalledWith({ name: 'review', gameId: 'g1', ply: 3 });
  });

  test('Chess.com rating history is derived from imported games and says so', async () => {
    await saveGames([{ ...game('c1', 'alice', 'erin', '1-0', '2026.11.04'), site: 'chess.com' }]);
    setUsernames({ chesscom: ['alice'] });
    renderPage();
    const ratings = await screen.findByRole('region', { name: 'Rating history' });
    expect(await within(ratings).findByText('from your 1 imported game')).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Chess.com profile' });
    expect(await within(card).findByText(/No Chess.com user named/)).toBeInTheDocument();
  });

  test('nothing analysed yet: accuracy and mistakes show the analyzer progress', async () => {
    await clear(store);
    await saveGames(GAMES);
    setUsernames({ lichess: ['alice'] });
    renderPage(vi.fn(), { state: 'running', done: 0, total: 3, skipped: 0 });
    const accuracy = await screen.findByRole('region', { name: 'Accuracy' });
    expect(within(accuracy).getByText(/from 0 analysed games/)).toBeInTheDocument();
    expect(within(accuracy).getByRole('progressbar', { name: 'Background analysis' })).toHaveAttribute('aria-valuenow', '0');
    expect(within(accuracy).getByText(/0 of 3 stored games/)).toBeInTheDocument();
    const mistakes = screen.getByRole('region', { name: 'Mistakes' });
    expect(within(mistakes).getByRole('progressbar', { name: 'Background analysis' })).toBeInTheDocument();
    expect(within(mistakes).queryByText('See example')).not.toBeInTheDocument();
  });

  test("a failed read shows an error with Retry, not the 'no games' state", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(listGames).mockRejectedValueOnce(new Error('idb broke'));
    setUsernames({ lichess: ['alice'] });
    renderPage();
    expect(await screen.findByText(/Couldn't read your games/)).toBeInTheDocument();
    expect(screen.queryByText('No games imported')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('region', { name: 'Results' })).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't read your games/)).not.toBeInTheDocument();
  });

  test('no usernames: an empty state linking to Settings', async () => {
    const navigate = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Open Settings' }));
    expect(navigate).toHaveBeenCalledWith({ name: 'settings' });
    expect(screen.queryByRole('region', { name: 'Results' })).not.toBeInTheDocument();
  });

  test('no games: an empty state leading to Import', async () => {
    await clear(store);
    setUsernames({ lichess: ['alice'] });
    const navigate = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Import games' }));
    expect(navigate).toHaveBeenCalledWith({ name: 'library' });
  });
});
