# Training Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Train mode on the Play page where a coach flags critical moments, gives hints, rates and explains each of your moves with arrows, and pauses for a retry on mistakes.

**Architecture:** Pure coach logic in `src/train/coach.ts` (engine lines in, feedback/hints/threats out, reusing `classify`, `winPercent`, `explain`). `usePlayGame` gains a training flag that stops the automatic AI reply and adds `continueGame`/`takeBack`. A `useCoach` hook drives coach searches on the shared engine queue and holds the coach state; `CoachPanel` renders it and the Board draws its arrows.

**Tech Stack:** React 19, TypeScript, chess.js, chessground, vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-09-training-mode-design.md`

## Global Constraints

- Coach searches: `{ depth: 14, movetime: 1200 }`; "before" search MultiPV 2, "after" and threat searches MultiPV 1.
- Critical (checked in this order): `mate` — best line is mate for the user; `win` — best line wins ≥ 2 points (materialSwing over up to 6 plies), user win% after it ≥ 60, and it beats the second line by ≥ 10 win% (or there is no second line); `only-move` — a second line exists and best beats it by ≥ 20 win%.
- Threat: null-move line is mate for the AI, or wins ≥ 2 points for the AI.
- Pause on: guide → inaccuracy|mistake|blunder; coach → mistake|blunder; quiet → never.
- Arrow colours: played red `#e5484d`, best green `#30a46c`, reply/threat orange `#f76b15`, hint blue `#3e63dd`.
- "Show me": played move + up to 6 plies of reply line, 800 ms per ply, then back.
- Training games: PGN `Event "Training game"`, untimed, always excluded from Account analytics.
- Play mode unchanged; all existing tests pass.

## Review Focus

- User mates the AI (or stalemates) with their move: feedback still shown, no AI reply, no pause, report shown.
- User in check when the AI moves: no null-move threat search (illegal FEN).
- New game / leaving the page while a coach search runs: stale results never land in the new game.
- Retry then a different mistake on the same ply: report counts the first try only; retries counted.
- Promotion moves and castling go through the coach wrapper like any move.

---

### Task 1: Coach logic (`src/train/coach.ts`)

**Files:** Create `src/train/coach.ts`; Test `tests/train/coach.test.ts`; Modify `src/explain/types.ts` (Arrow kind adds `'hint' | 'threat'`).

**Produces:**
- `type CoachStyle = 'guide' | 'coach' | 'quiet'`; `COACH_SEARCH = { depth: 14, movetime: 1200 }`
- `buildMove(fenBefore: string, uci: string, before: EngineLine[], after: EngineLine[], ply: number): AnalyzedMove` (terminal evals for mate/stalemate like analyzeGame)
- `interface Feedback { label: MoveLabel; headline: string; why?: string; better?: string; arrows: Arrow[]; legend: LegendItem[] }`, `interface LegendItem { kind: Arrow['kind']; san: string; text: string }`
- `feedbackFor(m: AnalyzedMove, previous?: Pick<AnalyzedMove,'uci'|'fenBefore'>): Feedback`
- `pausesOn(style: CoachStyle, label: MoveLabel): boolean`
- `interface Critical { kind: 'mate' | 'win' | 'only-move'; message: string }`; `criticalMoment(fen, lines, color): Critical | null`
- `interface Hint { text: string; square?: Square; arrow?: Arrow }`; `hintLadder(fen, lines, color): Hint[]` (3 items, empty when no lines)
- `nullMoveFen(fen: string): string | null` (null when side to move is in check)
- `interface Threat { san: string; text: string; arrow: Arrow }`; `threatFrom(nullFen, lines, userColor): Threat | null`
- `interface FirstTry { ply: number; san: string; label: MoveLabel; accuracy: number; feedback: Feedback }`, `interface TrainingReport { accuracy: number; counts: Record<MoveLabel, number>; retries: number; hints: number; biggest?: FirstTry }`, `reportOf(tries: FirstTry[], retries: number, hints: number): TrainingReport`

- [ ] Tests: `buildMove` labels a hanging-queen move a blunder and best move `best`; `feedbackFor` blunder has red/green/orange arrows and legend in that order, `best` has one-line headline "Best move." and no arrows; `pausesOn` table; `criticalMoment` returns `mate` for a mate-in-1 line, `only-move` when lines differ by ≥ 20 win%, null for quiet positions; `hintLadder` third hint has a `hint` arrow for the best move and second hint has the from-square; `nullMoveFen` flips side and clears en passant, null in check; `threatFrom` reports a mate threat with `threat` arrow; `reportOf` picks the largest-win-loss move as biggest and counts.
- [ ] Run `npx vitest run tests/train` → fail, implement, → pass. Commit.

### Task 2: Training flag in `usePlayGame`

**Files:** Modify `src/play/usePlayGame.ts`; Test `tests/play/usePlayGame.test.tsx`.

**Produces:** `newGame(color, lvl, tc, opts?: { training?: boolean })`; returned `training: boolean`, `continueGame(): void` (AI replies if it is its turn and the game is on), `takeBack(): boolean` (undo exactly the user's last move when the AI has not replied).

- [ ] Tests: training game: user move does not trigger the engine until `continueGame()`; `takeBack()` restores the previous FEN; saved PGN has `Event "Training game"`.
- [ ] Implement, run `npx vitest run tests/play`, commit.

### Task 3: `useCoach` hook

**Files:** Create `src/train/useCoach.ts`; Test `tests/train/useCoach.test.tsx`.

**Consumes:** Task 1 and Task 2 APIs. **Produces:** `useCoach(game, style, getEngine)` returning `{ busy, critical, hints, canHint, requestHint, feedback, paused, retry, continueGame, showMe, previewFen, threat, report, arrows, highlights, focus, setFocus, userMove }`.

Behaviour: on the user's turn search the position (before lines cached by FEN); after an AI move with style ≠ quiet search the null-move FEN for a threat. `userMove` wraps `game.userMove`, waits for before lines, searches the after position (skip when game over), builds feedback, records a first try once per ply (a retry marks the ply retried), then pauses per `pausesOn` or calls `game.continueGame()`. Abort and a generation counter drop stale results on new game/unmount.

- [ ] Tests with a FakeEngine: a blunder in guide style pauses and `retry()` takes it back; coach style continues on an inaccuracy; report counts first tries only.
- [ ] Implement, run, commit.

### Task 4: UI — setup, coach panel, board arrows

**Files:** Modify `src/ui/play/GameSetup.tsx` (mode `play|train`, style choice; hide time control in train), `src/ui/pages/PlayPage.tsx` (wire `useCoach`, hide Undo in training, report in result dialog), `src/ui/components/Board.tsx` (brushes `hint`, `threat`; `hint` highlight), `src/styles.css` (`hl-hint`); Create `src/ui/play/CoachPanel.tsx`. Test `tests/ui/PlayPage.test.tsx`.

- [ ] Test: choosing Train hides time control and shows coach styles; starting a training game shows the coach panel.
- [ ] Implement, run `npx vitest run tests/ui`, commit.

### Task 5: Library badge and analytics exclusion

**Files:** Modify `src/analytics/facts.ts` (`training: boolean` from PGN Event), `src/analytics/summaries.ts` (`applyFilter` drops training always), `src/ui/pages/LibraryPage.tsx` (Training badge). Tests in `tests/analytics/summaries.test.ts`.

- [ ] Test: a training game is excluded even with `includeComputer: true`. Implement, run, commit.

### Task 6: Verify

- [ ] `npm test`, `npm run build`, then play a training game in the browser preview: blunder → pause with arrows → Show me → Try again; hints; threat; report.
