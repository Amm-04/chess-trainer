import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureSound, fadedVolume, playSound, soundForMove, soundForSan } from '../../src/sound/sounds';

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

describe('checkmate fade-out', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    configureSound({ volume: 1, muted: false });
  });

  it('fadedVolume ramps linearly over the last half second and never exceeds the volume', () => {
    expect(fadedVolume(0.8, 0, 2)).toBe(0.8);
    expect(fadedVolume(0.8, 1.5, 2)).toBeCloseTo(0.8);
    expect(fadedVolume(0.8, 1.75, 2)).toBeCloseTo(0.4);
    expect(fadedVolume(0.8, 2, 2)).toBe(0);
    expect(fadedVolume(0.8, 3, 2)).toBe(0);
    expect(fadedVolume(0.8, 1, NaN)).toBe(0.8);
  });

  it('ramps the playing element down to 0 near its end', () => {
    vi.useFakeTimers();
    let t = 0;
    vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(2);
    vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'get').mockImplementation(() => t);
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);
    let el: HTMLMediaElement | undefined;
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      el = this;
      return Promise.resolve();
    });
    configureSound({ volume: 0.6, muted: false });
    playSound('checkmate');
    vi.advanceTimersByTime(80);
    expect(el?.volume).toBeCloseTo(0.6);
    t = 1.75;
    vi.advanceTimersByTime(40);
    expect(el?.volume).toBeCloseTo(0.3);
    t = 2;
    vi.advanceTimersByTime(40);
    expect(el?.volume).toBe(0);
  });

  it('does not fade other cues', () => {
    vi.useFakeTimers();
    configureSound({ volume: 0.6, muted: false });
    const spy = vi.spyOn(globalThis, 'setInterval');
    playSound('move');
    expect(spy).not.toHaveBeenCalled();
  });
});
