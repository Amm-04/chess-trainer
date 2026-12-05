// Builds src/openings/openings.json from the CC0 lichess-org/chess-openings TSVs.
// Output: { [epd]: [eco, name] }. EPD is computed from the `pgn` column, so it works
// whether or not the TSVs carry epd/uci columns. Run: node scripts/build-openings.mjs
import { writeFile, mkdir } from 'node:fs/promises';
import { Chess } from 'chess.js';

const BASE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';
const index = {};
for (const letter of ['a', 'b', 'c', 'd', 'e']) {
  const res = await fetch(`${BASE}${letter}.tsv`);
  if (!res.ok) throw new Error(`${letter}.tsv: HTTP ${res.status}`);
  const [header, ...rows] = (await res.text()).split(/\r?\n/).filter(Boolean);
  const cols = header.split('\t');
  const [iEco, iName, iPgn] = ['eco', 'name', 'pgn'].map(c => cols.indexOf(c));
  if ([iEco, iName, iPgn].includes(-1)) throw new Error(`${letter}.tsv: unexpected columns ${cols}`);
  for (const row of rows) {
    const f = row.split('\t');
    const chess = new Chess();
    chess.loadPgn(f[iPgn]);
    const epd = chess.fen().split(' ').slice(0, 4).join(' ');
    index[epd] = [f[iEco], f[iName]];
  }
}
await mkdir('src/openings', { recursive: true });
await writeFile('src/openings/openings.json', JSON.stringify(index));
console.log(`Wrote ${Object.keys(index).length} openings`);
