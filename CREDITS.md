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
