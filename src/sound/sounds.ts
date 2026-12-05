import { useEffect } from 'react';
import { useSettings } from '../storage/SettingsContext';

export type SoundName =
  | 'move' | 'capture' | 'castle' | 'check' | 'promote'
  | 'start' | 'end' | 'checkmate' | 'lowtime';

const NAMES: SoundName[] = ['move', 'capture', 'castle', 'check', 'promote', 'start', 'end', 'checkmate', 'lowtime'];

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

export function configureSound(o: { volume: number; muted: boolean }): void {
  volume = Math.min(1, Math.max(0, o.volume));
  muted = o.muted;
  if (!muted && volume > 0) load(); // preload so the first cue isn't late or dropped
}

/*
 * Web Audio when available: decoded buffers start within a frame, which is what makes a
 * move sound land with the piece. HTMLAudio (slower to start) is the fallback.
 */
let ctx: AudioContext | null = null;
let buffers: Partial<Record<SoundName, AudioBuffer>> = {};
let elements: Partial<Record<SoundName, HTMLAudioElement>> | null = null;
let loaded = false;

function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined'
    ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
    : undefined;
  if (!AC) return null;
  try { ctx = new AC(); } catch { ctx = null; }
  return ctx;
}

function load(): void {
  if (loaded) return;
  loaded = true;
  const base = `${import.meta.env.BASE_URL}sounds/`;
  const ac = audioContext();
  if (ac && typeof fetch === 'function') {
    for (const n of NAMES) {
      void fetch(`${base}${n}.mp3`)
        .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then(b => ac.decodeAudioData(b))
        .then(buf => { buffers[n] = buf; })
        .catch(() => {});
    }
  }
  if (typeof Audio !== 'undefined') {
    elements = {};
    for (const n of NAMES) {
      const a = new Audio(`${base}${n}.mp3`);
      a.preload = 'auto';
      elements[n] = a;
    }
  }
}

/** Plays a cue; no-op when muted, silent, or audio is unavailable. Overlapping calls overlap. */
export function playSound(name: SoundName): void {
  if (muted || volume <= 0) return;
  try {
    load();
    const buf = buffers[name];
    if (ctx && buf) {
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = volume;
      src.connect(gain).connect(ctx.destination);
      src.start();
      return;
    }
    const el = elements?.[name];
    if (!el) return;
    const a = el.cloneNode() as HTMLAudioElement;
    a.volume = volume;
    void Promise.resolve(a.play()).catch(() => {}); // autoplay policy / unsupported media
  } catch {
    // audio unavailable
  }
}

/** Test hook: forget loaded audio so a test starts clean. */
export function resetSoundForTests(): void {
  ctx = null; buffers = {}; elements = null; loaded = false;
}

/** Keeps the sound module in step with the saved settings. Mount once, in App. */
export function useSoundSettings(): void {
  const [settings] = useSettings();
  useEffect(() => {
    configureSound({ volume: settings.volume, muted: settings.muted });
  }, [settings.volume, settings.muted]);
}
