import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FetchError, fetchChessComGames, fetchLichessPgn } from '../../src/import/fetchers';
import { listGames, saveAnalysis, saveGames, store } from '../../src/storage/db';
import LibraryPage from '../../src/ui/pages/LibraryPage';
import { importPgnText } from '../../src/import/pgn';
import { openingFor } from '../../src/openings/lookup';

vi.mock('../../src/storage/db', async orig => {
  const actual = await orig<typeof import('../../src/storage/db')>();
  return { ...actual, listGames: vi.fn(actual.listGames) };
});

vi.mock('../../src/openings/lookup', async orig => {
  const actual = await orig<typeof import('../../src/openings/lookup')>();
  return { ...actual, openingFor: vi.fn(actual.openingFor) };
});

vi.mock('../../src/import/fetchers', async orig => {
  const actual = await orig<typeof import('../../src/import/fetchers')>();
  return { ...actual, fetchLichessPgn: vi.fn(), fetchChessComGames: vi.fn() };
});

const game = (id: string, w: string, b: string, result: string, moves: string) =>
  `[Event "Test"]\n[Site "https://lichess.org/${id}"]\n[Date "2024.01.0${id.length}"]\n` +
  `[White "${w}"]\n[Black "${b}"]\n[Result "${result}"]\n\n${moves} ${result}`;

const PGN = [
  game('aaaaaaaa', 'alice_test', 'bob_test', '1-0', '1. e4 e5 2. Nf3'),
  game('bbbbbbbbb', 'carol_test', 'alice_test', '0-1', '1. d4 d5 2. c4'),
].join('\n\n');

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
beforeEach(async () => {
  await clear(store);
  localStorage.clear();
  vi.mocked(fetchLichessPgn).mockReset();
  vi.mocked(fetchChessComGames).mockReset();
});

// jsdom lacks the pointer/scroll APIs Radix Select calls when it opens.
Object.assign(Element.prototype, {
  hasPointerCapture: () => false,
  setPointerCapture: () => {},
  releasePointerCapture: () => {},
  scrollIntoView: () => {},
});

const setUsernames = (u: object) =>
  localStorage.setItem('chess-trainer:settings', JSON.stringify({ usernames: u, depth: 16, showBothSides: false }));

