// Copies the lite, single-threaded Stockfish WASM build from node_modules
// into public/stockfish/ as stockfish.js + stockfish.wasm.
//
// No patching of the JS is needed: in a worker, stockfish-*.js derives its wasm
// URL from its own location (".js" -> ".wasm"), so the renamed pair resolves.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'node_modules', 'stockfish', 'bin')
const outDir = join(root, 'public', 'stockfish')

function fail(msg) {
  console.error(`copy-stockfish: ${msg}`)
  process.exit(1)
}

if (!existsSync(srcDir)) fail(`${srcDir} not found. Is the "stockfish" package installed?`)

const files = readdirSync(srcDir)
const js = files.find((f) => /lite-single.*\.js$/.test(f))
const wasm = files.find((f) => /lite-single.*\.wasm$/.test(f))
if (!js || !wasm) {
  fail(`could not find lite single-threaded build (*lite-single*.js/.wasm) in ${srcDir}. Found: ${files.join(', ')}`)
}

mkdirSync(outDir, { recursive: true })
copyFileSync(join(srcDir, js), join(outDir, 'stockfish.js'))
copyFileSync(join(srcDir, wasm), join(outDir, 'stockfish.wasm'))
console.log(`copy-stockfish: ${js} -> public/stockfish/stockfish.js, ${wasm} -> public/stockfish/stockfish.wasm`)
