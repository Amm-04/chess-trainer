# Chess Trainer v2: Polish, Timed Play and Account Analytics — Design

Status: draft for approval. Builds on `2026-11-30-chess-app-design.md`
(v1), whose anti-goals still bind.

## Intent

The v1 trainer works but looks and feels like a tool. The user wants it to
feel like a finished chess app that they **and their friends** use: a dark,
sleek look, a board that feels alive (themes, sounds, check glow, arrows),
timed games against the AI, and an Account section that shows how they play
across all their games, including Lichess and Chess.com history.

Because friends will use it, a new visitor must be able to understand the
app with no explanation: first-run guidance, helpful empty states, nothing
hard-coded to one person.

## Goals

1. **Redesign (dark, sleek).** Dark theme only. The board is the hero. A
   sidebar or top navigation with Play, Library, Account, Settings. Consistent
   components (buttons, tabs, cards, dialogs, toasts, tooltips). The Play page
   gets a proper game layout: player bars with names, ratings/levels and
   clocks above and below the board, a move list, and controls beside it.
2. **Board feel.**
   - Board colour themes (at least 4) and piece sets: cburnett, merida,
     chessnut, spatial. Chosen in Settings, shown with a live preview, used on
     every board in the app.
   - Legal-move hints when a piece is selected (dots on empty squares, rings
     on captures), click-to-move as well as drag.
   - A red radial glow on the king's square when that king is in check, in
     addition to the selection highlights.
   - Last-move highlight.
   - Right-click (or right-drag) to draw arrows and circle squares for
     planning; left-click anywhere clears them. Works on Play, Review and the
     analysis board. Analysis arrows (played/best/reply) stay separate and
     are not cleared by the user's clicks.
3. **Sounds.** Recorded sounds for: move, capture, castle, check, promote,
   game start, game end, illegal move, clock low-time warning, and a
   distinct **checkmate** sound. A volume control and mute in Settings and a
   quick mute toggle on the Play page. Sounds play in Play and when stepping
   through moves in Review.
4. **Timed games vs the AI.** Presets grouped as Bullet (1+0, 2+1), Blitz
   (3+0, 3+2, 5+0, 5+3), Rapid (10+0, 10+5, 15+10) and Classical (30+0),
   plus Custom (minutes + increment seconds) and Unlimited (today's
   behaviour). Both sides have clocks. The AI uses **realistic thinking
   time** derived from its remaining clock and the position, so it can lose
   on time. Running out of time loses (or draws if the opponent has
   insufficient mating material, per FIDE). Low-time warning under 10% /
   10 s. The time control is saved in the game's PGN (`TimeControl` tag and
   `%clk` comments) so reviews and analytics know it.
5. **Account section** (new top-level page):
   - **Profiles:** the user's Lichess and Chess.com usernames (from
     Settings) with avatar/flag where available, current ratings per time
     control, peak ratings, game counts. Public data only — **no login, ever
     needed**. Data is cached locally and refreshed on demand or when older
     than a day, so opening Account never waits on a sign-in.
   - **Rating trends:** rating-history charts per time control from both
     sites.
   - **Accuracy trend:** the user's accuracy per game over time.
   - **Openings report:** per opening, as White and as Black: games,
     win/draw/loss, average accuracy. Click through to the games.
   - **Mistake patterns:** blunders/mistakes/inaccuracies per game by phase
     (opening/middlegame/endgame) and by motif from the v1 explainer
     (hung piece, missed fork, allowed mate, …), with links to example
     positions.
   - **Results breakdown:** win rate by time control, by colour, by opponent
     rating band; current/best streaks; how games end (mate, resign, time,
     draw types).
   - Filters: site, time control class, date range.
6. **Background analysis.** Every imported game is analysed automatically in
   the background at a fast setting so the accuracy and mistake analytics
   cover all games. Where a Lichess game already carries server evaluations,
   those are used to label moves instead of running the engine. Chess.com's
   own accuracy figures, when present, are shown alongside ours (labelled).
   A visible progress indicator ("Analysing 12 of 48 games") that can be
   paused.
