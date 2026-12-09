# Chess Trainer

A browser chess trainer that runs entirely on your device.

**Live site:** https://amm-04.github.io/chess-trainer/

## Features

- **Play Stockfish** at 10 difficulty levels, untimed or on a clock: bullet, blitz, rapid and classical presets
  (1+0 up to 30+0) or a custom time control, with a low-time warning.
- **Train with a coach**: play the AI at any level while a coach rates each of your moves, explains mistakes
  with arrows on the board (your move, the better move, the opponent's punishing reply), lets you retry or
  replay the punishing line, warns you of threats and critical moments, and gives hints in three steps.
  Choose Guide, Coach or Quiet. Training games get an end-of-game report and stay out of your Account stats.
- **Import games** by fetching your recent games by username (Chess.com / Lichess), pasting PGN, or uploading PGN files.
- **Library** of your games with search and filters (site, result, time class), each with its opening, result and accuracy.
- **Move-by-move review** with a rating for each move (Best, Good, Inaccuracy, Mistake, Blunder), the best move,
  plain-English explanations of what went wrong, and an analysis board for trying other moves.
- **Background analysis**: imported games are analysed one at a time while the app is open, and it pauses
  whenever Play or Review needs the engine.
- **Account analytics**: your Lichess and Chess.com ratings over time, results by colour, time class and
  opponent rating, accuracy over time, your openings, and the mistakes you make most often. Every figure says
  how many games it is based on.
- **Make it yours**: five board themes, four piece sets (cburnett, merida, chessnut, spatial), move sounds with
  volume and mute, and an option to hide legal-move hints.
- **First-run welcome** that can import your recent games straight away; press **?** anywhere for the keyboard
  shortcuts (← / → through moves, F to flip the board).

## Run locally

```sh
npm install      # also copies Stockfish into public/stockfish
npm run dev      # start the dev server
npm test         # run the test suite
npm run build    # production build into dist/
```

## Getting your games

- **Chess.com:** open your Archive, then download the games as PGN.
- **Lichess:** go to your profile and choose Export games.
- Or skip the export and use the username fetch in the app.

Then paste the PGN or load the file in the import screen.

## Privacy

Everything runs in your browser. The engine is a WebAssembly build of Stockfish running in a Web Worker, and imported games and analysis are stored locally in IndexedDB. Nothing is sent to a server of ours (there isn't one). Fetching by username only contacts the Chess.com or Lichess public API.

## License and credits

Released under the GPL-3.0-or-later license. Built with:

- [Stockfish](https://stockfishchess.org/) (GPL-3.0), the chess engine
- [chess.js](https://github.com/jhlywa/chess.js) for rules and move generation
- [react-chessboard](https://github.com/Clariity/react-chessboard) for the board UI

Piece sets, sounds, opening names and libraries are credited, with their licences, in [CREDITS.md](CREDITS.md).
