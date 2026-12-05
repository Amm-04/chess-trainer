# Credits

## Piece sets

Piece images are taken from the [lichess](https://github.com/lichess-org/lila) repository
(`public/piece/`); licences per lila's [COPYING.md](https://github.com/lichess-org/lila/blob/master/COPYING.md).

| Set | Author | Licence | Source |
| --- | --- | --- | --- |
| cburnett | Colin M.L. Burnett | GPLv2+ | https://github.com/lichess-org/lila/tree/master/public/piece/cburnett |
| merida | Armando Hernandez Marroquin | GPLv2+ | https://github.com/lichess-org/lila/tree/master/public/piece/merida |
| chessnut | Alexis Luengas | Apache 2.0 | https://github.com/lichess-org/lila/tree/master/public/piece/chessnut |
| spatial | Maurizio Monge | MIT | https://github.com/lichess-org/lila/tree/master/public/piece/spatial |

Re-fetch with `node scripts/fetch-pieces.mjs`.

## Sounds

Three sound sets, chosen in Settings.

**Wood** (default) and **Click** are synthesised for this project by `scripts/generate-sounds.mjs` (a filtered
noise transient plus damped wooden "modes" for piece sounds, soft mallet tones for notifications) and are covered
by its GPL-3.0-or-later licence. Regenerate with `node scripts/generate-sounds.mjs`.

**Lichess SFX** is lichess's "sfx" set by Enigmahack, from the [lila](https://github.com/lichess-org/lila)
repository (`public/sound/sfx/`), licensed AGPLv3 or later per lila's
[COPYING.md](https://github.com/lichess-org/lila/blob/master/COPYING.md). Files are used unmodified; several cues
share one file, as they do on lichess.

| Cue | lila file |
| --- | --- |
| move, castle, promote | Move.mp3 |
| capture | Capture.mp3 |
| check, checkmate | Check.mp3 |
| start, end | GenericNotify.mp3 |
| lowtime | LowTime.mp3 |

Re-fetch with `node scripts/fetch-sounds.mjs`. Lichess's default "standard" set and chess.com's sounds are not
freely licensed, so they are not used.

## Opening names

Opening names and ECO codes come from the [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)
dataset, dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
Source: https://github.com/lichess-org/chess-openings (`a.tsv` to `e.tsv`).
Rebuild `src/openings/openings.json` with `node scripts/build-openings.mjs`.

## Chess engine

[Stockfish](https://stockfishchess.org/) 19 (lite, single-threaded WebAssembly build) by the Stockfish developers,
GPL-3.0, from the [`stockfish`](https://github.com/nmrugg/stockfish.js) npm package (stockfish.js by Nathan Rugg).
It is not committed: `npm install` copies it into `public/stockfish/` (`scripts/copy-stockfish.mjs`) and the
build ships it with the site.

## Libraries

Bundled into the site's JavaScript; each under its own licence.

| Library | Licence | Source |
| --- | --- | --- |
| React, React DOM | MIT | https://github.com/facebook/react |
| chess.js | BSD-2-Clause | https://github.com/jhlywa/chess.js |
| chessground (lichess's board) | GPL-3.0-or-later | https://github.com/lichess-org/chessground |
| Radix UI | MIT | https://github.com/radix-ui/primitives |
| Sonner | MIT | https://github.com/emilkowalski/sonner |
| idb-keyval | Apache-2.0 | https://github.com/jakearchibald/idb-keyval |
| Tailwind CSS | MIT | https://github.com/tailwindlabs/tailwindcss |
| tailwind-merge | MIT | https://github.com/dcastil/tailwind-merge |
| clsx | MIT | https://github.com/lukeed/clsx |

## Icons and favicon

The favicon, the app mark and the interface icons are drawn for this project and are covered by its
GPL-3.0-or-later licence.
