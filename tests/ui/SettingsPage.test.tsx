import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { loadSettings } from '../../src/storage/settings';
import SettingsPage from '../../src/ui/pages/SettingsPage';

afterEach(cleanup);
beforeEach(() => localStorage.clear());

describe('SettingsPage', () => {
  test('controls are reachable by label and save immediately, trimming usernames', () => {
    render(<SettingsPage />);
    fireEvent.change(screen.getByLabelText('Lichess username'), { target: { value: '  name_test  ' } });
    expect(loadSettings().usernames.lichess).toEqual(['name_test']);

    fireEvent.change(screen.getByLabelText('Chess.com username'), { target: { value: 'other_test ' } });
    expect(loadSettings().usernames.chesscom).toEqual(['other_test']);

    fireEvent.click(screen.getByLabelText('Deep (20)'));
    expect(loadSettings().depth).toBe(20);
    expect(screen.getByLabelText('Fast (12)')).not.toBeChecked();
    expect(screen.getByLabelText('Normal (16)')).not.toBeChecked();

    fireEvent.click(screen.getByLabelText('Show both sides'));
    expect(loadSettings().showBothSides).toBe(true);
  });

  test('primary and aliases persist as one list, deduped case-insensitively', () => {
    render(<SettingsPage />);
    fireEvent.change(screen.getByLabelText('Chess.com username'), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText('Chess.com also played as'), { target: { value: 'old_alice, alice2' } });
    expect(loadSettings().usernames.chesscom).toEqual(['alice', 'old_alice', 'alice2']);

    fireEvent.change(screen.getByLabelText('Chess.com also played as'), { target: { value: 'ALICE, old_alice, Old_Alice ,' } });
    expect(loadSettings().usernames.chesscom).toEqual(['alice', 'old_alice']);
  });

  test('the primary can be emptied while aliases exist', () => {
    render(<SettingsPage />);
    fireEvent.change(screen.getByLabelText('Lichess username'), { target: { value: 'main' } });
    fireEvent.change(screen.getByLabelText('Lichess also played as'), { target: { value: 'alt' } });
    fireEvent.change(screen.getByLabelText('Lichess username'), { target: { value: '' } });
    expect(screen.getByLabelText('Lichess username')).toHaveValue('');
    expect(screen.getByLabelText('Lichess also played as')).toHaveValue('alt');
    expect(loadSettings().usernames.lichess).toEqual(['alt']);
  });

  test('selecting a board theme and legal-move hints persists', () => {
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole('radio', { name: 'Classic brown' }));
    expect(loadSettings().boardTheme).toBe('brown');
    fireEvent.click(screen.getByRole('radio', { name: 'Merida' }));
    expect(loadSettings().pieceSet).toBe('merida');
    fireEvent.click(screen.getByLabelText('Show legal moves'));
    expect(loadSettings().showLegalMoves).toBe(false);
  });
});
