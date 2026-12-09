# Training Mode — Design

Status: approved in conversation on 2026-12-09. Builds on the v1 and v2 specs,
whose anti-goals still bind.

## Intent

The user wants to **learn while playing** against the AI. A coach watches the
game and teaches during it, not only afterwards in Review. Being told the best
move after every move teaches little; finding the idea yourself teaches a lot.
So the coach (1) flags critical moments before you move and offers graded
hints, (2) gives instant feedback after each move, and (3) on a real mistake
pauses the game and offers a retry. Every explanation is drawn on the board
with arrows, so the user sees the moves as well as reading them (user request).

## Goals

1. **Train setup.** Play page setup gets a mode switch: **Play** (today's game)
   and **Train**. Train shows: colour, opponent level 1–10 (as today), and a
   coach style. No clock: training is always untimed.
2. **Coach styles.**
   | Style | Pre-move alerts | Hints | Feedback after your move | Pauses for retry on |
   |---|---|---|---|---|
   | Guide | yes, automatically | yes | badge + comment + arrows | inaccuracy, mistake, blunder |
   | Coach | no | yes, on request | badge + comment + arrows | mistake, blunder |
   | Quiet | no | no | badge only | never |
3. **Critical-moment alert (before your move).** When the position has a
   decisive move for the user (mate, or a line winning ≥ 2 points that leaves
   the user ≥ 75% win chance from a position that was not already won), or only one
   move holds (best line ≥ 20 win-% points better than the second line), Guide
   shows "Critical moment" with a short reason ("There's a tactic here",
   "Careful — only one move holds"). Hint ladder (Guide and Coach):
   - Hint 1: the kind of idea ("Look for checkmate", "Look for a fork",
     "A move wins material", "Find the only safe move").
   - Hint 2: highlight the piece to move.
   - Hint 3: blue arrow for the full move.
4. **Feedback after your move.** Badge (Best/Good/Inaccuracy/Mistake/Blunder)
   using the existing win-% classification, plus a comment. For
   inaccuracies/mistakes/blunders the comment is the existing rule explainer's
   `why` and `better`. For Best/Good a short positive line (e.g. "Best move."
   or "Good move. Best was Nf3."), never an invented reason.
5. **Arrows (user request).** On the board, matching the text:
   red = the move you played (when an error), green = the better move,
   orange = the opponent's punishing reply, blue = a hint. A legend row of
   chips under the comment ("🔴 Nxe5 you played · 🟢 Bxf7+ better ·
   🟠 Qa5+ their reply"); hovering/focusing a chip shows only that arrow.
   Arrows stay until the user retries, continues or moves. The user's own
   right-click marks keep working.
6. **Retry pause.** When the style pauses on the move's label, the AI does
   not reply. The panel offers **Try again** (takes the move back, same
   position, the hint ladder stays available), **Show me** (plays the played
   move + punishing line, up to 6 plies, on the board one move every ~0.8 s,
   then snaps back), and **Continue** (the AI replies as normal).
7. **Threat warnings (Guide and Coach).** After the AI moves, if it now
   threatens mate or to win ≥ 2 points (found by searching the position with
   the AI to move again, a "null move", skipped when the user is in check),
   the coach says "Your opponent threatens Qxf7#" with an orange arrow.
8. **End-of-game report.** In the result dialog and panel: accuracy of your
   **first tries** (from the coach's own evaluations), counts per label, number
   of retries and hints used, and your biggest mistake (with its comment).
   Buttons: New game, Review this game.
9. **Saving.** The final game (after retries) is saved to the Library like a
   Play game, with PGN `Event "Training game"`. The Library shows a
   **Training** badge.

## Non-goals

- An LLM/chatbot coach (needs a key and server; can hallucinate).
- Puzzles or "practise your past mistakes" drills (good follow-up).
- Opening-book coaching beyond the opening name already shown elsewhere.
- Timed training games.

## Anti-goals

- **A false explanation.** Only the rule explainer's verified text and engine
  facts; positive comments never invent a reason.
- **Wrong stats.** Retries replace bad moves, so a training game's saved moves
  are better than what the user first played. Training games are **always**
  left out of Account accuracy/mistake/result analytics, even with the
  "include games vs the computer" switch on.
- **Feeling slow.** Coach searches are capped (depth 14 or 1.2 s, whichever
  first); the "before" search runs while the user thinks.
- **Breaking Play.** Play mode behaves exactly as today; existing tests pass.

## Constraints

- One shared Stockfish worker; its queue serialises searches. Coach searches
  and the AI's search share it.
- Stack as today: React 19, chess.js, chessground board, vitest.

## Approaches (decided)

- **Engine + existing rule explainer (chosen).** Offline, free, honest, reuses
  `explain()`, `classify()`, `winPercent()` and the board's arrow brushes.
- LLM coach: rejected (key/server/cost, hallucination risk).

## How it's built (builder notes)

- `src/train/coach.ts` (pure, tested): build an `AnalyzedMove` from the
  before/after lines; `criticalMoment(fen, lines, color)`;
  `hintLadder(fen, lines, color)`; `nullMoveFen(fen)`;
  `threatFrom(fen, lines, color)`; `positiveComment(...)`; `pausesOn(style,
  label)`; `reportOf(entries)`.
- `usePlayGame` gains an optional training flag: the AI does not reply
  automatically after a user move; it exposes `continueGame()` (AI replies)
  and `takeBack()` (undo exactly the user's last move). Event tag becomes
  "Training game" when training.
- `src/train/useCoach.ts`: orchestrates the coach searches around the game
  state (before-search on the user's turn, after-search on a user move,
  threat search after the AI's move), with its own abort controller and a
  generation counter so stale results are dropped.
- UI: `TrainSetup` section in GameSetup (mode switch + style choice),
  `CoachPanel` (alert, hints, feedback, legend chips, retry buttons, report),
  Board gets `hint` (blue) and `threat` (orange) arrow kinds and a
  `previewFen` for "Show me".
- Analytics: `GameFacts.training` from the PGN Event; summaries drop training
  games always.

### Calls made by the builder (not the user)

- Thresholds: critical = decisive best line or best−second ≥ 20 win-%;
  threat = mate or ≥ 2 points within the null-move line.
- Coach depth 14 / 1.2 s cap.
- Training is untimed only.
- Feedback for Best/Good stays short and factual.
- The Hint button is available on every user turn in Guide and Coach once the
  before-search is done; Guide additionally shows the alert unprompted.
- "Show me" is offered only for inaccuracy/mistake/blunder feedback.
