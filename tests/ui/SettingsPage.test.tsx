import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { loadSettings } from '../../src/storage/settings';
import SettingsPage from '../../src/ui/pages/SettingsPage';

afterEach(cleanup);
beforeEach(() => localStorage.clear());

describe('SettingsPage', () => {
  test('controls are reachable by label and save immediately, trimming usernames', () => {
    render(<SettingsPage />);
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lichess username'), { target: { value: '  name_test  ' } });
    expect(screen.getByText('Saved')).toBeInTheDocument();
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
});
