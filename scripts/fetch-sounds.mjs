// Downloads the lichess "sfx" sound set (Enigmahack, AGPLv3+) into public/sounds/lichess/{cue}.mp3.
// Run once; outputs are committed. Several cues share one lichess file, as on lichess.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = 'https://raw.githubusercontent.com/lichess-org/lila/master/public/sound/sfx'
const CUES = {
  move: 'Move',
  capture: 'Capture',
  castle: 'Move',
  promote: 'Move',
  check: 'Check',
  checkmate: 'Check',
  start: 'GenericNotify',
  end: 'GenericNotify',
  lowtime: 'LowTime',
}

mkdirSync(join(root, 'public', 'sounds', 'lichess'), { recursive: true })
for (const [cue, file] of Object.entries(CUES)) {
  const url = `${BASE}/${file}.mp3`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length < 1000) throw new Error(`${url}: looks like a symlink, not audio`)
  writeFileSync(join(root, 'public', 'sounds', 'lichess', `${cue}.mp3`), bytes)
  console.log(`${cue} <- ${file}.mp3 (${bytes.length} bytes)`)
}
