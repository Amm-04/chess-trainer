import { beforeEach, describe, expect, it } from 'vitest';
import { defaultSettings, loadSettings, primaryName, saveSettings } from '../../src/storage/settings';

const KEY = 'chess-trainer:settings';
beforeEach(() => localStorage.clear());

describe('settings', () => {
  it('returns defaults when nothing is stored', () => {
    expect(loadSettings()).toEqual(defaultSettings());
    expect(defaultSettings()).toMatchObject({
      usernames: { chesscom: [], lichess: [] }, depth: 16, showBothSides: false, boardTheme: 'green',
      pieceSet: 'cburnett', showLegalMoves: true, volume: 0.7, muted: false, soundSet: 'wood',
      chesscomFetch: { months: 3, maxGames: 200 }, backgroundAnalysis: true, onboarded: false,
    });
  });
  it('round-trips', () => {
    const s = { ...defaultSettings(), usernames: { chesscom: ['x', 'x2'], lichess: ['y'] }, depth: 20 as const, muted: true };
    saveSettings(s);
    expect(loadSettings()).toEqual(s);
  });
  it('tolerates corrupt JSON', () => {
    localStorage.setItem(KEY, '{nope');
    expect(loadSettings()).toEqual(defaultSettings());
  });
  it('fills missing fields and rejects invalid depth', () => {
    localStorage.setItem(KEY, JSON.stringify({ depth: 99, usernames: { lichess: ['y'] } }));
    expect(loadSettings()).toEqual({ ...defaultSettings(), usernames: { chesscom: [], lichess: ['y'] }, onboarded: true });
  });
  it('migrates v1 settings', () => {
    localStorage.setItem(KEY, JSON.stringify({ usernames: { chesscom: 'alice', lichess: ' bob ' }, depth: 20, showBothSides: true }));
    expect(loadSettings()).toEqual({
      ...defaultSettings(), usernames: { chesscom: ['alice'], lichess: ['bob'] }, depth: 20, showBothSides: true,
      onboarded: true, // existing users skip the welcome
    });
  });
  it('counts stored settings as onboarded only with a username, unless onboarded is stored', () => {
    localStorage.setItem(KEY, JSON.stringify({ usernames: { chesscom: [], lichess: [] }, depth: 16 }));
    expect(loadSettings().onboarded).toBe(false);
    localStorage.setItem(KEY, JSON.stringify({ usernames: { lichess: ['alice'] }, onboarded: false }));
    expect(loadSettings().onboarded).toBe(false);
  });
  it('drops invalid new fields', () => {
    localStorage.setItem(KEY, JSON.stringify({ boardTheme: 'neon', volume: 7, soundSet: 'gong', chesscomFetch: { months: 0 } }));
    const s = loadSettings();
    expect(s.boardTheme).toBe('green');
    expect(s.soundSet).toBe('wood');
    expect(s.volume).toBe(0.7);
    expect(s.chesscomFetch).toEqual({ months: 3, maxGames: 200 });
  });
  it('trims, drops empties and dedupes names case-insensitively', () => {
    localStorage.setItem(KEY, JSON.stringify({ usernames: { chesscom: [' Alice ', '', 'alice', 'Bob', 7], lichess: [] } }));
    const s = loadSettings();
    expect(s.usernames.chesscom).toEqual(['Alice', 'Bob']);
    expect(primaryName(s, 'chesscom')).toBe('Alice');
    expect(primaryName(s, 'lichess')).toBeUndefined();
  });
});
