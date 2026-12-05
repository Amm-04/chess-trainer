// Downloads the lichess piece sets (SVG) into public/pieces/{set}/. Run once; outputs are committed.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = 'https://raw.githubusercontent.com/lichess-org/lila/master/public/piece'
const SETS = ['cburnett', 'merida', 'chessnut', 'spatial']
const CODES = ['w', 'b'].flatMap(c => ['P', 'N', 'B', 'R', 'Q', 'K'].map(p => c + p))

for (const set of SETS) {
  const dir = join(root, 'public', 'pieces', set)
  mkdirSync(dir, { recursive: true })
  for (const code of CODES) {
    const url = `${BASE}/${set}/${code}.svg`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
    writeFileSync(join(dir, `${code}.svg`), await res.text())
  }
  console.log(`fetched ${set}`)
}