async function openImport() {
  fireEvent.click(await screen.findByRole('button', { name: 'Import games' }));
  await screen.findByRole('dialog');
}
// Radix tabs activate on mousedown, not click.
const pickTab = (name: string) => fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 });
async function closeImport() {
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}
async function pasteAndImport(text: string) {
  if (!screen.queryByRole('dialog')) await openImport();
  pickTab('Paste');
  fireEvent.change(screen.getByLabelText('PGN text'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Import' }));
}
/** Open a kit Select by its label and choose an option. */
async function choose(label: string, option: string) {
  fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('option', { name: option }));
}
const rowsNow = () => within(screen.getByRole('list', { name: 'Games' })).getAllByRole('listitem');

describe('LibraryPage', () => {
  test('pasting two games imports them and lists two rows', async () => {
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(PGN);
    expect(await screen.findByText('Imported 2 games (0 duplicates skipped)')).toBeInTheDocument();
    await closeImport();
    await waitFor(() => expect(rowsNow()).toHaveLength(2));
  });

  test('empty (aborted) games are reported as skipped, not as errors', async () => {
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(game('aaaaaaaa', 'alice_test', 'bob_test', '1-0', '1. e4 e5 2. Nf3') + '\n\n'
      + game('bbbbbbbb', 'alice_test', 'bob_test', '*', ''));
    expect(await screen.findByText('Imported 1 game (0 duplicates skipped). 1 empty game skipped.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Import errors' })).not.toBeInTheDocument();
  });

  test('re-importing reports singular duplicates', async () => {
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(game('aaaaaaaa', 'alice_test', 'bob_test', '1-0', '1. e4 e5 2. Nf3'));
    await screen.findByText('Imported 1 game (0 duplicates skipped)');
    await pasteAndImport(game('aaaaaaaa', 'alice_test', 'bob_test', '1-0', '1. e4 e5 2. Nf3'));
    expect(await screen.findByText('Imported 0 games (1 duplicate skipped)')).toBeInTheDocument();
  });

  test('shows result from the user side once usernames are set', async () => {
    setUsernames({ lichess: 'Alice_Test' });
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(PGN);
    await screen.findByText(/^Imported 2 games/);
    await closeImport();
    const rows = await waitFor(() => {
      const r = rowsNow();
      expect(r).toHaveLength(2);
      return r;
    });
    expect(screen.queryByText('Set your usernames')).not.toBeInTheDocument();
    // Newest first: the 9-char id has the later date (alice as Black, won), then alice as White (won).
    expect(rows[0]).toHaveTextContent('carol_test');
    expect(within(rows[0]).getByText('W')).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent('bob_test');
    expect(within(rows[1]).getByText('W')).toBeInTheDocument();
  });

  test('displays a fetch error message', async () => {
    vi.mocked(fetchLichessPgn).mockRejectedValue(new FetchError('not-found', 'No Lichess user named "nobody_test".'));
    render(<LibraryPage navigate={vi.fn()} />);
    await openImport();
    pickTab('Username');
    await choose('Site', 'Lichess');
    fireEvent.change(screen.getByRole('textbox', { name: 'Username' }), { target: { value: 'nobody_test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No Lichess user named "nobody_test".');
  });

  test('delete removes a row after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(PGN);
    await screen.findByText(/^Imported 2 games/);
    await closeImport();
    await waitFor(() => expect(rowsNow()).toHaveLength(2));
    fireEvent.click(screen.getAllByRole('button', { name: /^Delete game/ })[0]);
    await waitFor(() => expect(rowsNow()).toHaveLength(1));
    expect(window.confirm).toHaveBeenCalledWith('Delete this game?');
  });

  test('banner navigates to settings and row navigates to review', async () => {
    const navigate = vi.fn();
    render(<LibraryPage navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set your usernames' }));
    expect(navigate).toHaveBeenCalledWith({ name: 'settings' });
    await pasteAndImport(PGN);
    await screen.findByText(/^Imported 2 games/);
    await closeImport();
    await waitFor(() => expect(rowsNow()).toHaveLength(2));
    fireEvent.click(within(rowsNow()[0]).getAllByRole('button')[0]);
    expect(navigate).toHaveBeenLastCalledWith({ name: 'review', gameId: expect.stringMatching(/^lichess:/) });
  });

  test('a stale refresh resolving late does not overwrite newer results', async () => {
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(PGN);
    await screen.findByText(/^Imported 2 games/);
    await closeImport();
    await waitFor(() => expect(rowsNow()).toHaveLength(2));
    const [first, second] = await listGames();

    const defer = () => {
      let resolve!: (v: Awaited<ReturnType<typeof listGames>>) => void;
      const p = new Promise<Awaited<ReturnType<typeof listGames>>>(r => { resolve = r; });
      return { p, resolve };
    };
    const older = defer();
    const newer = defer();
    vi.mocked(listGames).mockImplementationOnce(() => older.p).mockImplementationOnce(() => newer.p);

    await pasteAndImport(PGN); // triggers the older refresh
    await screen.findByText(/Imported 0 games/);
    await pasteAndImport(PGN); // triggers the newer refresh
    await waitFor(() => expect(vi.mocked(listGames)).toHaveBeenCalledTimes(4));
    await closeImport();

    newer.resolve([first]);
    await waitFor(() => expect(rowsNow()).toHaveLength(1));
    older.resolve([first, second]);
    await new Promise(r => setTimeout(r, 20));
    expect(rowsNow()).toHaveLength(1);
  });

  test('an empty library shows the empty state with an Import games action', async () => {
    render(<LibraryPage navigate={vi.fn()} />);
    expect(await screen.findByText('No games yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Import games' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  test('the Wins filter hides losses, and search narrows by opponent', async () => {
    setUsernames({ lichess: ['Alice_Test'] });
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport([
      game('aaaaaaaa', 'alice_test', 'bob_test', '1-0', '1. e4 e5 2. Nf3'),
      game('ccccccc', 'alice_test', 'dave_test', '0-1', '1. d4 d5 2. c4'),
    ].join('\n\n'));
    await screen.findByText(/^Imported 2 games/);
    await closeImport();
    await waitFor(() => expect(rowsNow()).toHaveLength(2));

    await choose('Result', 'Wins');
    await waitFor(() => expect(rowsNow()).toHaveLength(1));
    expect(rowsNow()[0]).toHaveTextContent('bob_test');

    await choose('Result', 'All results');
    await waitFor(() => expect(rowsNow()).toHaveLength(2));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search games' }), { target: { value: 'DAVE' } });
    await waitFor(() => expect(rowsNow()).toHaveLength(1));
    expect(rowsNow()[0]).toHaveTextContent('dave_test');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search games' }), { target: { value: 'zzz' } });
    expect(await screen.findByText('No games match these filters')).toBeInTheDocument();
  });

  test('a Chess.com fetch stores the site accuracy from the archive', async () => {
    const pgn = '[Event "Live Chess"]\n[Site "Chess.com"]\n[Link "https://www.chess.com/game/live/777"]\n'
      + '[Date "2024.02.02"]\n[White "alice_test"]\n[Black "bob_test"]\n[Result "1-0"]\n'
      + '[Termination "alice_test won by resignation"]\n\n1. e4 e5 1-0';
    vi.mocked(fetchChessComGames).mockResolvedValue([{ pgn, siteAccuracy: { white: 93.1, black: 71.4 } }]);
    render(<LibraryPage navigate={vi.fn()} />);
    await openImport();
    fireEvent.change(screen.getByRole('textbox', { name: 'Username' }), { target: { value: 'alice_test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }));
    await screen.findByText('Imported 1 game (0 duplicates skipped)');
    const [saved] = await listGames();
    expect(saved.siteAccuracy).toEqual({ white: 93.1, black: 71.4 });
    expect(saved.termination).toBe('alice_test won by resignation');
    expect(fetchChessComGames).toHaveBeenCalledWith('alice_test', { months: 3, maxGames: 200 });
  });

  test('site accuracy is labelled Chess.com; the app analysis keeps the plain label', async () => {
    setUsernames({ chesscom: ['alice_test'] });
    const base = { site: 'chess.com' as const, white: 'alice_test', result: '1-0', date: '2024.01.01',
      sanMoves: ['e4'], pgn: '', importedAt: 1, source: 'fetch' as const };
    await saveGames([
      { ...base, id: 'chesscom:1', black: 'site_opp', siteAccuracy: { white: 93.4, black: 70 } },
      { ...base, id: 'chesscom:2', black: 'own_opp' },
    ]);
    await saveAnalysis({ gameId: 'chesscom:2', depth: 16, version: 3, complete: true, moves: [],
      accuracy: { w: 88, b: 60 }, counts: {} } as unknown as Parameters<typeof saveAnalysis>[0]);
    render(<LibraryPage navigate={vi.fn()} />);
    await waitFor(() => expect(rowsNow()).toHaveLength(2));
    const site = rowsNow().find(r => r.textContent?.includes('site_opp'))!;
    const own = rowsNow().find(r => r.textContent?.includes('own_opp'))!;
    expect(site).toHaveTextContent('Chess.com accuracy 93%');
    expect(own).toHaveTextContent('Accuracy 88%');
    expect(own).not.toHaveTextContent('Chess.com accuracy');
  });

  test('shows our accuracy from a background (depth-12) analysis while Settings is at depth 16', async () => {
    setUsernames({ lichess: ['alice_test'] });
    await saveGames(importPgnText(PGN, 'paste').games);
    await saveAnalysis({ gameId: 'lichess:aaaaaaaa', depth: 12, version: 3, complete: true, moves: [],
      accuracy: { w: 77.4, b: 50 }, counts: {} } as unknown as Parameters<typeof saveAnalysis>[0]);
    await saveAnalysis({ gameId: 'lichess:bbbbbbbbb', depth: 12, version: 3, complete: false, moves: [],
      accuracy: { w: 10, b: 66 }, counts: {} } as unknown as Parameters<typeof saveAnalysis>[0]);
    render(<LibraryPage navigate={vi.fn()} />);
    await waitFor(() => expect(rowsNow()).toHaveLength(2));
    const won = rowsNow().find(r => r.textContent?.includes('bob_test'))!;
    const partial = rowsNow().find(r => r.textContent?.includes('carol_test'))!;
    await waitFor(() => expect(won).toHaveTextContent('Accuracy 77%'));
    expect(partial).not.toHaveTextContent('Accuracy'); // partial analyses don't count
  });

  test('reloads when the analyzer finishes more games, at most once per throttle interval', async () => {
    setUsernames({ lichess: ['alice_test'] });
    await saveGames(importPgnText(PGN, 'paste').games);
    const { rerender } = render(<LibraryPage navigate={vi.fn()} analysisDone={0} reloadThrottleMs={300} />);
    await waitFor(() => expect(rowsNow()).toHaveLength(2));
    const loads = vi.mocked(listGames).mock.calls.length;
    await saveAnalysis({ gameId: 'lichess:aaaaaaaa', depth: 12, version: 3, complete: true, moves: [],
      accuracy: { w: 81, b: 50 }, counts: {} } as unknown as Parameters<typeof saveAnalysis>[0]);
    rerender(<LibraryPage navigate={vi.fn()} analysisDone={1} reloadThrottleMs={300} />);
    rerender(<LibraryPage navigate={vi.fn()} analysisDone={2} reloadThrottleMs={300} />);
    await waitFor(() => expect(screen.getAllByText('Accuracy 81%').length).toBeGreaterThan(0));
    await new Promise(r => setTimeout(r, 400));
    expect(vi.mocked(listGames).mock.calls.length).toBe(loads + 1);
  });

  test('an opening filter from Account shows that family on that side, with a chip that clears it', async () => {
    setUsernames({ lichess: ['alice_test'] });
    const asWhite = game('cccccccccc', 'alice_test', 'dan_test', '1-0', '1. d4 d5 2. c4');
    await saveGames(importPgnText(`${PGN}\n\n${asWhite}`, 'paste').games);
    render(<LibraryPage navigate={vi.fn()} opening="Queen's Gambit" openingSide="b" />);
    const chip = await screen.findByRole('button', { name: "Clear opening filter Queen's Gambit · as Black" });
    expect(chip).toHaveTextContent("Queen's Gambit · as Black");
    await waitFor(() => expect(rowsNow()).toHaveLength(1));
    expect(rowsNow()[0]).toHaveTextContent('carol_test');
    fireEvent.click(chip);
    await waitFor(() => expect(rowsNow()).toHaveLength(3));
    expect(screen.queryByRole('button', { name: /Clear opening filter/ })).not.toBeInTheDocument();
  });

  test('from Account, an opening filter leaves out games vs the computer unless Account included them', async () => {
    setUsernames({ lichess: ['alice_test'] });
    const vsBot = game('dddddddddddd', 'stockfish_bot', 'alice_test', '0-1', '1. d4 d5 2. c4');
    await saveGames(importPgnText(`${PGN}

${vsBot}`, 'paste').games);
    const { unmount } = render(<LibraryPage navigate={vi.fn()} opening="Queen's Gambit" openingSide="b" includeComputer={false} />);
    const chip = await screen.findByRole('button', { name: /Clear opening filter Queen's Gambit · as Black/ });
    expect(chip).toHaveTextContent('games vs the computer left out');
    await waitFor(() => expect(rowsNow()).toHaveLength(1));
    expect(rowsNow()[0]).toHaveTextContent('carol_test');
    unmount();

    render(<LibraryPage navigate={vi.fn()} opening="Queen's Gambit" openingSide="b" includeComputer />);
    await screen.findByRole('button', { name: /Clear opening filter/ });
    await waitFor(() => expect(rowsNow()).toHaveLength(2));
  });

  test('opening names are looked up once per game, not again when the list reloads', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await saveGames(importPgnText(PGN, 'paste').games);
    render(<LibraryPage navigate={vi.fn()} />);
    await waitFor(() => expect(document.querySelectorAll('[data-slot="opening"]')).toHaveLength(2));
    vi.mocked(openingFor).mockClear();
    fireEvent.click(screen.getAllByRole('button', { name: /^Delete game/ })[0]);
    await waitFor(() => expect(rowsNow()).toHaveLength(1));
    expect(openingFor).not.toHaveBeenCalled();
  });
});