7. **Polish.** First-run welcome that asks for usernames (skippable), empty
   states with a next action on every page, loading skeletons, toasts for
   saves/errors, keyboard shortcuts (←/→ through moves, F flip), favicon and
   app title, smooth page transitions, responsive down to phone width.

## Non-goals

- Online play against people, or local two-player pass-and-play.
- Logging in to Lichess or Chess.com (OAuth). Public data covers the need.
- Any backend server, account system or sync between devices. Data stays in
  each browser.
- A light theme.
- AI (LLM) explanations — still a later add-on.
- Puzzles / drills (still a good follow-up).

## Anti-goals

- **Wrong numbers or explanations.** Analytics must say what they're based
  on ("accuracy across 31 analysed games"); never present partial data as
  complete. v1's "false explanation is worse than none" rule stands.
- **Shipping assets we may not redistribute.** The repo is public under
  GPL-3.0-or-later. Every image and sound must carry a licence that allows
  redistribution in it (GPL-compatible, CC0, CC BY, MIT, Apache-2.0), with
  attribution recorded in a `CREDITS.md`. No Lichess "standard" sounds, no
  NC-licensed piece sets.
- **Background work that makes the app feel slow.** Background analysis
  never competes with Play or an open Review: it pauses whenever the engine
  is needed in the foreground, and resumes after.
- **A clock that lies.** The clock must be accurate under tab switching and
  slow frames (use timestamps, not tick counting).
- **Breaking v1.** Existing stored games and analyses keep working; the
  existing 256 tests keep passing (updated only where the UI they test was
  intentionally redesigned).

## Constraints

- Static site on GitHub Pages; no server; no API keys.
- Existing stack: Vite 8, React 19, TypeScript strict, vitest, chess.js,
  react-chessboard 5, Stockfish 19 lite WASM in one Web Worker, idb-keyval.
- One engine worker is shared by Play, Review, analysis board and the new
  background queue.
- Lichess and Chess.com public APIs: respect rate limits (Lichess: one
  request at a time, back off on 429; Chess.com: sequential requests).
- Privacy: nothing about the user leaves the browser except the username in
  requests to the two sites' APIs. No usernames hard-coded in source.

## Approaches considered

- **A. Keep stack, restyle in plain CSS, analyse in background.** Least
  churn; full analytics; polish depends entirely on hand-built components.
- **B. Same, but analyse only on request.** Simpler; mistake/accuracy
  analytics stay thin. Rejected: analytics are a core ask.
- **C. Adopt Tailwind + a component kit for the redesign.** Faster to a
  consistent polished look; rewrites every screen's markup; more deps;
  risks a generic look.
- **Chosen by the user: A + C.** Background analysis from A, and the
  redesign built on Tailwind CSS with shadcn/ui-style components (Radix
  primitives, copied into the repo so they can be themed — not a black-box
  library). The kit is themed to a custom dark palette so the app has its
  own identity rather than the kit's default look.

## Decisions made (by the user unless marked)

