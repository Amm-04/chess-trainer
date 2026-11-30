import { beforeEach, describe, expect, it } from 'vitest';
import { loadSettings, saveSettings } from '../../src/storage/settings';

const KEY = 'chess-trainer:settings';
beforeEach(() => localStorage.clear());

describe('settings', () => {
  it('returns defaults when nothing is stored', () => {
    expect(loadSettings()).toEqual({ usernames: {}, depth: 16, showBothSides: false });
  });
  it('round-trips', () => {
    const s = { usernames: { chesscom: 'x', lichess: 'y' }, depth: 20 as const, showBothSides: true };
    saveSettings(s);
    expect(loadSettings()).toEqual(s);
  });
  it('tolerates corrupt JSON', () => {
    localStorage.setItem(KEY, '{nope');
    expect(loadSettings()).toEqual({ usernames: {}, depth: 16, showBothSides: false });
  });
  it('fills missing fields and rejects invalid depth', () => {
    localStorage.setItem(KEY, JSON.stringify({ depth: 99, usernames: { lichess: 'y' } }));
    expect(loadSettings()).toEqual({ usernames: { lichess: 'y' }, depth: 16, showBothSides: false });
  });
});
