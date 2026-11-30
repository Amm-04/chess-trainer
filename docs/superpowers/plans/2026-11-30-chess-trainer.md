# Chess Trainer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser chess app to play Stockfish at 10 levels and to review imported games move by move with ratings, best moves and rule-based plain-English explanations.

**Architecture:** A Vite + React + TypeScript single-page app. All chess logic lives in pure, unit-tested modules (`src/chess`, `src/analysis`, `src/explain`, `src/import`). The single-threaded Stockfish WASM engine runs in a Web Worker behind an `Engine` interface, so analysis and explanation code is tested against a fake engine. The UI is a thin layer of pages over those modules. Data goes in IndexedDB, and the app deploys to GitHub Pages.

**Tech Stack:** Node.js LTS, Vite, React 18, TypeScript (strict), Vitest + @testing-library/react + jsdom, chess.js, react-chessboard, stockfish (npm, lite single-threaded build), idb-keyval.

**Spec:** `docs/superpowers/specs/2026-11-30-chess-app-design.md`

## Global Constraints

- Everything runs client-side: no backend, accounts or API keys in v1.
- The engine always runs in a Web Worker and the UI never blocks. Analysis streams its progress and can be cancelled.
- Every explanation claim must come from engine output or a `chess.js` board calculation. When unsure, use the always-true fallback.
- Material values are P1 N3 B3 R5 Q9.
- Win% = `50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`. A mate counts as ±100.
- Labels by win% loss: Best (engine's top move), Good < 5, Inaccuracy 5–<10, Mistake 10–<20, Blunder ≥ 20.
- Default analysis depth is 16. The presets are Fast 12, Normal 16 and Deep 20.
- Text is written from the user's perspective: "you", "your knight on f6", "your opponent".
- The user's `.pgn` files are never committed (`/*.pgn` is in `.gitignore`), and usernames are never hard-coded.
- The license is GPL-3.0, because Stockfish is GPL-3.0.
- The Vite `base` is `./`, so the build works under a GitHub Pages sub-path.

## Review Focus

1. **Terminal positions.** In a game that ends in checkmate or stalemate, the engine must not be asked to search a position with no legal moves. Analysis should finish and record mate/draw evals → test in Task 5.
2. **Special moves in engine lines.** Promotions (`e7e8q`), castling (`e1g1`) and en passant in PV lines must convert to correct SAN, and arrows must be correct → test in Task 2.
3. **Messy PGN input.** Clock comments `{[%clk 0:04:59]}`, NAGs, variations, blank lines, a garbage paste, or an illegal move partway through. Each game should import or fail with a message, and one bad game shouldn't block the others → test in Task 8.
4. **Username fetch failures.** Unknown user (404), zero games, rate limit (429), or a network error. Each should show a clear message without crashing → test in Task 9.
5. **Switching games or leaving Review mid-analysis.** The engine must stop, and stale results must not show up in the next game → test in Task 4 (abort) and Task 5 (signal).

---

## File Structure

```
package.json, vite.config.ts, tsconfig.json, index.html, LICENSE, README.md
scripts/copy-stockfish.mjs          copy engine js+wasm into public/stockfish/
.github/workflows/deploy.yml        build + deploy to Pages
src/
  main.tsx, App.tsx, styles.css     shell, nav between pages (state-based, no router lib)
  chess/material.ts                 material balance, piece values, piece names
  chess/notation.ts                 uciToSan, lineToSan, uciToSquares
  analysis/types.ts                 Eval, EngineLine, AnalyzedMove, GameAnalysis
  analysis/winprob.ts               winPercent, moveAccuracy, gameAccuracy, classify
  analysis/analyzeGame.ts           drives Engine over a game
  engine/uci.ts                     parse UCI info/bestmove lines (pure)
  engine/engine.ts                  Engine interface + StockfishEngine (Worker)
  engine/levels.ts                  level → settings, pickEngineMove
  explain/types.ts                  Explanation, Motif, Arrow
  explain/detectors.ts              mate, materialSwing, findFork, findPin
  explain/ruleExplainer.ts          explain(context) → Explanation
  import/pgn.ts                     splitPgn, parseGame, userColor
  import/fetchers.ts                fetchLichessPgn, fetchChessComPgn
  storage/db.ts                     games + analysis in IndexedDB
  storage/settings.ts               usernames, depth in localStorage
  play/usePlayGame.ts               play-vs-computer state hook
  ui/pages/PlayPage.tsx, LibraryPage.tsx, ReviewPage.tsx, SettingsPage.tsx
  ui/components/Board.tsx, MoveList.tsx, EvalGraph.tsx, ExplanationPanel.tsx,
                AnalysisBoard.tsx, ImportPanel.tsx
tests/                              mirrors src/ (*.test.ts[x]), fixtures/
```

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `scripts/copy-stockfish.mjs`, `LICENSE` (GPL-3.0 text), `tests/smoke.test.ts`
- Modify: `.gitignore` (add `public/stockfish/`)

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `preview`, `test` (`vitest run`), `postinstall` (runs `copy-stockfish.mjs`). Engine files are served at `./stockfish/stockfish.js` and `./stockfish/stockfish.wasm`.

- [ ] **Step 1:** Scaffold with `npm create vite@latest . -- --template react-ts` (keep the existing `docs/` and `.gitignore`), then `npm i chess.js react-chessboard stockfish idb-keyval` and `npm i -D vitest jsdom @testing-library/react @testing-library/jest-dom`. Set `base: './'` and Vitest `environment: 'jsdom'` in `vite.config.ts`.
- [ ] **Step 2:** Write `scripts/copy-stockfish.mjs`. It finds the **lite single-threaded** build in `node_modules/stockfish/` (filename pattern `*lite-single*.js` plus its `.wasm`), copies both to `public/stockfish/` as `stockfish.js` and `stockfish.wasm`, and patches the wasm filename reference inside the JS if the package hard-codes it. It should exit non-zero with a clear message if the files can't be found.
- [ ] **Step 3:** Write `tests/smoke.test.ts` asserting `new Chess().moves().length === 20` (chess.js import works).
- [ ] **Step 4:** Run `npm test` (expect 1 passing) and `npm run build` (expect `dist/` with `dist/stockfish/stockfish.wasm`).
- [ ] **Step 5:** Commit: `chore: scaffold Vite React TS app with Stockfish assets`.

---

### Task 2: Chess utilities (material, notation)

**Files:**
- Create: `src/chess/material.ts`, `src/chess/notation.ts`
- Test: `tests/chess/material.test.ts`, `tests/chess/notation.test.ts`

**Interfaces:**
- Produces:
  - `PIECE_VALUE: Record<'p'|'n'|'b'|'r'|'q'|'k', number>` with k = 0
  - `materialBalance(fen: string): number`, White minus Black
  - `pieceName(type: PieceSymbol): string` returns "pawn", "knight", "bishop", "rook", "queen" or "king"
  - `uciToSan(fen: string, uci: string): string`, which throws on an illegal move
  - `lineToSan(fen: string, uciMoves: string[]): string[]`, which stops at the first illegal move
  - `uciToSquares(uci: string): { from: Square; to: Square; promotion?: PieceSymbol }`
  - `playLine(fen: string, uciMoves: string[]): string[]`, which returns the FEN after each ply

- [ ] **Step 1: Write the failing tests**

```ts
test('start position balance is 0', () => expect(materialBalance(START)).toBe(0));
test('white up a queen', () => expect(materialBalance('4k3/8/8/8/8/8/8/3QK3 w - - 0 1')).toBe(9));
test('promotion to SAN', () => expect(uciToSan('8/4P3/8/8/8/8/8/k6K w - - 0 1', 'e7e8q')).toBe('e8=Q+'));
test('castling to SAN', () => expect(uciToSan('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')).toBe('O-O'));
test('en passant to SAN', () => expect(uciToSan('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6')).toBe('exd6'));
test('lineToSan stops at illegal', () => expect(lineToSan(START, ['e2e4', 'e2e4'])).toEqual(['e4']));
test('uciToSquares with promotion', () =>
  expect(uciToSquares('a7a8n')).toEqual({ from: 'a7', to: 'a8', promotion: 'n' }));
```

- [ ] **Step 2:** Run `npx vitest run tests/chess`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement on top of chess.js (`new Chess(fen).move({from,to,promotion})`).
- [ ] **Step 4:** Run `npx vitest run tests/chess`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: material and notation helpers`.

---

### Task 3: Win probability, classification, accuracy

**Files:**
- Create: `src/analysis/types.ts`, `src/analysis/winprob.ts`
- Test: `tests/analysis/winprob.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  type Color = 'w' | 'b';
  interface Eval { cp?: number; mate?: number; matedSide?: Color } // White's POV; matedSide only on a checkmated position
  interface EngineLine { multipv: number; depth: number; eval: Eval; pv: string[] } // pv in UCI; eval White POV
  type MoveLabel = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
  interface AnalyzedMove {
    ply: number; color: Color; san: string; uci: string;
    fenBefore: string; fenAfter: string;
    evalBefore: Eval; evalAfter: Eval;
    bestLines: EngineLine[];   // from fenBefore, MultiPV order
    replyLine?: EngineLine;    // best line from fenAfter (absent if game over)
    label: MoveLabel; winLoss: number; missedWin: boolean;
    explanation?: import('../explain/types').Explanation;
  }
  interface GameAnalysis {
    gameId: string; depth: number; version: number; complete: boolean;
    moves: AnalyzedMove[];
    accuracy: Record<Color, number>;
    counts: Record<Color, Record<MoveLabel, number>>;
  }
  const ANALYSIS_VERSION = 1;
  ```
- Produces (`winprob.ts`):
  - `winPercent(e: Eval, pov: Color): number`. A mate in your favour is 100, a mate against you is 0, and `mate: 0` means the side to move has been mated.
  - `moveAccuracy(winBefore: number, winAfter: number): number`, using `103.1668 * exp(-0.04354 * (winBefore - winAfter)) - 3.1669` clamped to [0, 100].
  - `gameAccuracy(perMove: number[]): number`, the mean of the arithmetic mean and the harmonic mean (harmonic terms floored at 1). Returns 100 for an empty list.
  - `classify(input: { playedUci: string; bestUci: string; winLoss: number }): MoveLabel`
  - `isMissedWin(bestLine: EngineLine, played: { evalAfter: Eval }, mover: Color, materialGainOfBest: number): boolean`. True when the best move gave mate for the mover, or its line won ≥ 3 pawns, and the played move doesn't keep a mate or a decisive eval (win% after ≥ 90).
  - `THRESHOLDS = { good: 5, inaccuracy: 10, mistake: 20 }`, the upper bounds.

- [ ] **Step 1: Write the failing tests**

```ts
test('equal is 50', () => expect(winPercent({ cp: 0 }, 'w')).toBe(50));
test('+100cp for white ≈ 59.1', () => expect(winPercent({ cp: 100 }, 'w')).toBeCloseTo(59.1, 1));
test('black pov flips', () => expect(winPercent({ cp: 100 }, 'b')).toBeCloseTo(40.9, 1));
test('mate for white', () => expect(winPercent({ mate: 3 }, 'w')).toBe(100));
test('mate against black', () => expect(winPercent({ mate: 3 }, 'b')).toBe(0));
test('checkmated position', () => expect(winPercent({ mate: 0, matedSide: 'b' }, 'w')).toBe(100));
test('perfect move accuracy ≈ 100', () => expect(moveAccuracy(60, 60)).toBeCloseTo(100, 0));
test('accuracy never negative', () => expect(moveAccuracy(100, 0)).toBe(0));
test('engine move is best even with tiny loss', () =>
  expect(classify({ playedUci: 'e2e4', bestUci: 'e2e4', winLoss: 1 })).toBe('best'));
test.each([[4.9, 'good'], [5, 'inaccuracy'], [9.9, 'inaccuracy'], [10, 'mistake'], [20, 'blunder']])(
  'loss %s → %s', (loss, label) =>
    expect(classify({ playedUci: 'a2a3', bestUci: 'e2e4', winLoss: loss as number })).toBe(label));
test('gameAccuracy of [] is 100', () => expect(gameAccuracy([])).toBe(100));
```

- [ ] **Step 2:** Run `npx vitest run tests/analysis/winprob.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: win probability, move classification, accuracy`.

---

### Task 4: UCI parsing and Stockfish engine client

**Files:**
- Create: `src/engine/uci.ts`, `src/engine/engine.ts`
- Test: `tests/engine/uci.test.ts`, `tests/engine/engine.test.ts`

**Interfaces:**
- Consumes: `EngineLine`, `Eval`, `Color` (Task 3).
- Produces:
  - `parseInfo(line: string, sideToMove: Color): EngineLine | null`. It parses `depth`, `multipv` (default 1), `score cp|mate` and `pv`, converts the score to White's POV, ignores `upperbound`/`lowerbound` lines and returns null for non-`info … pv` lines.
  - `parseBestMove(line: string): string | null | undefined`. It returns the UCI move, `null` for `bestmove (none)`, and `undefined` if the line isn't a bestmove line.
  - ```ts
    interface AnalyseOptions { depth?: number; movetime?: number; multiPV?: number; infinite?: boolean }
    interface Engine {
      analyse(fen: string, opts: AnalyseOptions, onUpdate?: (lines: EngineLine[]) => void,
              signal?: AbortSignal): Promise<EngineLine[]>;   // resolves with final lines (sorted by multipv)
      setOption(name: string, value: string | number): void;
      newGame(): void;   // ucinewgame
      dispose(): void;
    }
    class StockfishEngine implements Engine { constructor(workerFactory?: () => Worker) }
    ```
  - Behaviour: jobs are serialized. A new `analyse` call waits for the previous one to finish or abort. Aborting sends `stop`, waits for `bestmove`, then rejects with `DOMException('Aborted', 'AbortError')`. The default `workerFactory` is `new Worker(import.meta.env.BASE_URL + 'stockfish/stockfish.js')`. Init sends `uci`, then waits for `uciok`, sends `isready` and waits for `readyok`.

- [ ] **Step 1: Write the failing tests**

```ts
test('parses cp for black to move into white POV', () =>
  expect(parseInfo('info depth 12 seldepth 18 multipv 2 score cp 35 nodes 1 pv e7e5 g1f3', 'b'))
    .toEqual({ depth: 12, multipv: 2, eval: { cp: -35 }, pv: ['e7e5', 'g1f3'] }));
test('parses mate', () =>
  expect(parseInfo('info depth 5 score mate -2 pv h7h8', 'w')!.eval).toEqual({ mate: -2 }));
test('ignores bound lines', () =>
  expect(parseInfo('info depth 9 score cp 10 lowerbound pv e2e4', 'w')).toBeNull());
test('bestmove none', () => expect(parseBestMove('bestmove (none)')).toBeNull());
```

`engine.test.ts` uses a `FakeWorker` (an object with `postMessage` and `onmessage`) that replies to `uci`/`isready`/`go` with scripted lines:
```ts
test('analyse resolves with final multipv lines', async () => { /* go → two info lines (multipv 1,2) + bestmove */
  expect((await engine.analyse(START, { depth: 10, multiPV: 2 })).map(l => l.multipv)).toEqual([1, 2]); });
test('abort sends stop and rejects', async () => { /* fake waits for "stop" before sending bestmove */
  await expect(p).rejects.toMatchObject({ name: 'AbortError' }); expect(sent).toContain('stop'); });
test('second analyse waits for first', async () => { /* order of "position" messages proves serialization */ });
```

- [ ] **Step 2:** Run `npx vitest run tests/engine`. Expected: FAIL.
- [ ] **Step 3:** Implement. The side to move comes from the FEN's second field. Keep the latest line per `multipv` and call `onUpdate` (throttled to ~10/s) when the depth increases.
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: UCI parser and Stockfish worker client`.

---

### Task 5: Game analysis driver

**Files:**
- Create: `src/analysis/analyzeGame.ts`
- Test: `tests/analysis/analyzeGame.test.ts`, `tests/fixtures/fakeEngine.ts`

**Interfaces:**
- Consumes: `Engine` (Task 4), `winprob` (Task 3), `uciToSan`/`playLine` (Task 2), `explain` (Task 7, injected so this task doesn't depend on it).
- Produces:
  ```ts
  interface AnalyzeInput { gameId: string; startFen?: string; sanMoves: string[]; userColor: Color | null }
  function analyzeGame(input: AnalyzeInput, engine: Engine,
    opts: { depth: number; explainer?: (m: AnalyzedMove, all: AnalyzedMove[]) => Explanation | undefined;
            onProgress?: (partial: GameAnalysis, done: number, total: number) => void; signal?: AbortSignal }
  ): Promise<GameAnalysis>
  ```
  - It analyses each of the n+1 positions once. MultiPV is 3 when the side to move is `userColor` (or when `userColor` is null) and 1 otherwise. `evalAfter`/`replyLine` of move i come from position i+1.
  - Terminal positions (checkmate or stalemate in chess.js) aren't sent to the engine. Checkmate gets the eval `{ mate: 0, matedSide: <side to move> }` (`winPercent` returns 0 for the mated side, 100 for the other). Stalemate gets `{ cp: 0 }`.
  - Explanations are added only for inaccuracy, mistake and blunder.
  - On abort it rethrows the AbortError after a final `onProgress` call with `complete: false`.
- `tests/fixtures/fakeEngine.ts` provides `FakeEngine implements Engine`, built from a `Map<fen, EngineLine[]>`. It throws on an unknown FEN.

- [ ] **Step 1: Write the failing tests**

```ts
test('scholar mate game: final mate position not sent to engine; last move best', async () => {
  // 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6?? 4.Qxf7#
  const a = await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' }, fake, { depth: 10 });
  expect(fake.calls).not.toContain(FEN_AFTER_QXF7);
  expect(a.moves[5].label).toBe('blunder');      // Nf6?? (index 5) (fixture: before cp −30, after mate +1)
  expect(a.complete).toBe(true);
});
test('multipv 3 only on user turns', ...);       // inspect fake.calls opts
test('abort mid-game yields partial progress then AbortError', ...);
test('counts and accuracy filled per color', ...);
```

- [ ] **Step 2:** Run `npx vitest run tests/analysis/analyzeGame.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. `winLoss` = `max(0, winPercent(evalBefore, mover) − winPercent(evalAfter, mover))`. `missedWin` uses `materialSwing` from Task 6 (pass in 0 until Task 6 lands, then wire it in Task 6, Step 5).
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: analyze game positions with engine`.

---

### Task 6: Tactical detectors

**Files:**
- Create: `src/explain/types.ts`, `src/explain/detectors.ts`
- Modify: `src/analysis/analyzeGame.ts` (pass `materialSwing` of the best line into `isMissedWin`)
- Test: `tests/explain/detectors.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  type Motif = 'allowed-mate' | 'missed-mate' | 'hung-piece' | 'fork' | 'pin' | 'material-loss' | 'positional';
  interface Arrow { from: Square; to: Square; kind: 'played' | 'best' | 'reply' }
  interface Explanation { motif: Motif; cost: string; why: string; better: string; arrows: Arrow[] }
  ```
- Produces (`detectors.ts`):
  - `materialSwing(fen: string, uciMoves: string[], pov: Color, maxPlies = 6): number`. It plays up to `maxPlies` plies (one more if the last ply was a capture, so a recapture counts) and returns the change in balance from `pov`'s side. It stops early at an illegal move.
  - `mateIn(e: Eval, pov: Color): number | null`, which returns a positive N if `pov` mates in N and null otherwise.
  - `capturedOnReply(fenAfter: string, replyUci: string): { piece: PieceSymbol; square: Square } | null`
  - `defenders(fen: string, square: Square, color: Color): Square[]` and `attackers(fen, square, color): Square[]`. These use `chess.attackers` if available in the installed chess.js, else a manual pseudo-legal scan.
  - `findFork(fen: string, square: Square): { attacker: PieceSymbol; targets: { piece: PieceSymbol; square: Square }[] } | null`. It reports the piece on `square` attacking ≥ 2 enemy pieces that are each the king, worth more than the attacker, or undefended.
  - `findPin(fen: string, square: Square): { pinned: { piece: PieceSymbol; square: Square }; behind: { piece: PieceSymbol; square: Square } } | null`. A slider on `square` pins an enemy piece to a more valuable piece (or the king) behind it.
  - Discovered attacks aren't detected separately. They fall through to `material-loss`, which stays true (a plan decision within the spec's "when unsure" rule).

- [ ] **Step 1: Write the failing tests**

```ts
const QH5 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3';
test('Qxe5+ Nxe5 loses 8 for white', () => expect(materialSwing(QH5, ['h5e5', 'c6e5'], 'w')).toBe(-8));
test('recapture extension', () => /* line ends on capture at ply 6 → 7th ply counted */ ...);
test('capturedOnReply finds the queen', () => {
  const after = playLine(QH5, ['h5e5'])[0];
  expect(capturedOnReply(after, 'c6e5')).toEqual({ piece: 'q', square: 'e5' });
});
test('knight fork king + rook', () =>
  expect(findFork('r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', 'c7')).toEqual({
    attacker: 'n', targets: expect.arrayContaining([{ piece: 'k', square: 'e8' }, { piece: 'r', square: 'a8' }]) }));
test('no fork when targets are defended pawns', ...);
test('bishop pins knight to king', () =>
  expect(findPin('4k3/8/2n5/8/B7/8/8/4K3 b - - 0 1', 'a4')).toMatchObject({
    pinned: { piece: 'n', square: 'c6' }, behind: { piece: 'k', square: 'e8' } }));
test('mateIn', () => { expect(mateIn({ mate: 2 }, 'w')).toBe(2); expect(mateIn({ mate: 2 }, 'b')).toBeNull(); });
```

- [ ] **Step 2:** Run `npx vitest run tests/explain/detectors.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Wire `materialSwing` into `isMissedWin` in `analyzeGame.ts`. Run `npm test` (all PASS). Commit: `feat: tactical detectors for explanations`.

---

### Task 7: Rule-based explainer

**Files:**
- Create: `src/explain/ruleExplainer.ts`
- Test: `tests/explain/ruleExplainer.test.ts`, `tests/fixtures/explainCases.ts`

**Interfaces:**
- Consumes: `AnalyzedMove` (Task 3), detectors (Task 6), `lineToSan`, `pieceName` (Task 2).
- Produces: `explain(m: AnalyzedMove, opts: { perspective: 'you' | 'opponent' }): Explanation` (the Explainer interface from the spec; `analyzeGame`'s `explainer` option wraps it).
- Priority: allowed-mate → missed-mate → hung-piece → fork → pin → material-loss → positional. The detector for `fork`/`pin` checks the square the reply's piece lands on in the position after the reply. `hung-piece` requires `capturedOnReply` and `materialSwing(fenBefore, [played, ...replyPv]) ≤ −2`.
- Copy templates (exact; `{}` filled in. With perspective 'opponent', "you/your" becomes "your opponent/their"):
  - cost: `"{evalBeforeText} → {evalAfterText}."`, where an eval is shown as `+1.2`, `−0.3` or `M3` from the mover's POV, plus a phrase picked by win% after: ≥ 60 "you're still better", 40–60 "roughly equal", < 40 "you're now worse", < 15 "you're now losing".
  - allowed-mate why: `"This allows checkmate in {n}: {replySan line}."`
  - missed-mate why: `"You had checkmate in {n}: {bestSan line}."`
  - hung-piece why: `"Your {piece} on {square} can be taken by the {attacker} on {from}" + (defenders.length === 0 ? " and nothing defends it." : ` — it's attacked ${times(a)} but defended only ${times(d)}.`)`, where `times(1) = "once"`, `times(2) = "twice"`, otherwise `"N times"`. The "attacked … defended" branch is used only when attackers > defenders; otherwise the sentence ends after "{from}."
  - fork why: `"After {replySan}, the {attacker} on {sq} attacks your {t1} and {t2} at the same time."`
  - pin why: `"After {replySan}, your {pinned} on {sq} is pinned to your {behind} and can't move safely."`
  - material-loss why: `"After {replySan line up to 6 plies}, you end up {n} point(s) of material down."`
  - positional why: `"No immediate tactic, but the engine rates this position much worse for you. Its main line is: {replySan line}."`
  - better: `"Better was {bestSan} ({evalText}). " + reason`. The reason is the first match on the best line: mates (`"It leads to checkmate in {n}."`), wins material (`"It wins {n} point(s) of material: {bestSan line}."`), forks (`"It forks your opponent's {t1} and {t2}."`), stops the threat (if the reply detector found hung-piece/fork/pin for the played move: `"It avoids that problem."`), else `"Engine line: {bestSan line}."`
  - arrows: played (`kind:'played'`), best move (`'best'`), first reply move (`'reply'`).

- [ ] **Step 1: Write the failing tests** with fixtures built from real positions plus handwritten engine lines:

```ts
test('Qxe5+?? → hung-piece naming queen and knight', () => {
  const e = explain(QXE5_CASE, { perspective: 'you' });
  expect(e.motif).toBe('hung-piece');
  expect(e.why).toBe('Your queen on e5 can be taken by the knight on c6 and nothing defends it.');
});
test('defended-but-outnumbered wording', () =>
  expect(explain(OUTNUMBERED_CASE, P).why).toMatch(/it's attacked 2 times but defended only once\.$/));
```

```ts
test('allowed mate', () => expect(explain(ALLOW_MATE_CASE, P).why).toMatch(/^This allows checkmate in 1: Qxf7#\.$/));
test('missed mate', ...);  test('fork', ...);  test('pin', ...);
test('positional fallback is used when no detector fires', ...);
test('opponent perspective rewrites pronouns', () =>
  expect(explain(QXE5_CASE, { perspective: 'opponent' }).why).toMatch(/^Their queen on e5/));
test('better clause names best move with eval', () => expect(e.better).toMatch(/^Better was Nf3 \(\+0\.\d\)\./));
```

- [ ] **Step 2:** Run `npx vitest run tests/explain/ruleExplainer.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Pluralize "point(s)" correctly, and use "time"/"times" correctly.
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: rule-based move explanations`.

---

### Task 8: PGN import

**Files:**
- Create: `src/import/pgn.ts`
- Test: `tests/import/pgn.test.ts`, `tests/fixtures/pgn/*.pgn` (synthetic games only, using made-up player names)

**Interfaces:**
- Produces:
  ```ts
  type Site = 'chess.com' | 'lichess' | 'other';
  interface ImportedGame {
    id: string; site: Site; white: string; black: string; result: string;
    date: string; timeControl?: string; whiteElo?: string; blackElo?: string;
    sanMoves: string[]; pgn: string; importedAt: number; source: 'paste' | 'file' | 'fetch' | 'play';
  }
  function splitPgn(text: string): string[]
  function parseGame(pgn: string, source: ImportedGame['source']): { game: ImportedGame } | { error: string }
  function importPgnText(text: string, source): { games: ImportedGame[]; errors: { index: number; error: string }[] }
  function userColor(g: ImportedGame, names: { chesscom?: string; lichess?: string }): Color | null  // case-insensitive
  ```
  - `id` comes from the Lichess `GameId` header, or else a lichess.org `Site` URL's last segment (`lichess:<id>`). For Chess.com it comes from the `Link` header (`chesscom:<last segment>`). Otherwise it's `hash:` plus a stable string hash of `white|black|date|sanMoves.join(' ')`.
  - Games are rejected with an error if `Variant` isn't Standard, or if a `SetUp "1"`/`FEN` header is present (`"Skipped: non-standard start position or variant"`).

- [ ] **Step 1: Write the failing tests**

```ts
test('splits two games separated by blank lines', () => expect(splitPgn(TWO_GAMES)).toHaveLength(2));
test('parses clock comments and NAGs', () =>
  expect((parseGame(WITH_CLK, 'paste') as any).game.sanMoves.slice(0, 2)).toEqual(['e4', 'e5']));
test('lichess id from GameId', () => expect((parseGame(LICHESS, 'file') as any).game.id).toBe('lichess:mWVsAAAA'));
test('illegal move gives error, others still import', () => {
  const r = importPgnText(GOOD + '\n\n' + ILLEGAL, 'paste');
  expect(r.games).toHaveLength(1); expect(r.errors[0].index).toBe(1);
});
test('garbage text → error, no throw', () => expect(importPgnText('hello', 'paste').errors).toHaveLength(1));
test('variant skipped', () => expect(parseGame(CHESS960, 'paste')).toHaveProperty('error'));
test('userColor matches case-insensitively', () => expect(userColor(g, { lichess: 'amm_test' })).toBe('b'));
test('same game imported twice has same id', ...);
```

- [ ] **Step 2:** Run `npx vitest run tests/import/pgn.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement with `chess.loadPgn`, stripping variations `( … )` before loading if chess.js chokes on them.
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: PGN import with dedupe and side detection`.

---

### Task 9: Username fetchers

**Files:**
- Create: `src/import/fetchers.ts`
- Test: `tests/import/fetchers.test.ts`

**Interfaces:**
- Produces:
  - `fetchLichessPgn(username: string, max = 30, fetchFn = fetch): Promise<string>` calls `GET https://lichess.org/api/games/user/{u}?max={max}&clocks=false&evals=false&opening=false` with `Accept: application/x-chess-pgn`.
  - `fetchChessComPgn(username: string, maxGames = 50, fetchFn = fetch): Promise<string>` calls `GET https://api.chess.com/pub/player/{lowercased u}/games/archives`, then the latest archives (newest first, at most 2 months) until `maxGames` is reached. It joins `games[].pgn` with blank lines and skips games with `rules !== 'chess'`.
  - Both throw `FetchError` with `{ kind: 'not-found' | 'rate-limited' | 'network' | 'empty', message }`, where `message` is user-facing text such as `No Lichess user named "x".`, `Lichess is rate-limiting requests — wait a minute and try again.`, `Couldn't reach Chess.com. Check your connection.`, `No games found for "x".`

- [ ] **Step 1: Write the failing tests** using a fake `fetchFn`:

```ts
test('lichess 404 → not-found', async () =>
  await expect(fetchLichessPgn('nobody', 30, fake404)).rejects.toMatchObject({ kind: 'not-found' }));
test('429 → rate-limited', ...);
test('fetch throws TypeError → network', ...);
test('chess.com walks newest archive first and caps games', async () => {
  const pgn = await fetchChessComPgn('X', 3, fakeArchives);   // 2 archives × 2 games
  expect(splitPgn(pgn)).toHaveLength(3); expect(requested[1]).toMatch(/2026\/11$/);
});
test('empty archives → empty', ...);
```

- [ ] **Step 2:** Run `npx vitest run tests/import/fetchers.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: fetch games by Lichess / Chess.com username`.

---

### Task 10: Storage and settings

**Files:**
- Create: `src/storage/db.ts`, `src/storage/settings.ts`
- Test: `tests/storage/settings.test.ts`, `tests/storage/db.test.ts` (use `fake-indexeddb`: `npm i -D fake-indexeddb`, imported via `fake-indexeddb/auto`)

**Interfaces:**
- Produces:
  - `saveGames(games: ImportedGame[]): Promise<{ added: number; duplicates: number }>`
  - `listGames(): Promise<ImportedGame[]>`, newest by `date` then `importedAt`
  - `getGame(id)`, `deleteGame(id)`, which also deletes its analyses
  - `getAnalysis(gameId: string, depth: number): Promise<GameAnalysis | undefined>`, which returns undefined if the stored `version !== ANALYSIS_VERSION`
  - `saveAnalysis(a: GameAnalysis): Promise<void>`, keyed `analysis:{gameId}:{depth}`
  - `interface Settings { usernames: { chesscom?: string; lichess?: string }; depth: 12 | 16 | 20; showBothSides: boolean }`
  - `loadSettings(): Settings` (defaults: depth 16, showBothSides false) and `saveSettings(s: Settings): void`

- [ ] **Step 1:** Write tests: duplicates counted, delete cascades to analysis, version mismatch hides old analysis, settings round-trip and defaults.
- [ ] **Step 2:** Run `npx vitest run tests/storage`. Expected: FAIL.
- [ ] **Step 3:** Implement with `idb-keyval` (`createStore('chess-trainer', 'kv')`).
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: IndexedDB game library and settings`.

---

### Task 11: Engine levels and play-vs-computer logic

**Files:**
- Create: `src/engine/levels.ts`, `src/play/usePlayGame.ts`
- Test: `tests/engine/levels.test.ts`, `tests/play/usePlayGame.test.tsx`

**Interfaces:**
- Produces:
  - `interface LevelSettings { skill: number; depth: number; multiPV: number; randomMoveChance: number }`
  - `LEVELS: Record<1|2|3|4|5|6|7|8|9|10, LevelSettings>` with these exact starting values (tune later if needed, keeping it monotonic):

    | L | skill | depth | multiPV | randomMoveChance |
    |---|---|---|---|---|
    | 1 | 0 | 1 | 5 | 0.30 |
    | 2 | 0 | 2 | 4 | 0.20 |
    | 3 | 2 | 3 | 3 | 0.10 |
    | 4 | 4 | 4 | 3 | 0.05 |
    | 5 | 6 | 5 | 2 | 0 |
    | 6 | 8 | 6 | 2 | 0 |
    | 7 | 11 | 8 | 1 | 0 |
    | 8 | 14 | 10 | 1 | 0 |
    | 9 | 17 | 13 | 1 | 0 |
    | 10 | 20 | 18 | 1 | 0 |
  - `pickEngineMove(fen: string, lines: EngineLine[], level: LevelSettings, rand = Math.random): string`. With probability `randomMoveChance` it returns a uniformly random legal move. Otherwise, when `multiPV > 1`, it picks among the lines with weights proportional to `1/(rank)`. Otherwise it returns `lines[0].pv[0]`.
  - `usePlayGame(engine: Engine)` returns `{ fen, history: string[] /*SAN*/, userColor, level, status: 'playing'|'checkmate'|'stalemate'|'draw'|'resigned', result?: string, thinking: boolean, newGame(color: Color|'random', level), userMove(from, to, promotion?): boolean, undo(), resign(), pgn(): string }`. Undo takes back the user's move and the engine's reply. The engine replies after a user move and plays first if the user is Black. When the game ends, the finished game is saved via `saveGames([...], 'play')` with headers `White/Black = "You"/"Stockfish level N"`.

- [ ] **Step 1: Write the failing tests**

```ts
test('levels are monotonic', () => { for (let l = 2; l <= 10; l++) {
  expect(LEVELS[l].skill).toBeGreaterThanOrEqual(LEVELS[l-1].skill);
  expect(LEVELS[l].depth).toBeGreaterThanOrEqual(LEVELS[l-1].depth);
  expect(LEVELS[l].randomMoveChance).toBeLessThanOrEqual(LEVELS[l-1].randomMoveChance); } });
test('random move path returns a legal move', () => expect(legal(pickEngineMove(START, lines, LEVELS[1], () => 0))).toBe(true));
test('level 10 always top line', () => expect(pickEngineMove(START, lines, LEVELS[10], () => 0.99)).toBe(lines[0].pv[0]));
test('hook: user move triggers engine reply; undo reverts both', async () => { /* renderHook + FakeEngine */ });
test('hook: checkmate detected and game saved', ...);
```

- [ ] **Step 2:** Run `npx vitest run tests/engine/levels.test.ts tests/play`. Expected: FAIL.
- [ ] **Step 3:** Implement. Before each engine move, set `setOption('Skill Level', skill)` and call `analyse(fen, { depth, multiPV })`.
- [ ] **Step 4:** Run the tests again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: difficulty levels and play-vs-computer state`.

---

### Task 12: App shell, Board component, Play page

**Files:**
- Create: `src/App.tsx` (rewrite), `src/ui/components/Board.tsx`, `src/ui/pages/PlayPage.tsx`, `src/styles.css`
- Test: `tests/ui/PlayPage.test.tsx`

**Interfaces:**
- Consumes: `usePlayGame` (Task 11), `StockfishEngine` (Task 4).
- Produces:
  - `type Page = { name: 'play' } | { name: 'library' } | { name: 'review'; gameId: string } | { name: 'settings' }`. `App` holds the page state and a single shared `StockfishEngine` (created lazily), and passes `navigate(page)` down.
  - `<Board fen orientation arrows?: Arrow[] highlights?: Record<Square,'played'|'best'|'mistake'> onMove?(from,to,promotion?) => boolean draggable />` wraps `react-chessboard`. Arrow colours: played red `#e5484d`, best green `#30a46c`, reply orange `#f76b15`. Promotion uses the library's promotion dialog.
  - The Play page has controls for colour, a level slider (1–10), New game, Undo, Flip, Resign and Copy PGN. It shows a status banner on game end with a **"Review this game"** button → `navigate({ name: 'review', gameId })`.

- [ ] **Step 1:** Write a test that renders `PlayPage` with a fake engine, clicks "New game", and asserts the board and level control are present and "Review this game" appears after a scripted checkmate.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement. The layout is a clean dark theme: top nav (Play · Library · Settings), the board on the left (max 640px, responsive) and the panel on the right, stacking under 900px.
- [ ] **Step 4:** Run `npm test` (PASS). Run `npm run dev`, open the app in the browser pane, play several moves at level 1 and level 10, and confirm the engine replies and the UI stays responsive.
- [ ] **Step 5:** Commit: `feat: app shell and play page`.

---

### Task 13: Library, Import panel, Settings page

**Files:**
- Create: `src/ui/pages/LibraryPage.tsx`, `src/ui/components/ImportPanel.tsx`, `src/ui/pages/SettingsPage.tsx`
- Test: `tests/ui/LibraryPage.test.tsx`

**Interfaces:**
- Consumes: `importPgnText` (8), fetchers (9), storage and settings (10), `userColor` (8).
- Produces:
  - ImportPanel has three tabs. **Paste** is a textarea plus an Import button. **File** is `<input type="file" accept=".pgn" multiple>`. **Username** is a site select plus a name field (prefilled from settings) and a Fetch button. After any import it shows `"Imported N games (M duplicates skipped)"` and lists per-game errors.
  - Library list rows show date · opponent · your colour · result (W/L/D from your side) · site · accuracy if reviewed · delete button. Clicking a row → review. If no usernames are set, a banner links to Settings.
  - Settings has two username fields, an analysis depth radio (Fast 12 / Normal 16 / Deep 20) and a "Show both sides" toggle.

- [ ] **Step 1:** Write tests: pasting a synthetic two-game PGN shows "Imported 2 games" and two rows, a fetch error message is displayed, and delete removes a row.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test` (PASS). In the browser, upload both of the user's real `.pgn` files from the project root (17 games) and check that they all import with correct colours once the usernames are set.
- [ ] **Step 5:** Commit: `feat: game library, import, and settings`.

---

### Task 14: Review page and analysis board

**Files:**
- Create: `src/ui/pages/ReviewPage.tsx`, `src/ui/components/MoveList.tsx`, `src/ui/components/EvalGraph.tsx`, `src/ui/components/ExplanationPanel.tsx`, `src/ui/components/AnalysisBoard.tsx`
- Test: `tests/ui/ReviewPage.test.tsx`, `tests/ui/MoveList.test.tsx`

**Interfaces:**
- Consumes: `analyzeGame` (5), `explain` (7), storage (10), `Board` (12), `userColor` (8).
- Produces:
  - ReviewPage loads the game and any cached analysis at the settings depth. If neither exists it starts `analyzeGame` with an `AbortController`, shows a progress bar `"Analyzing… 23 / 80"` with Cancel, and saves on completion (and partial results on cancel, `complete: false`, with a "Resume" button). It aborts on unmount or when the game changes. If `userColor` is null, it asks "Which side were you?" first.
  - MoveList shows numbered SAN pairs with a badge per move (`?!` inaccuracy yellow, `?` mistake orange, `??` blunder red, `★` best green). The current move is highlighted and clicking selects a ply.
  - EvalGraph is an inline SVG area chart of White win% per ply (0–100, 50 midline), with mistake dots in label colours. Click sets the ply and a hover tooltip shows the move and eval.
  - The ExplanationPanel for the selected move shows the move, the label chip, and the `cost`, `why` and `better` text. Buttons: **Show line ▶** steps through the reply line, or the best line for best moves, on the board with ‹ ›. **Try it** opens AnalysisBoard at `fenBefore`.
  - Navigation: ←/→ move by ply, Home/End, and "Prev / Next mistake" buttons that consider the user's moves only unless `showBothSides` is on. The summary header shows accuracy and label counts for both players.
  - AnalysisBoard is a free-move board from a FEN. It runs `engine.analyse(fen, { infinite: true, multiPV: 3 }, onUpdate, signal)` on every position change (aborting the previous one) and lists the 3 lines as SAN with evals and depth. Clicking a line's first move plays it, and "Back to game" closes it.

- [ ] **Step 1: Write failing tests**

```tsx
test('shows progress then explanation for the blunder', async () => {
  // FakeEngine + scholar's-mate fixture from Task 5; userColor 'b'
  render(<ReviewPage gameId="g" engine={fake} .../>);
  await screen.findByText(/BLUNDER/i);
  await user.click(screen.getByRole('button', { name: /next mistake/i }));
  expect(screen.getByText(/This allows checkmate in 1/)).toBeInTheDocument();
});
test('unmount aborts analysis', ...);       // fake engine records abort
test('MoveList badges', () => { /* renders ?? on blunder ply */ });
```

- [ ] **Step 2:** Run `npx vitest run tests/ui`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test` (PASS). In the browser, review one Chess.com game and one Lichess game from the user's files end to end. Check the progress bar, arrows, Show line, Try it, keyboard navigation, and that leaving mid-analysis then opening another game shows no stale data.
- [ ] **Step 5:** Commit: `feat: review page with explanations and analysis board`.

---

### Task 15: Deploy, README, push to GitHub

**Files:**
- Create: `.github/workflows/deploy.yml`, `README.md`

**Interfaces:**
- Produces: a public GitHub repo `chess-trainer` under the user's account (`Ammar32614`) with a Pages site at `https://ammar32614.github.io/chess-trainer/`.

- [ ] **Step 1:** Write `deploy.yml`. On push to `main`: `actions/checkout`, `actions/setup-node` (LTS, npm cache), `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` (`dist`), then `actions/deploy-pages`, with `permissions: pages: write, id-token: write`.
- [ ] **Step 2:** Write `README.md` covering what it is, features, `npm install` / `npm run dev` / `npm test`, how to export games from Chess.com and Lichess, and the license (GPL-3.0, Stockfish credit).
- [ ] **Step 3:** Run `git status` and confirm no `.pgn` files are staged or tracked (`git ls-files '*.pgn'` prints nothing).
- [ ] **Step 4:** Run `gh repo create chess-trainer --public --source . --push`, then `gh api -X POST repos/Ammar32614/chess-trainer/pages -f build_type=workflow`. Watch the run with `gh run watch`. Expected: success.
- [ ] **Step 5:** Open the live URL in the browser pane. It should play a move vs. the engine and analyze a pasted game (confirming the WASM loads under the sub-path). Commit any fixes.

---

### Task 16: Final verification on the user's games

- [ ] **Step 1:** Run `npm test && npm run build`. Expected: all pass, with no TypeScript errors.
- [ ] **Step 2:** Review all 17 games from both `.pgn` files at depth 16. For every inaccuracy, mistake and blunder of the user's, read the explanation against the board. Check that claimed captures, forks, pins and mates are actually true. Log any false claim as a failing test case in `tests/explain/ruleExplainer.test.ts`, fix it, and re-run.
- [ ] **Step 3:** Check that labels look sensible, for example that `Nh6`/`Bxh6`-style piece losses in the sample games are flagged as mistakes or blunders. Tune `THRESHOLDS` only if they're clearly off, and bump `ANALYSIS_VERSION` if anything changes.
- [ ] **Step 4:** Commit, push, and confirm the Pages deploy succeeds.
