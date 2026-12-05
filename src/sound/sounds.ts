import { useEffect } from 'react';
import { useSettings } from '../storage/SettingsContext';

export type SoundName =
  | 'move' | 'capture' | 'castle' | 'check' | 'promote'
  | 'start' | 'end' | 'checkmate' | 'illegal' | 'lowtime';

const NAMES: SoundName[] = ['move', 'capture', 'castle', 'check', 'promote', 'start', 'end', 'checkmate', 'illegal', 'lowtime'];

/** Cue for a chess.js verbose move: mate > check > promotion > castling > capture > plain move. */
export function soundForMove(m: { san: string; flags: string }): SoundName {
  if (m.san.includes('#')) return 'checkmate';
  if (m.san.includes('+')) return 'check';
  if (m.flags.includes('p')) return 'promote';
  if (m.flags.includes('k') || m.flags.includes('q')) return 'castle';
  if (m.flags.includes('c') || m.flags.includes('e')) return 'capture';
  return 'move';
}

/** Same as soundForMove, for callers that only have the SAN (e.g. stepping through a saved game). */
export function soundForSan(san: string): SoundName {
  const flags = san.startsWith('O-O-O') ? 'q' : san.startsWith('O-O') ? 'k'
    : (san.includes('=') ? 'p' : '') + (san.includes('x') ? 'c' : '');
  return soundForMove({ san, flags });
}

let volume = 1;
let muted = false;
let cache: Partial<Record<SoundName, HTMLAudioElement>> | null = null;

export function configureSound(o: { volume: number; muted: boolean }): void {
  volume = Math.min(1, Math.max(0, o.volume));
  muted = o.muted;
  if (!muted && volume > 0) load(); // preload so the first cue isn't late or dropped
}

function load(): Partial<Record<SoundName, HTMLAudioElement>> {
  if (cache) return cache;
  cache = {};
  if (typeof Audio === 'undefined') return cache;
  const base = `${import.meta.env.BASE_URL}sounds/`;
  for (const n of NAMES) {
    const a = new Audio(`${base}${n}.mp3`);
    a.preload = 'auto';
    cache[n] = a;
  }
  return cache;
}

const FADE_SECONDS = 0.5;
const FADE_TICK_MS = 40;

/** Volume with a linear fade-out over the last FADE_SECONDS of a clip. */
export function fadedVolume(volume: number, currentTime: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return volume;
  const left = Math.max(0, duration - currentTime);
  return volume * Math.min(1, left / FADE_SECONDS);
}

/** Hides the abrupt end of a truncated clip by ramping the element's volume down. */
function fadeOut(a: HTMLAudioElement, volume: number): void {
  const id = setInterval(() => {
    a.volume = Math.min(volume, Math.max(0, fadedVolume(volume, a.currentTime, a.duration)));
    if (a.ended || a.paused) clearInterval(id);
  }, FADE_TICK_MS);
  a.addEventListener('ended', () => clearInterval(id), { once: true });
}

/** Plays a cue; no-op when muted, silent, or audio is unavailable. Overlapping calls overlap. */
export function playSound(name: SoundName): void {
  if (muted || volume <= 0) return;
  try {
    const src = load()[name];
    if (!src) return;
    const a = src.cloneNode() as HTMLAudioElement;
    a.volume = volume;
    if (name === 'checkmate') fadeOut(a, volume); // the clip is truncated, so fade its tail
    void Promise.resolve(a.play()).catch(() => {}); // autoplay policy / unsupported media
  } catch {
    // audio unavailable
  }
}

/** Keeps the sound module in step with the saved settings. Mount once, in App. */
export function useSoundSettings(): void {
  const [settings] = useSettings();
  useEffect(() => {
    configureSound({ volume: settings.volume, muted: settings.muted });
  }, [settings.volume, settings.muted]);
}
