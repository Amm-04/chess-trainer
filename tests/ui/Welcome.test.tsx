import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fetchChessComGames, fetchLichessPgn, FetchError } from '../../src/import/fetchers';
import { listGames, store } from '../../src/storage/db';
import { loadSettings } from '../../src/storage/settings';
import Welcome from '../../src/ui/shell/Welcome';

vi.mock('../../src/import/fetchers', async orig => {
  const actual = await orig<typeof import('../../src/import/fetchers')>();
  return { ...actual, fetchLichessPgn: vi.fn(), fetchChessComGames: vi.fn() };
});

const PGN = '[Event "Test"]\n[Site "https://lichess.org/abcdefgh"]\n[Date "2024.01.01"]\n'
  + '[White "alice"]\n[Black "bob"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 1-0';

afterEach(cleanup);
beforeEach(async () => {
  await clear(store);
  localStorage.clear();
  vi.mocked(fetchLichessPgn).mockReset();
  vi.mocked(fetchChessComGames).mockReset();
});

describe('Welcome', () => {
  test('shows on fresh settings', () => {
    render(<Welcome refresh={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: /welcome/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import my recent games' })).toBeDisabled();
  });

  test('does not show once onboarded', () => {
    localStorage.setItem('chess-trainer:settings', JSON.stringify({ onboarded: true }));
    render(<Welcome refresh={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('does not show for an existing (v1) user who already has a username', () => {
    localStorage.setItem('chess-trainer:settings', JSON.stringify({ usernames: { lichess: 'alice' }, depth: 16 }));
    render(<Welcome refresh={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('Skip hides it and persists onboarded', async () => {
    render(<Welcome refresh={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(loadSettings().onboarded).toBe(true);
    expect(loadSettings().usernames).toEqual({ chesscom: [], lichess: [] });
  });

  test('Import fetches with the entered Lichess name, saves the games and the name, then refreshes the analyzer', async () => {
    vi.mocked(fetchLichessPgn).mockResolvedValue(PGN);
    const refresh = vi.fn();
    const navigate = vi.fn();
    render(<Welcome refresh={refresh} navigate={navigate} />);
    fireEvent.change(screen.getByLabelText('Lichess username'), { target: { value: ' alice ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Import my recent games' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(fetchLichessPgn).toHaveBeenCalledWith('alice');
    expect(fetchChessComGames).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith({ name: 'library' });
    expect(await listGames()).toHaveLength(1);
    const s = loadSettings();
    expect(s.onboarded).toBe(true);
    expect(s.usernames.lichess).toEqual(['alice']);
  });

  test('a failed fetch keeps the dialog open with the error; the name is still saved', async () => {
    vi.mocked(fetchChessComGames).mockRejectedValue(new FetchError('not-found', 'Chess.com user "bob" not found.'));
    const refresh = vi.fn();
    render(<Welcome refresh={refresh} />);
    fireEvent.change(screen.getByLabelText('Chess.com username'), { target: { value: 'bob' } });
    fireEvent.click(screen.getByRole('button', { name: 'Import my recent games' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('not found');
    expect(fetchChessComGames).toHaveBeenCalledWith('bob', { months: 3, maxGames: 200 });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
    expect(loadSettings().onboarded).toBe(false);
    expect(loadSettings().usernames.chesscom).toEqual(['bob']);
  });
});