- Audience: the user and friends. (user)
- Look: dark, sleek, dark only. (user)
- Sounds: real recorded sounds. (user)
- AI clock: realistic thinking time. (builder's call; user said "whatever
  you see fit")
- Lichess: public data, no login; nothing that requires repeated sign-in.
  (user: "signing in again and again … is no good")
- Account shows both Lichess and Chess.com. (user)
- Analytics: accuracy & rating trends, openings, mistake patterns, results
  breakdown — all four. (user)
- No two-player mode. (user)
- Build approach: A + C. (user)

## Design notes for the builder

### Assets (licences checked against lila's COPYING.md)
- Pieces: cburnett, merida (GPLv2+), chessnut (Apache-2.0), spatial (MIT).
  SVGs bundled locally; source and licence in `CREDITS.md`.
- Sounds: recorded wooden-piece sounds under CC0 (or CC BY with
  attribution) — e.g. from Freesound or Kenney packs. The builder picks and
  verifies each file's licence; Lichess's standard set is excluded
  (no licence).
- Opening names: the `lichess-org/chess-openings` dataset (CC0), bundled,
  looked up by position (EPD) so pasted PGNs without an `Opening` tag still
  get a name. Use the deepest match along the game.

### Board
react-chessboard 5 already supports custom piece renderers, square styles,
and user-drawn arrows (`allowDrawingArrows`); circles and the check glow are
square styles/overlays. One `Board` component keeps owning promotion,
highlights and arrows; theme and piece set come from settings via context.

### Clocks
A pure clock model (remaining ms per side, increment, running side,
`lastStart` timestamp) with unit tests using a fake time source. AI move
time: a budget from remaining time and increment (roughly remaining/30 +
increment×0.8, clamped, scaled down for obvious/forced moves and by level),
passed to the engine as `movetime`; the engine is stopped if the clock would
flag. Lower levels keep their existing weakening (random/MultiPV picks)
inside that budget.

### Data
- New fetch of public profiles and rating history:
  Lichess `/api/user/{u}` and `/api/user/{u}/rating-history`;
  Chess.com `/pub/player/{u}` and `/pub/player/{u}/stats`. Cached in
  IndexedDB with a fetched-at time.
- Game fetch gains `clocks=true&evals=true&opening=true` on Lichess and
  keeps Chess.com's per-game `accuracies` from the archive JSON. Stored
  per game (new optional fields; old records stay valid). The Chess.com
  2-month / 50-game cap becomes a setting (default: last 3 months, up to
  200 games) with a "fetch older" option.
- Analytics are computed on-device from stored games + analyses; pure
  functions with tests.

### Background analysis
A queue over games lacking an analysis at the background depth (builder
picks; ~depth 12 or a short movetime). It yields the engine to the
foreground: Play, Review and the analysis board take priority and the queue
pauses until they're done. Results are stored like any analysis so Review
opens instantly. Lichess server evals, when present, are converted to the
same `GameAnalysis` shape (labels/accuracy from the same formulas;
explanations still generated by the rule explainer, which needs best lines
— where only evals are available, the builder decides whether to run a
light engine pass for best moves or show labels without explanations).

## Builder's calls from review (designer's calls, open to correction)

1. **Every game gets a full engine analysis.** Motif explanations and
   mistake-pattern analytics need best lines, which Lichess server evals
   don't provide. Server evals are not used for labels; "analysed N games"
   always means our engine analysis. (Supersedes the server-eval shortcut in
   goal 6 and the Background analysis note.)
2. **Time-control class comes from the `TimeControl` tag**, using Lichess's
   rule: estimated duration = base + 40 × increment; < 30 s ultrabullet
   (grouped with bullet), < 180 s bullet, < 480 s blitz, < 1500 s rapid,
   otherwise classical. `-` means correspondence/unlimited. No tag means
   "Unknown". Works for pasted PGNs and both sites.
3. **Background analysis pauses for the whole Play session and the whole
   time a Review or analysis board is open**, not just while the engine is
   thinking. It aborts the current search as soon as the foreground claims
   the engine; the interrupted game is restarted from its first position
   later (at most about a minute of lost work) and its partial result is
   never stored as complete.
   Clocked Play therefore always has the engine to itself.
4. **The user's side comes from the Settings usernames**, which become a
   list per site so old usernames still count. Games where neither side
   matches count as "unknown side" and are left out of per-side analytics,
   with the count shown. Games vs the computer are excluded from Account
   analytics by default, with a filter to include them.
5. **Existing v1 analyses count.** Any stored analysis satisfies the queue.
   The background depth is 12, the same as v1's lowest setting, so mixed
   depths differ only slightly. Analytics state how many games they cover.
6. **The redesign is incremental.** Each step leaves the app shippable and
   all tests passing. Tests that assert markup or class names are updated
   with the screen they cover; behaviour assertions stay.
7. **Chess.com rating history is derived** from the user's Elo in imported
   Chess.com games and labelled "from your N imported games", since the
   public API has no history endpoint. The Lichess chart uses the real
   history endpoint.

## Left to the builder

- Exact palette, typography, spacing, motion; the 4+ board colour themes.
- Navigation form (sidebar vs top bar), responsive breakpoints.
- Chart library or hand-rolled SVG for analytics.
- Exact AI time-budget formula and tuning.
- Background analysis depth/movetime.
- Specific sound files (within the licence rule).
- Order of implementation; suggested: design system + shell → board feel &
  sounds → clocks → data/fetch changes → background analysis → Account &
  analytics → first-run & polish.
