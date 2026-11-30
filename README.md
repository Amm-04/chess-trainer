# Chess Trainer

A browser chess trainer that runs entirely on your device.

**Live site:** https://ammar32614.github.io/chess-trainer/

## Features

- **Play Stockfish** at 10 difficulty levels.
- **Import games** by pasting PGN, uploading a file, or fetching by username (Chess.com / Lichess).
- **Move-by-move review** with a rating for each move (Best, Good, Inaccuracy, Mistake, Blunder), the best move, and plain-English explanations of what went wrong.
- **Analysis board** for exploring any position with the engine.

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

Released under the GPL-3.0 license. Built with:

- [Stockfish](https://stockfishchess.org/) (GPL-3.0), the chess engine
- [chess.js](https://github.com/jhlywa/chess.js) for rules and move generation
- [react-chessboard](https://github.com/Clariity/react-chessboard) for the board UI
