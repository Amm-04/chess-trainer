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

All sound effects are from [Freesound](https://freesound.org) and are dedicated to the public domain under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/); attribution is not required but given here.
Files are Freesound's HQ mp3 previews, used unmodified, except checkmate, which is truncated (cut at a frame boundary) to its first ~2 seconds.

| Cue | Title | Author | Licence | Source |
| --- | --- | --- | --- | --- |
| move | Piece Placement | el_boss | CC0 | https://freesound.org/people/el_boss/sounds/546119/ |
| capture | impact.mp3 | WilsonGamer123 | CC0 | https://freesound.org/s/593886/ |
| castle | Wooden Thud (Mono) | Breviceps | CC0 | https://freesound.org/people/Breviceps/sounds/449955/ |
| check | Chime Notification | Jofae | CC0 | https://freesound.org/people/Jofae/sounds/380482/ |
| promote | Coin Collect | Qvantor | CC0 | https://freesound.org/people/Qvantor/sounds/878612/ |
| start | Shop Door Chime | Qvantor | CC0 | https://freesound.org/people/Qvantor/sounds/879804/ |
| end | Celesta Chime Descending | Qvantor | CC0 | https://freesound.org/people/Qvantor/sounds/879801/ |
| checkmate | Gong (gong_hit_ff_hard.wav), first ~2 s of the preview | sgossner (VSCO 2 Community Edition) | CC0 | https://freesound.org/people/sgossner/sounds/375531/ |
| illegal | Minimalist Sci-Fi UI Error | plasterbrain | CC0 | https://freesound.org/people/plasterbrain/sounds/423166/ |
| lowtime | Metronome click | Sadiquecat | CC0 | https://freesound.org/people/Sadiquecat/sounds/793346/ |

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
| react-chessboard | MIT | https://github.com/Clariity/react-chessboard |
| Radix UI | MIT | https://github.com/radix-ui/primitives |
| Sonner | MIT | https://github.com/emilkowalski/sonner |
| idb-keyval | Apache-2.0 | https://github.com/jakearchibald/idb-keyval |
| Tailwind CSS | MIT | https://github.com/tailwindlabs/tailwindcss |
| tailwind-merge | MIT | https://github.com/dcastil/tailwind-merge |
| clsx | MIT | https://github.com/lukeed/clsx |

## Icons and favicon

The favicon, the app mark and the interface icons are drawn for this project and are covered by its
GPL-3.0-or-later licence.
