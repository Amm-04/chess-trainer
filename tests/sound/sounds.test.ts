import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureSound, playSound, soundForMove, soundForSan } from '../../src/sound/sounds';

describe('soundForMove', () => {
  it.each([
    [{ san: 'Qxf7#', flags: 'c' }, 'checkmate'],
    [{ san: 'Bb5+', flags: 'n' }, 'check'],
    [{ san: 'e8=Q', flags: 'np' }, 'promote'],
    [{ san: 'O-O', flags: 'k' }, 'castle'],
    [{ san: 'O-O-O', flags: 'q' }, 'castle'],
    [{ san: 'exd5', flags: 'c' }, 'capture'],
    [{ san: 'exd6', flags: 'e' }, 'capture'],
    [{ san: 'Nf3', flags: 'n' }, 'move'],
  ] as const)('%j -> %s', (m, name) => {
    expect(soundForMove(m)).toBe(name);
  });

  it('prefers check over capture and promote over capture', () => {
    expect(soundForMove({ san: 'Qxf7+', flags: 'c' })).toBe('check');
    expect(soundForMove({ san: 'exd8=Q', flags: 'cp' })).toBe('promote');
  });
});

describe('soundForSan', () => {
  it('derives the cue from SAN alone', () => {
    expect(soundForSan('Qxf7#')).toBe('checkmate');
    expect(soundForSan('Bb5+')).toBe('check');
    expect(soundForSan('e8=Q')).toBe('promote');
    expect(soundForSan('O-O-O')).toBe('castle');
    expect(soundForSan('exd5')).toBe('capture');
    expect(soundForSan('Nf3')).toBe('move');
  });
});

describe('playSound', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    configureSound({ volume: 1, muted: false });
  });

  it('does not play when muted', () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    configureSound({ volume: 1, muted: true });
    playSound('move');
    expect(play).not.toHaveBeenCalled();
  });

  it('does not play at volume 0', () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    configureSound({ volume: 0, muted: false });
    playSound('move');
    expect(play).not.toHaveBeenCalled();
  });

  it('plays when enabled and swallows a rejected play()', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('NotAllowedError'));
    configureSound({ volume: 0.5, muted: false });
    expect(() => playSound('capture')).not.toThrow();
    await Promise.resolve();
    expect(play).toHaveBeenCalledTimes(1);
  });
});
