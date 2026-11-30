import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FetchError, fetchLichessPgn } from '../../src/import/fetchers';
import { listGames, store } from '../../src/storage/db';
import LibraryPage from '../../src/ui/pages/LibraryPage';

vi.mock('../../src/storage/db', async orig => {
  const actual = await orig<typeof import('../../src/storage/db')>();
  return { ...actual, listGames: vi.fn(actual.listGames) };
});

vi.mock('../../src/import/fetchers', async orig => {
  const actual = await orig<typeof import('../../src/import/fetchers')>();
  return { ...actual, fetchLichessPgn: vi.fn(), fetchChessComPgn: vi.fn() };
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
});

async function pasteAndImport(text: string) {
  fireEvent.change(screen.getByLabelText('PGN text'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Import' }));
}

describe('LibraryPage', () => {
  test('pasting two games imports them and lists two rows', async () => {
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(PGN);
    expect(await screen.findByText('Imported 2 games (0 duplicates skipped)')).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Games' })).getAllByRole('listitem')).toHaveLength(2));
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
    localStorage.setItem('chess-trainer:settings', JSON.stringify({ usernames: { lichess: 'Alice_Test' }, depth: 16, showBothSides: false }));
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(PGN);
    const rows = await waitFor(() => {
      const r = screen.getAllByRole('listitem');
      expect(r).toHaveLength(2);
      return r;
    });
    expect(screen.queryByText('Set your usernames')).not.toBeInTheDocument();
    // Newest first: the 9-char id has the later date (alice as Black, won), then alice as White (won).
    expect(rows[0]).toHaveTextContent('carol_testBlackW');
    expect(rows[1]).toHaveTextContent('bob_testWhiteW');
  });

  test('displays a fetch error message', async () => {
    vi.mocked(fetchLichessPgn).mockRejectedValue(new FetchError('not-found', 'No Lichess user named "nobody_test".'));
    render(<LibraryPage navigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Username' }));
    fireEvent.change(screen.getByLabelText('Site'), { target: { value: 'lichess' } });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'nobody_test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No Lichess user named "nobody_test".');
  });

  test('delete removes a row after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(PGN);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    fireEvent.click(screen.getAllByRole('button', { name: /^Delete game/ })[0]);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    expect(window.confirm).toHaveBeenCalledWith('Delete this game?');
  });

  test('banner navigates to settings and row navigates to review', async () => {
    const navigate = vi.fn();
    render(<LibraryPage navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Set your usernames' }));
    expect(navigate).toHaveBeenCalledWith({ name: 'settings' });
    await pasteAndImport(PGN);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    fireEvent.click(within(screen.getAllByRole('listitem')[0]).getAllByRole('button')[0]);
    expect(navigate).toHaveBeenLastCalledWith({ name: 'review', gameId: expect.stringMatching(/^lichess:/) });
  });

  test('a stale refresh resolving late does not overwrite newer results', async () => {
    render(<LibraryPage navigate={vi.fn()} />);
    await pasteAndImport(PGN);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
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

    newer.resolve([first]);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    older.resolve([first, second]);
    await new Promise(r => setTimeout(r, 20));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });
});
