// Synthesises the "wood" and "click" sound sets into public/sounds/{set}/{cue}.wav.
// Deterministic (seeded noise), so re-running gives identical files. Outputs are committed.
//
// A piece landing on a board is modelled as a short filtered noise transient (the contact)
// plus a few exponentially damped sine "modes" (the wood ringing). Notifications are soft
// marimba-like tones: a sine with quickly decaying upper partials.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const RATE = 44100

let seed = 12345
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1

const buffer = ms => new Float32Array(Math.ceil((ms / 1000) * RATE))

/** Adds one knock at `at` ms. modes: [freqHz, amp, decayMs]; noise: { amp, decayMs, lp } */
function knock(buf, at, { modes, noise, gain = 1 }) {
  const start = Math.round((at / 1000) * RATE)
  let lp = 0
  for (let i = 0; start + i < buf.length; i++) {
    const t = i / RATE
    const attack = Math.min(1, i / (0.0006 * RATE)) // 0.6 ms ramp: no digital click
    let v = 0
    for (const [f, a, d] of modes) v += a * Math.exp(-t / (d / 1000)) * Math.sin(2 * Math.PI * f * t)
    if (noise) {
      lp += noise.lp * (rand() - lp) // one-pole low-pass on white noise
      v += noise.amp * Math.exp(-t / (noise.decayMs / 1000)) * lp
    }
    buf[start + i] += gain * attack * v
  }
}

/** Adds a soft mallet tone at `at` ms. */
function tone(buf, at, f, { gain = 1, decayMs = 260 } = {}) {
  knock(buf, at, {
    gain,
    modes: [
      [f, 1, decayMs],
      [f * 3.99, 0.22, decayMs / 6],
      [f * 9.9, 0.06, decayMs / 18],
    ],
  })
}

function normalise(buf, peak) {
  let max = 0
  for (const v of buf) max = Math.max(max, Math.abs(v))
  for (let i = 0; i < buf.length; i++) buf[i] = (buf[i] / max) * peak
  // 3 ms fade at the end so a clip never stops on a non-zero sample
  const n = Math.round(0.003 * RATE)
  for (let i = 0; i < n; i++) buf[buf.length - 1 - i] *= i / n
  return buf
}

function wav(buf) {
  const out = Buffer.alloc(44 + buf.length * 2)
  out.write('RIFF', 0); out.writeUInt32LE(36 + buf.length * 2, 4); out.write('WAVE', 8)
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22)
  out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34)
  out.write('data', 36); out.writeUInt32LE(buf.length * 2, 40)
  buf.forEach((v, i) => out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2))
  return out
}

// Deeper, rounder "thock": a weighted wooden piece on a wooden board.
const WOOD_MOVE = {
  modes: [[180, 0.35, 30], [470, 1, 22], [1040, 0.55, 11], [2150, 0.25, 6], [3700, 0.12, 3]],
  noise: { amp: 0.55, decayMs: 2.5, lp: 0.35 },
}
const WOOD_CAPTURE = {
  modes: [[230, 0.35, 26], [610, 1, 18], [1380, 0.7, 9], [2900, 0.35, 5], [5000, 0.12, 2.5]],
  noise: { amp: 0.75, decayMs: 2.5, lp: 0.38 },
}
// Shorter, brighter click.
const CLICK_MOVE = {
  modes: [[620, 0.5, 9], [1350, 1, 7], [2600, 0.6, 4.5], [4400, 0.3, 2.5]],
  noise: { amp: 0.6, decayMs: 1.6, lp: 0.55 },
}
const CLICK_CAPTURE = {
  modes: [[780, 0.55, 8], [1700, 1, 6], [3300, 0.6, 4], [5600, 0.25, 2]],
  noise: { amp: 0.8, decayMs: 1.8, lp: 0.5 },
}

function set({ move, capture, peak }) {
  const clip = (ms, draw, p = peak) => { const b = buffer(ms); draw(b); return normalise(b, p) }
  return {
    move: clip(160, b => knock(b, 0, move)),
    // the captured piece is knocked first, then the capturing piece lands
    capture: clip(180, b => { knock(b, 0, { ...capture, gain: 0.45 }); knock(b, 16, capture) }),
    castle: clip(260, b => { knock(b, 0, move); knock(b, 95, { ...move, gain: 0.85 }) }),
    check: clip(700, b => { knock(b, 0, capture); tone(b, 20, 1318.5, { gain: 0.16, decayMs: 160 }) }),
    promote: clip(700, b => { knock(b, 0, move); tone(b, 40, 784, { gain: 0.14, decayMs: 120 }); tone(b, 120, 1175, { gain: 0.14, decayMs: 160 }) }),
    start: clip(1200, b => { tone(b, 0, 523.25); tone(b, 130, 783.99) }, peak * 0.75),
    end: clip(1400, b => { tone(b, 0, 783.99); tone(b, 150, 523.25, { decayMs: 360 }) }, peak * 0.75),
    checkmate: clip(1600, b => { knock(b, 0, capture); tone(b, 60, 659.25, { gain: 0.5 }); tone(b, 220, 440, { gain: 0.5, decayMs: 420 }) }),
    lowtime: clip(300, b => { tone(b, 0, 1046.5, { decayMs: 50 }); tone(b, 110, 1046.5, { decayMs: 50 }) }, peak * 0.6),
  }
}

const SETS = {
  wood: set({ move: WOOD_MOVE, capture: WOOD_CAPTURE, peak: 0.9 }),
  click: set({ move: CLICK_MOVE, capture: CLICK_CAPTURE, peak: 0.8 }),
}

for (const [name, cues] of Object.entries(SETS)) {
  const dir = join(root, 'public', 'sounds', name)
  mkdirSync(dir, { recursive: true })
  for (const [cue, buf] of Object.entries(cues)) writeFileSync(join(dir, `${cue}.wav`), wav(buf))
  console.log(`generated ${name}`)
}
