# Chess Trainer v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the v1 trainer into a polished dark app with board themes, sounds, check glow, planning arrows, timed games vs the AI, background analysis of every game, and an Account page with profiles and analytics.

**Architecture:** Same static Vite + React app. A `SettingsProvider` makes settings reactive app-wide. Tailwind v4 + Radix-based components (copied into `src/ui/kit/`, shadcn-style) replace hand CSS screen by screen. New pure modules (clock, AI time budget, analytics, openings lookup, profile parsers) carry the logic and the tests; React pages stay thin. One Stockfish worker is shared; a ref-counted "foreground hold" makes the background analyzer step aside for Play and Review.

**Tech Stack:** Vite 8, React 19, TypeScript 7 strict, vitest 5 + Testing Library + fake-indexeddb, chess.js 1.4, react-chessboard 5, Stockfish 19 lite WASM, idb-keyval, Tailwind CSS 4 (`@tailwindcss/vite`), `radix-ui`, `sonner` (toasts), `clsx` + `tailwind-merge`.

**Spec:** `docs/superpowers/specs/2026-12-04-polish-and-account-design.md` (v2), on top of `docs/superpowers/specs/2026-11-30-chess-app-design.md` (v1). Read both. Where they disagree, v2's "Builder's calls from review" wins.

## Global Constraints

- Dark theme only. No light theme.
- No login/OAuth, no backend, no API keys. Only the user's username goes to lichess.org / api.chess.com.
- No usernames hard-coded in source or tests (tests use invented names like `alice`, `bob`).
- Never commit `*.pgn` from the repo root (already gitignored).
- Every bundled image/sound/data file must be GPL-3.0-compatible (GPLv2+, CC0, CC BY, MIT, Apache-2.0) and listed in `CREDITS.md` with source URL, author and licence. Allowed piece sets: cburnett, merida (GPLv2+), chessnut (Apache-2.0), spatial (MIT). Lichess sounds are NOT allowed. Openings: `lichess-org/chess-openings` (CC0).
- Paths to `public/` assets use `import.meta.env.BASE_URL` (site is served under `/chess-trainer/`).
- Background analysis depth: `BACKGROUND_DEPTH = 12`.
- Time classes from `TimeControl` tag: est = base + 40 × inc seconds; < 180 bullet (ultrabullet included), < 480 blitz, < 1500 rapid, else classical; `-` → `unlimited`; missing/unparseable → `unknown`.
- Presets: Bullet 1+0, 2+1; Blitz 3+0, 3+2, 5+0, 5+3; Rapid 10+0, 10+5, 15+10; Classical 30+0; plus Custom and Unlimited.
- Low-time warning when remaining < 10 s OR < 10% of the initial time (either triggers).
- Running out of time loses, except draw if the opponent cannot possibly mate (king alone, or king + one minor piece).
- Existing stored games/analyses stay readable. All tests pass at the end of every task (`npm test`), and `npm run build` succeeds.
- Analytics always state their coverage ("from N analysed games"); unknown-side games are excluded from per-side stats with their count shown; games vs the computer excluded by default.

## Review Focus

1. **Tab hidden mid-game / slow frames** → clock computed from timestamps; returning to the tab after the time ran out shows the flag immediately. (Task 6 test `flags after a long gap without ticks`.)
2. **Foreground claims the engine while the background analyzer is mid-game** → its search aborts, nothing partial is saved as complete, and that game is redone after release. (Task 12 test `aborts on hold and redoes the game later`.)
3. **v1 settings in localStorage** (`usernames.chesscom` as a string, no theme fields) → migrated, nothing lost. (Task 1 test `migrates v1 settings`.)
4. **Account with an unknown username or offline** → clear inline error, cached data still shown, page never crashes. (Task 14 test `keeps cached profile on network error`; Task 16 test `shows profile error inline`.)
5. **Games where the user's side is unknown** (pasted, other account) → excluded from per-side analytics with the count shown, never counted as losses. (Task 15 test `excludes unknown-side games and counts them`.)

---

### Task 1: Settings v2 and SettingsProvider

**Files:**
- Modify: `src/storage/settings.ts`, `src/import/pgn.ts` (`userColor`), `src/ui/components/ImportPanel.tsx`, `src/ui/pages/LibraryPage.tsx`, `src/ui/pages/ReviewPage.tsx`, `src/ui/pages/SettingsPage.tsx`, `src/main.tsx`
- Create: `src/storage/SettingsContext.tsx`
- Test: `tests/storage/settings.test.ts`, `tests/import/pgn.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type BoardThemeId = 'green' | 'brown' | 'blue' | 'slate' | 'purple';
  export type PieceSetId = 'cburnett' | 'merida' | 'chessnut' | 'spatial';
  export interface UsernameLists { chesscom: string[]; lichess: string[] } // [0] is the primary
  export interface Settings {
    usernames: UsernameLists; depth: 12 | 16 | 20; showBothSides: boolean;
    boardTheme: BoardThemeId; pieceSet: PieceSetId; showLegalMoves: boolean;
    volume: number /* 0..1 */; muted: boolean;
    chesscomFetch: { months: number /* 1..12 */; maxGames: number /* 10..500 */ };
    backgroundAnalysis: boolean; onboarded: boolean;
  }
  // defaults: usernames {chesscom:[],lichess:[]}, depth 16, showBothSides false, boardTheme 'green',
  // pieceSet 'cburnett', showLegalMoves true, volume 0.7, muted false,
  // chesscomFetch {months:3,maxGames:200}, backgroundAnalysis true, onboarded false
  export function primaryName(s: Settings, site: 'chesscom' | 'lichess'): string | undefined;
  // SettingsContext.tsx
  export function SettingsProvider(props: { children: React.ReactNode }): JSX.Element;
  export function useSettings(): [Settings, (patch: Partial<Settings>) => void]; // persists on update
  // pgn.ts
  export function userColor(g: ImportedGame, names: UsernameLists): Color | null; // matches any name in the site's list
  ```

- [ ] **Step 1: Write failing tests** in `tests/storage/settings.test.ts`: `migrates v1 settings` — localStorage holds `{"usernames":{"chesscom":"alice","lichess":" bob "},"depth":20,"showBothSides":true}` → `loadSettings()` gives `usernames {chesscom:['alice'], lichess:['bob']}`, depth 20, showBothSides true, every new field at its default. `drops invalid new fields` — `{"boardTheme":"neon","volume":7,"chesscomFetch":{"months":0}}` → defaults for those. In `tests/import/pgn.test.ts`: `userColor matches any listed name, case-insensitive` — names `{chesscom:['old_alice','Alice'],lichess:[]}`, a chess.com game with Black `alice` → `'b'`; unlisted → `null`.
- [ ] **Step 2: Run** `npx vitest run tests/storage/settings.test.ts tests/import/pgn.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** the types, `loadSettings` validation/migration (trim names, drop empties, dedupe case-insensitively), `primaryName`, `userColor` over lists, and `SettingsProvider` (wrap `<App/>` in `main.tsx`). Update the four UI consumers to the list shape (`primaryName` where one name is needed; Settings page keeps one input per site for the primary name for now — Task 10 adds aliases).
- [ ] **Step 4: Run** `npm test` — Expected: all pass.
- [ ] **Step 5: Commit** `feat: settings v2 with username lists and SettingsProvider`

### Task 2: Tailwind, design system and app shell

**Files:**
- Modify: `package.json`, `vite.config.ts`, `src/styles.css` (becomes Tailwind entry + `@theme` tokens; keep legacy classes the not-yet-redesigned pages still use), `src/App.tsx`, `index.html` (title "Chess Trainer", favicon)
- Create: `src/ui/kit/cn.ts`, `src/ui/kit/{Button,Card,Tabs,Dialog,Select,Slider,Switch,Tooltip,Badge,Skeleton,EmptyState}.tsx`, `src/ui/shell/{AppShell,NavBar}.tsx`, `public/favicon.svg`, `src/ui/pages/AccountPage.tsx` (placeholder: heading "Account" + EmptyState)
- Test: `tests/ui/AppShell.test.tsx`

**Interfaces:**
- Produces: `cn(...classes): string`; kit components with shadcn-like props (`Button` variants `primary|secondary|ghost|danger`, sizes `sm|md|icon`); `EmptyState({ title, body, action?: { label, onClick } })`; `Page` union gains `{ name: 'account' }`; `AppShell({ page, navigate, status?: React.ReactNode, children })` — sidebar nav (Play, Library, Account, Settings) on ≥ 768 px, bottom tab bar below; `status` slot in the sidebar footer (Task 12 puts the analysis indicator there). `<Toaster/>` from sonner mounted once; `toast()` used for saves/errors from here on.

Design tokens (`@theme`): near-black blue-grey background, raised surfaces, one accent, the v1 label colours (`--c-best` … `--c-blunder`) kept. Inter-like system font stack, 4 px spacing grid, 10–12 px radii, subtle borders over shadows. Page transitions: 150 ms fade/translate, disabled under `prefers-reduced-motion`.

- [ ] **Step 1: Write failing test** `AppShell.test.tsx`: renders nav with links Play/Library/Account/Settings; clicking Account calls `navigate({name:'account'})`; the current page link has `aria-current="page"`.
- [ ] **Step 2: Run** `npx vitest run tests/ui/AppShell.test.tsx` — FAIL.
- [ ] **Step 3: Implement**: `npm i tailwindcss @tailwindcss/vite radix-ui sonner clsx tailwind-merge`; add the plugin; tokens; kit; shell; App uses AppShell; Account placeholder route.
- [ ] **Step 4: Run** `npm test && npm run build` — all pass, build succeeds.
- [ ] **Step 5: Run the app** (preview "chess-trainer") and screenshot each page: shell renders, existing pages still usable.
- [ ] **Step 6: Commit** `feat: Tailwind design system and app shell`

### Task 3: Board themes, piece sets, check glow, legal-move hints

**Files:**
- Create: `scripts/fetch-pieces.mjs` (downloads `https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/{set}/{wP,wN,wB,wR,wQ,wK,bP,…}.svg` into `public/pieces/{set}/`; run once, outputs committed), `public/pieces/**`, `CREDITS.md`, `src/ui/theme/boardThemes.ts`, `src/chess/boardState.ts`
- Modify: `src/ui/components/Board.tsx`, all Board callers (pass `lastMove`)
- Test: `tests/chess/boardState.test.ts`, `tests/ui/Board.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  // boardThemes.ts
  export const BOARD_THEMES: Record<BoardThemeId, { name: string; light: string; dark: string }>;
  export const PIECE_SETS: Record<PieceSetId, { name: string }>;
  export function pieceUrl(set: PieceSetId, code: string /* 'wK' */): string; // BASE_URL + pieces/...
  // boardState.ts
  export function checkedKingSquare(fen: string): Square | null;
  export function legalTargets(fen: string, from: Square): { square: Square; capture: boolean }[];
  // Board.tsx — new optional props
  lastMove?: { from: Square; to: Square };
  ```
  Board reads `boardTheme`, `pieceSet`, `showLegalMoves` from `useSettings()`. Check: red radial glow on `checkedKingSquare`. Selection: click a movable piece → highlight it + dots (empty) / rings (capture) on `legalTargets`; click a target → `onMove`; click elsewhere → deselect. Drag still works. Style precedence (lowest→highest): last move < analysis highlights < selection/targets < check glow.

- [ ] **Step 1: Write failing tests**: `checkedKingSquare('4k3/8/8/8/8/8/4q3/4K3 w - - 0 1')` → `'e1'`; start FEN → `null`. `legalTargets(START_FEN,'g1')` → `f3,h3` not captures. Board test: clicking e2 then e4 calls `onMove('e2','e4')`; with a check FEN the king square has the check style (`data-check` attribute on an overlay or style containing `radial-gradient`).
- [ ] **Step 2: Run** `npx vitest run tests/chess/boardState.test.ts tests/ui/Board.test.tsx` — FAIL.
- [ ] **Step 3: Run `node scripts/fetch-pieces.mjs`**, verify 48 SVGs exist, write `CREDITS.md` (pieces section: set, author, licence, source URL from lila `COPYING.md`).
- [ ] **Step 4: Implement** themes (5, incl. classic brown `#f0d9b5/#b58863`, current green), custom piece renderer via react-chessboard `pieces` option, square-click handling, styles.
- [ ] **Step 5: Run** `npm test` — pass.
- [ ] **Step 6: Commit** `feat: board themes, piece sets, check glow and move hints`

### Task 4: Planning arrows and circles

**Files:** Modify `src/ui/components/Board.tsx`; Test `tests/ui/Board.test.tsx`

**Interfaces:** Produces Board prop `userMarks?: boolean` (default true). Right-drag square→square toggles an arrow; right-click on one square toggles a circle; left-click on the board clears all user marks; marks also clear when `fen` changes. Analysis `arrows` prop renders separately and is never cleared by these clicks. User arrows/circles use one colour (amber `#f5c542` at 80% opacity); Shift held → green, Alt → red. Use react-chessboard's `allowDrawingArrows` + `onArrowsChange` if it keeps external arrows separate; otherwise manage marks in Board state from `onSquareRightClick`/mouse events.

- [ ] **Step 1: Write failing tests**: right-click e4 → a circle mark on e4 (`data-mark="circle"`); right-click e4 again → gone; with an analysis arrow passed in, a left-click clears the circle but the analysis arrow stays rendered.
- [ ] **Step 2: Run** `npx vitest run tests/ui/Board.test.tsx` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — pass. Manually verify right-drag arrows in the preview.
- [ ] **Step 5: Commit** `feat: right-click planning arrows and circles`

### Task 5: Sounds

**Files:**
- Create: `public/sounds/{move,capture,castle,check,promote,start,end,checkmate,illegal,lowtime}.mp3`, `src/sound/sounds.ts`, `src/sound/useMoveSounds.ts`
- Modify: `CREDITS.md`, `src/ui/pages/ReviewPage.tsx` (sound on stepping), `src/ui/components/AnalysisBoard.tsx`
- Test: `tests/sound/sounds.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type SoundName = 'move'|'capture'|'castle'|'check'|'promote'|'start'|'end'|'checkmate'|'illegal'|'lowtime';
  export function soundForMove(m: { san: string; flags: string }): SoundName; // chess.js verbose move
  export function playSound(name: SoundName): void;          // no-op when muted / volume 0 / audio unavailable
  export function configureSound(o: { volume: number; muted: boolean }): void;
  export function useSoundSettings(): void; // syncs configureSound from useSettings(); mounted once in App
  ```
  Priority in `soundForMove`: `#` → checkmate, `+` → check, flag `p` → promote, `k`/`q` → castle, `c`/`e` → capture, else move. Audio: preload one `HTMLAudioElement` per name, play via `cloneNode()` so rapid sounds overlap; swallow play() rejections (autoplay policy).

Sourcing (download approved by user): recorded, CC0 preferred (e.g. Kenney audio packs from kenney.nl, or Freesound CC0 files reachable without login); CC BY acceptable with attribution. Wooden-piece clacks for move/capture/castle; distinct, more emphatic cue for checkmate. Convert/trim to short mp3 (< 30 KB each where possible). Record each file's source + licence in `CREDITS.md`. If a suitable licensed recording cannot be found for a cue, stop and report rather than using an unlicensed file.

- [ ] **Step 1: Write failing tests** for `soundForMove`: `{san:'Qxf7#',flags:'c'}`→checkmate; `{san:'Bb5+',flags:'n'}`→check; `{san:'e8=Q',flags:'np'}`→promote; `{san:'O-O',flags:'k'}`→castle; `{san:'exd5',flags:'c'}`→capture; `{san:'Nf3',flags:'n'}`→move. `playSound` with muted → `Audio.prototype.play` not called (spy).
- [ ] **Step 2: Run** `npx vitest run tests/sound/sounds.test.ts` — FAIL.
- [ ] **Step 3: Source the files**, add credits.
- [ ] **Step 4: Implement** module; wire Review/AnalysisBoard stepping (sound of the move just shown).
- [ ] **Step 5: Run** `npm test` — pass.
- [ ] **Step 6: Commit** `feat: move, check and checkmate sounds`

### Task 6: Time controls, clock model, AI time budget

**Files:**
- Create: `src/chess/timeControl.ts`, `src/play/clock.ts`, `src/play/aiTime.ts`
- Modify: `src/chess/material.ts` (add `canMate`)
- Test: `tests/chess/timeControl.test.ts`, `tests/play/clock.test.ts`, `tests/play/aiTime.test.ts`, `tests/chess/material.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // timeControl.ts
  export interface TimeControl { initialMs: number; incrementMs: number } // null elsewhere = unlimited
  export type TimeClass = 'bullet'|'blitz'|'rapid'|'classical'|'unlimited'|'unknown';
  export interface Preset { id: string; label: string; cls: 'bullet'|'blitz'|'rapid'|'classical'; tc: TimeControl }
  export const PRESETS: Preset[]; // ids '1+0','2+1','3+0','3+2','5+0','5+3','10+0','10+5','15+10','30+0'
  export function timeClassOf(tag: string | undefined): TimeClass; // PGN TimeControl tag e.g. "300+3", "600", "-"
  export function tcToTag(tc: TimeControl | null): string;          // {300000,3000} -> "300+3"; null -> "-"
  // clock.ts  (pure; `now` injected)
  export interface ClockState { tc: TimeControl; remaining: Record<Color, number>; running: Color | null; since: number | null }
  export function createClock(tc: TimeControl): ClockState;
  export function startClock(s: ClockState, side: Color, now: number): ClockState;
  export function pressClock(s: ClockState, now: number): ClockState; // running side: subtract elapsed, add increment, start the other side
  export function stopClock(s: ClockState, now: number): ClockState;
  export function timeLeft(s: ClockState, side: Color, now: number): number; // >= 0
  export function flaggedSide(s: ClockState, now: number): Color | null;
  export function isLowTime(s: ClockState, side: Color, now: number): boolean; // < 10 s OR < 10% of initial
  export function formatClock(ms: number): string; // "4:59", "0:09.4" under 10 s, "1:02:03" over an hour
  // aiTime.ts
  export function aiThinkBudget(o: { remainingMs: number; incrementMs: number; legalMoves: number; level: LevelNumber }): { movetimeMs: number; minThinkMs: number };
  // material.ts
  export function canMate(fen: string, side: Color): boolean; // false iff side has K only, or K + one N/B
  ```
  `aiThinkBudget`: `movetime = clamp(remaining/30 + inc*0.8, 100, remaining*0.2)`; `legalMoves === 1` → movetime 100; `minThinkMs = movetime * (0.3 + 0.05*level)` capped at movetime (lower levels don't reply instantly; the hook waits until minThink has elapsed before moving).

- [ ] **Step 1: Write failing tests**: `timeClassOf`: `"60"`→bullet, `"120+1"`→bullet (160), `"180+2"`→blitz (260), `"300+3"`→blitz (420), `"600"`→rapid, `"900+10"`→rapid(1300), `"1800"`→classical, `"-"`→unlimited, `undefined`/`"abc"`→unknown. `tcToTag`. Clock: 5+3 clock, start white at t=0, press at t=10 000 → white 293 000, black running; `flags after a long gap without ticks`: black running from t=10 000, `flaggedSide(s, 10_000 + 300_001)` → `'b'` and `timeLeft` → 0. `isLowTime`: 1+0 at 9 s → true; 30+0 at 2:59 → true (< 10%); 30+0 at 3:01 → false. `formatClock(299000)`→`"4:59"`, `formatClock(9400)`→`"0:09.4"`. `aiThinkBudget({remainingMs:300000,incrementMs:3000,legalMoves:30,level:10})` → movetime 12 400; with remaining 2000 → movetime 400 (20% cap); legalMoves 1 → 100. `canMate`: `'4k3/8/8/8/8/8/8/4KN2 w - - 0 1'` white → false; with a pawn → true.
- [ ] **Step 2: Run** the four test files — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — pass.
- [ ] **Step 5: Commit** `feat: time controls, clock model and AI time budget`

### Task 7: Timed play in usePlayGame + engine foreground hold

**Files:**
- Create: `src/engine/foreground.ts`
- Modify: `src/play/usePlayGame.ts`, `src/ui/pages/PlayPage.tsx` (minimal: pass time control; full redesign is Task 8)
- Test: `tests/play/usePlayGame.test.tsx`, `tests/engine/foreground.test.ts`

**Interfaces:**
- Consumes: Task 6 clock/aiTime/timeControl/canMate; `soundForMove`/`playSound` (Task 5).
- Produces:
  ```ts
  // foreground.ts
  export function holdEngine(): () => void;            // ref-counted; returned fn releases once
  export function engineHeld(): boolean;
  export function onEngineHeldChange(cb: (held: boolean) => void): () => void;
  export function useHoldEngine(active?: boolean): void; // holds while mounted && active (default true)
  // usePlayGame
  newGame(color: Color | 'random', level: LevelNumber, tc: TimeControl | null): void;
  // return adds: clock: { white: number; black: number; running: Color | null; low: Record<Color, boolean> } | null,
  //              timeControl: TimeControl | null, lastMove: { from: Square; to: Square } | undefined
  // PlayStatus adds 'timeout'; result for timeout = flagged side loses unless !canMate(fen, other) → '1/2-1/2'
  ```
  Behaviour: White's first move is untimed; the clock starts (Black's side running) when White's first move is made. Each move presses the clock. A 100 ms interval re-renders while a clock runs and checks `flaggedSide`; on flag: stop, status `timeout`, save game, play `end`. AI move: `engine.analyse/bestMove` with `{depth: level depth, movetime: budget.movetimeMs}`; then wait until `minThinkMs` has elapsed; if the engine's clock flags while thinking, abort and end the game. Undo is disabled in timed games. Saved PGN gets `TimeControl` = `tcToTag(tc)` and a `[%clk h:mm:ss]` comment after every move (remaining time after that move). Sounds on every move (`soundForMove`), `start` on new game, `end`/`checkmate` at game end, `lowtime` once per side when it first becomes low. PlayPage calls `useHoldEngine()`.

- [ ] **Step 1: Write failing tests** (fake timers + FakeEngine): `foreground`: two holds → held; release one → still held; release both → not held; listener called on each transition. `usePlayGame`: 1+0, user White; user plays e4, engine replies, then advance 61 s of fake time → status `timeout`, result `0-1`. Export `timeoutResult(fen: string, flagged: Color): string` from usePlayGame and test it directly: K+N vs K, white flagged, black has only K+N → `'1/2-1/2'`; black has a rook → `'0-1'`. Saved PGN contains `[TimeControl "60"]` and `%clk`. Undo disabled (`undo()` no-op) when timed.
- [ ] **Step 2: Run** `npx vitest run tests/play tests/engine/foreground.test.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — pass.
- [ ] **Step 5: Commit** `feat: timed games vs the AI with realistic thinking time`

### Task 8: Play page redesign

**Files:** Modify `src/ui/pages/PlayPage.tsx`; Create `src/ui/play/{PlayerBar,GameSetup,PlayMoveList}.tsx`; Test `tests/ui/PlayPage.test.tsx`

**Interfaces:** Consumes `usePlayGame` (Task 7), `PRESETS`, `formatClock`, kit components. Layout: board as hero (max square that fits), `PlayerBar` above (opponent: "Stockfish · Level N", clock) and below (user: "You", clock); low clock turns red and pulses; running clock is highlighted. Right column: `GameSetup` (time-control grid grouped Bullet/Blitz/Rapid/Classical + Custom minutes/increment + Unlimited; colour White/Random/Black; level slider with a strength hint), then during a game: move list (pairs, auto-scroll to latest), buttons Resign (confirm dialog), Undo (untimed only), Flip (F key), Copy PGN, mute toggle. Game-over dialog: result headline, reason (checkmate/timeout/resign/stalemate/draw), "Review this game", "New game". Below 768 px: board full width, bars attached, panel stacked under.

- [ ] **Step 1: Update/write failing tests**: choosing "3+2" then New game shows two clocks reading `3:00`; Undo button absent in a timed game, present in Unlimited; game-over dialog shows "Review this game" after resign (confirm). Keep existing behaviour tests passing (adapt selectors to roles/labels).
- [ ] **Step 2: Run** `npx vitest run tests/ui/PlayPage.test.tsx` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`; preview: play a 1+0 game to a flag, screenshot.
- [ ] **Step 5: Commit** `feat: redesigned Play page with clocks and game setup`

### Task 9: Import upgrades and Library redesign

**Files:**
- Modify: `src/import/fetchers.ts`, `src/import/pgn.ts`, `src/ui/components/ImportPanel.tsx`, `src/ui/pages/LibraryPage.tsx`
- Test: `tests/import/fetchers.test.ts`, `tests/import/pgn.test.ts`, `tests/ui/LibraryPage.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  // pgn.ts — ImportedGame gains optional fields (old records stay valid)
  termination?: string;                       // PGN Termination tag
  siteAccuracy?: { white: number; black: number }; // Chess.com's own figures
  export type EndReason = 'checkmate'|'resignation'|'timeout'|'stalemate'|'repetition'|'agreement'|'insufficient'|'fifty-move'|'abandoned'|'other';
  export function endReason(g: ImportedGame): EndReason; // last SAN '#' → checkmate; else Termination text regex
  // fetchers.ts
  export interface FetchedGame { pgn: string; siteAccuracy?: { white: number; black: number } }
  export function fetchChessComGames(username: string, o: { months: number; maxGames: number }, fetchFn?: typeof fetch): Promise<FetchedGame[]>;
  export function fetchLichessPgn(username: string, max?: number, fetchFn?: typeof fetch): Promise<string>; // max default 100
  ```
  `fetchChessComPgn` is removed; ImportPanel uses `fetchChessComGames` with `settings.chesscomFetch`, parses each, attaches `siteAccuracy` from the archive JSON `accuracies`. Library: card/table list with result chip (W/L/D coloured from the user's side), opponent + rating, time-class badge, date, accuracy if analysed, opening name if known (Task 13 fills names later; leave a slot), search box + filters (site, result, time class), EmptyState with "Import games" action. Import panel in a Dialog with tabs Username / Paste / File; toasts for results.

- [ ] **Step 1: Write failing tests**: `fetchChessComGames` with `{months:1,maxGames:2}` reads only the newest archive and returns 2 newest games with `siteAccuracy` mapped; `endReason`: `Termination "alice won on time"`→timeout, `"Time forfeit"`→timeout, `"bob won by resignation"`→resignation, `"Game drawn by repetition"`→repetition, `"Game drawn by agreement"`→agreement, last SAN `Qh7#`→checkmate. Library: empty store shows EmptyState "Import games"; filter by result "Wins" hides losses.
- [ ] **Step 2: Run** those files — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — pass.
- [ ] **Step 5: Commit** `feat: richer imports and redesigned Library`

### Task 10: Settings page redesign

**Files:** Modify `src/ui/pages/SettingsPage.tsx`; Test `tests/ui/SettingsPage.test.tsx`

**Interfaces:** Consumes `useSettings`, `BOARD_THEMES`, `PIECE_SETS`, `pieceUrl`, `playSound`. Sections (Cards): **Accounts** — primary Lichess and Chess.com usernames, plus "Also played as" (comma-separated, stored as the rest of the list); **Board** — theme swatches and piece-set previews (click to select, live mini board preview), legal-move hints switch; **Sound** — volume slider, mute switch, "Test" button (plays `move` then `checkmate`); **Analysis** — depth (Fast 12 / Normal 16 / Deep 20), show both sides, background analysis switch; **Imports** — Chess.com months and max games. All changes save immediately (toast "Saved" debounced).

- [ ] **Step 1: Update/write failing tests**: typing `alice` as Chess.com username and `old_alice, alice2` in "Also played as" persists `usernames.chesscom = ['alice','old_alice','alice2']`; selecting "Brown" theme persists `boardTheme:'brown'`; existing labelled-control tests keep passing.
- [ ] **Step 2: Run** `npx vitest run tests/ui/SettingsPage.test.tsx` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — pass.
- [ ] **Step 5: Commit** `feat: redesigned Settings with board, sound and account options`

### Task 11: Review page redesign, shared explainer, any-depth analysis

**Files:**
- Create: `src/analysis/explainerFor.ts`
- Modify: `src/storage/db.ts`, `src/ui/pages/ReviewPage.tsx`, `src/ui/components/{MoveList,EvalGraph,ExplanationPanel,AnalysisBoard}.tsx`
- Test: `tests/storage/db.test.ts`, `tests/ui/ReviewPage.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  export function explainerFor(userColor: Color | null): NonNullable<AnalyzeOptions['explainer']>; // exactly ReviewPage's current lambda
  // db.ts
  export function getBestAnalysis(gameId: string): Promise<GameAnalysis | undefined>; // current-version only; complete beats partial, then higher depth
  export function listAnalysedGameIds(): Promise<Set<string>>; // ids with a complete current-version analysis at any depth
  ```
  Review opens with `getBestAnalysis` (so background depth-12 results show instantly) and labels the depth used ("Analysed at depth 12 · Re-run deeper"). Re-run uses `settings.depth`. ReviewPage calls `useHoldEngine()`. Redesign: board with eval bar beside it, player bars, move list with label icons/colours, eval graph clickable, explanation card with motif badge, accuracy + counts summary per side at top, keyboard ←/→/Home/End and F (flip). Sounds on step (Task 5 wiring kept).

- [ ] **Step 1: Write failing tests**: `getBestAnalysis` prefers complete depth 12 over partial depth 20, and complete 16 over complete 12; ignores old-version records. Review shows a stored depth-12 analysis without starting the engine (FakeEngine `calls.length === 0`) while settings depth is 16.
- [ ] **Step 2: Run** `npx vitest run tests/storage/db.test.ts tests/ui/ReviewPage.test.tsx` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — pass.
- [ ] **Step 5: Commit** `feat: redesigned Review using the best stored analysis`

### Task 12: Background analyzer

**Files:**
- Create: `src/analysis/backgroundAnalyzer.ts`, `src/ui/shell/AnalysisStatus.tsx`
- Modify: `src/App.tsx` (start analyzer once; pass status to AppShell), `src/engine/sharedEngine.ts` if needed
- Test: `tests/analysis/backgroundAnalyzer.test.ts`

**Interfaces:**
- Consumes: `holdEngine`/`engineHeld`/`onEngineHeldChange` (Task 7), `explainerFor`, `listAnalysedGameIds`, `saveAnalysis`, `listGames`, `userColor`, `analyzeGame`.
- Produces:
  ```ts
  export const BACKGROUND_DEPTH = 12;
  export interface AnalyzerStatus { state: 'idle'|'running'|'waiting'|'paused'|'done'|'error'; done: number; total: number; error?: string }
  export interface BackgroundAnalyzer {
    start(): void; pause(): void; resume(): void; refresh(): void; // refresh = rescan after imports
    status(): AnalyzerStatus; subscribe(cb: (s: AnalyzerStatus) => void): () => void; dispose(): void;
  }
  export function createBackgroundAnalyzer(deps: {
    engine: () => Engine; listGames: () => Promise<ImportedGame[]>;
    analysedIds: () => Promise<Set<string>>; save: (a: GameAnalysis) => Promise<void>;
    names: () => UsernameLists; enabled: () => boolean;
  }): BackgroundAnalyzer;
  export function useBackgroundAnalyzer(): AnalyzerStatus & { pause(): void; resume(): void; refresh(): void };
  ```
  Order: newest games first, skipping already-analysed ids. While `engineHeld()` → state `waiting`, abort the current search (AbortController), discard its partial, retry that game after release. Engine error → state `error` with message, stop. `enabled() === false` → `paused`. Saves complete analyses only. `refresh()` is called after imports and after Review saves. `AnalysisStatus` in the shell footer: "Analysing 12 / 48" with a progress bar and pause/resume; hidden when nothing to do.

- [ ] **Step 1: Write failing tests** (FakeEngine with fixtures, fake games): analyses 2 unanalysed games newest-first and saves 2 complete analyses at depth 12; skips analysed ids; `aborts on hold and redoes the game later` — hold during first game → state `waiting`, no save for it; release → it is redone and saved complete; `pause()` stops before the next game; disabled → `paused`.
- [ ] **Step 2: Run** `npx vitest run tests/analysis/backgroundAnalyzer.test.ts` — FAIL.
- [ ] **Step 3: Implement**; call `refresh()` from ImportPanel after a successful import.
- [ ] **Step 4: Run** `npm test` — pass. Preview: import games, watch the indicator; open Play → indicator says waiting.
- [ ] **Step 5: Commit** `feat: background analysis of every imported game`

### Task 13: Opening names

**Files:**
- Create: `scripts/build-openings.mjs` (downloads `https://raw.githubusercontent.com/lichess-org/chess-openings/master/{a,b,c,d,e}.tsv`, replays each `pgn` column with chess.js, writes `src/openings/openings.json` as `{ [epd: string]: [eco: string, name: string] }`; output committed), `src/openings/openings.json`, `src/openings/lookup.ts`
- Modify: `CREDITS.md`, `src/ui/pages/LibraryPage.tsx` (show names), `src/ui/pages/ReviewPage.tsx` (show name in header)
- Test: `tests/openings/lookup.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Opening { eco: string; name: string }
  export type OpeningIndex = Record<string, [string, string]>;
  export function loadOpenings(): Promise<OpeningIndex>;  // dynamic import of the JSON (own chunk), memoised
  export function epdOf(fen: string): string;              // first 4 FEN fields
  export function openingFor(index: OpeningIndex, sanMoves: string[]): Opening | null; // deepest matching position
  ```
- [ ] **Step 1: Write failing tests** with a small inline index: `['e4','e5','Nf3','Nc6','Bb5','a6']` → the entry for the position after `Bb5` when `a6` has no entry ("Ruy Lopez" stub); no match → null; transposition (`Nf3 Nc6 e4 e5`) finds the same EPD as `e4 e5 Nf3 Nc6`.
- [ ] **Step 2: Run** `npx vitest run tests/openings/lookup.test.ts` — FAIL.
- [ ] **Step 3: Run `node scripts/build-openings.mjs`**; check the JSON has > 3000 entries and that the build's main chunk did not grow by it (separate chunk).
- [ ] **Step 4: Implement** lookup and UI use.
- [ ] **Step 5: Run** `npm test && npm run build` — pass.
- [ ] **Step 6: Commit** `feat: opening names from the CC0 lichess openings list`

### Task 14: Public profiles and rating history

**Files:**
- Create: `src/import/profiles.ts`, `src/storage/profileCache.ts`
- Test: `tests/import/profiles.test.ts`, `tests/storage/profileCache.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type RatedClass = 'bullet'|'blitz'|'rapid'|'classical'|'daily'|'puzzle';
  export interface SiteProfile {
    site: 'lichess'|'chess.com'; username: string; url: string; avatarUrl?: string; country?: string;
    ratings: { cls: RatedClass; rating: number; best?: number; games: number; provisional?: boolean }[];
    record?: { win: number; loss: number; draw: number }; fetchedAt: number;
  }
  export interface RatingPoint { date: string /* YYYY-MM-DD */; rating: number }
  export type RatingHistory = Partial<Record<RatedClass, RatingPoint[]>>;
  export function parseLichessUser(json: unknown, now: number): SiteProfile;
  export function parseLichessHistory(json: unknown): RatingHistory; // points [y, m (0-based), d, rating]
  export function parseChessComProfile(player: unknown, stats: unknown, now: number): SiteProfile;
  export function fetchLichessProfile(u: string, fetchFn?: typeof fetch): Promise<{ profile: SiteProfile; history: RatingHistory }>;
  export function fetchChessComProfile(u: string, fetchFn?: typeof fetch): Promise<SiteProfile>;
  // profileCache.ts (idb keys `profile:{site}:{lowercased username}`)
  export interface CachedProfile { profile: SiteProfile; history?: RatingHistory }
  export function getCachedProfile(site: SiteProfile['site'], u: string): Promise<CachedProfile | undefined>;
  export function saveCachedProfile(c: CachedProfile): Promise<void>;
  export const PROFILE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
  export function loadProfile(site, u, fetcher, now?): Promise<{ data?: CachedProfile; error?: FetchError; stale: boolean }>;
  // returns cache immediately-valid if fresh; else fetches; on fetch error returns cached data + error
  ```
  Lichess: `GET /api/user/{u}` (perfs bullet/blitz/rapid/classical/correspondence→daily/puzzle: rating, games, prov), `GET /api/user/{u}/rating-history`. Chess.com: `GET /pub/player/{u}` (avatar, country URL → last path segment as code, url) and `/stats` (`chess_bullet|blitz|rapid|daily`: `last.rating`, `best.rating`, `record`; `tactics.highest.rating`→puzzle). Requests sequential; reuse `FetchError` mapping from fetchers.ts (export `request`/`readJson` for reuse).

- [ ] **Step 1: Write failing tests** with recorded-shape JSON fixtures (invented user): Lichess history point `[2025, 0, 15, 1500]` → `{date:'2025-01-15', rating:1500}`; perfs mapped incl. `prov:true`; Chess.com stats mapped; country `https://api.chess.com/pub/country/PK` → `'PK'`. Cache: `keeps cached profile on network error` — stale cache + fetch rejects → returns data + error, `stale:true`; fresh cache → no fetch call.
- [ ] **Step 2: Run** both files — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — pass.
- [ ] **Step 5: Commit** `feat: public Lichess and Chess.com profiles with local cache`

### Task 15: Analytics engine (pure)

**Files:**
- Create: `src/analytics/facts.ts`, `src/analytics/summaries.ts`
- Test: `tests/analytics/facts.test.ts`, `tests/analytics/summaries.test.ts`

**Interfaces:**
- Consumes: `ImportedGame`, `GameAnalysis`, `userColor`, `timeClassOf`, `endReason`, `openingFor`, `UsernameLists`.
- Produces:
  ```ts
  export type Phase = 'opening'|'middlegame'|'endgame';
  export function phaseOf(fenBefore: string): Phase; // opening if fullmove <= 10; endgame if total non-pawn, non-king material (both sides, PIECE_VALUE) <= 13; else middlegame
  export interface GameFacts {
    id: string; site: ImportedGame['site']; date: string | null /* YYYY-MM-DD */; timeClass: TimeClass;
    side: Color | null; outcome: 'win'|'loss'|'draw'|null; userElo?: number; oppElo?: number; opponent: string;
    vsComputer: boolean; opening: Opening | null; end: EndReason;
    analysed: boolean; accuracy?: number; siteAccuracy?: number;
    labels?: Record<MoveLabel, number>;                       // user's moves only
    errorsByPhase?: Record<Phase, { inaccuracy: number; mistake: number; blunder: number }>;
    motifs?: Partial<Record<Motif, number>>;                  // user's inaccuracy-or-worse moves with an explanation
    examples?: { motif: Motif; ply: number }[];               // up to 3 per game
  }
  export function gameFacts(g: ImportedGame, a: GameAnalysis | undefined, names: UsernameLists, openings: OpeningIndex | null): GameFacts;
  export interface Filter { site?: 'lichess'|'chess.com'; timeClass?: TimeClass; from?: string; to?: string; includeComputer: boolean }
  export function applyFilter(f: GameFacts[], flt: Filter): GameFacts[];
  export interface Summary {
    total: number; unknownSide: number; analysed: number;
    results: { win: number; loss: number; draw: number };
    byTimeClass: Record<string, { win: number; loss: number; draw: number }>;
    byColor: Record<Color, { win: number; loss: number; draw: number }>;
    byOppRating: { band: string /* '<-200','-200..-100','-100..0','0..100','100..200','>200' relative */; win: number; loss: number; draw: number }[];
    streaks: { current: { kind: 'win'|'loss'|'draw'; length: number } | null; bestWin: number };
    endings: Record<EndReason, number>;
    accuracyTrend: { date: string; accuracy: number; id: string }[];   // analysed games, oldest first
    openings: { side: Color; eco: string; name: string; games: number; win: number; draw: number; loss: number; avgAccuracy?: number }[]; // sorted by games desc
    mistakes: { perGame: { inaccuracy: number; mistake: number; blunder: number }; byPhase: Record<Phase, { inaccuracy: number; mistake: number; blunder: number }>; motifs: { motif: Motif; count: number; examples: { gameId: string; ply: number }[] }[] };
  }
  export function summarize(facts: GameFacts[]): Summary;
  ```
  `vsComputer`: `source === 'play'`, or opponent name matches `/stockfish|computer|bot|AI level/i`. Outcome from `result` and `side`; `null` if side unknown or result `*`/`?`. Per-side stats (results, byColor, openings, mistakes, accuracy) use only facts with `side !== null`; `unknownSide` counts the rest. Streaks over games sorted by date (ties by id). Opening grouping key: name truncated at the first `:` (family) — keeps the table readable.

- [ ] **Step 1: Write failing tests**: `phaseOf` start → opening; `'8/5k2/8/8/8/8/5K2/3R4 w - - 0 40'` → endgame; full middlegame FEN at move 20 → middlegame. `gameFacts`: a chess.com game won by `alice` as Black with `Termination "alice won on time"` → outcome win, side 'b', end timeout, timeClass from `"180+2"` blitz; play game vs `Stockfish level 5` → vsComputer. `summarize`: `excludes unknown-side games and counts them` (3 facts, 1 unknown → results total 2, unknownSide 1); streak of last 3 wins → current `{kind:'win',length:3}`; opening family grouping merges "Sicilian Defense: Najdorf" and "Sicilian Defense: Dragon"; `applyFilter` with `includeComputer:false` drops vsComputer.
- [ ] **Step 2: Run** both files — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — pass.
- [ ] **Step 5: Commit** `feat: analytics facts and summaries`

### Task 16: Account page

**Files:**
- Modify: `src/ui/pages/AccountPage.tsx`
- Create: `src/ui/account/{ProfileCard,RatingChart,AccuracyChart,ResultsPanel,OpeningsTable,MistakesPanel,FilterBar}.tsx`, `src/ui/charts/{LineChart,BarChart}.tsx` (hand-rolled SVG; read the `dataviz` skill before writing chart code), `src/analytics/useAccountData.ts`
- Test: `tests/ui/AccountPage.test.tsx`

**Interfaces:**
- Consumes: Tasks 13–15, `useSettings`, `listGames`, `getBestAnalysis`, `useBackgroundAnalyzer`.
- Produces: `useAccountData(filter: Filter): { facts: GameFacts[]; summary: Summary; loading: boolean }`.
  Layout top→bottom: Profile cards (Lichess, Chess.com: avatar, flag, current/best per class, last updated, Refresh button; inline error state); Rating chart (tabs per class; Lichess real history, Chess.com derived from imported games' user Elo, captioned "from your N imported games"); FilterBar (site, time class, date range: 30d/90d/1y/all, include games vs computer); Results (W/D/L bar, by time class, by colour, by opponent rating band, streaks, endings); Accuracy trend line (caption "from N analysed games"; Chess.com accuracy as a second series where present, labelled "Chess.com"); Openings table (as White / as Black tabs; click → Library filtered to that opening); Mistakes (per-game averages, by phase bars, motif list with "See example" → Review at that ply). Every section has an empty state (no usernames → link to Settings; no games → Import; nothing analysed yet → shows analyzer progress). Review navigation supports an initial ply: `Page` review gains optional `ply?: number`.

- [ ] **Step 1: Write failing tests** (fake-indexeddb seeded with 3 games + 1 analysis, fetch stubbed): shows the caption "from 1 analysed game" (singular/plural correct); results show 2 wins 1 loss; `shows profile error inline` when the profile fetch 404s (text "No Lichess user named"), rest of page still renders; no usernames → empty state linking to Settings.
- [ ] **Step 2: Run** `npx vitest run tests/ui/AccountPage.test.tsx` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test && npm run build`; preview with real usernames entered by hand in Settings (not committed), screenshot the Account page.
- [ ] **Step 5: Commit** `feat: Account page with profiles, ratings and analytics`

### Task 17: First-run welcome, polish pass, docs, deploy

**Files:**
- Create: `src/ui/shell/Welcome.tsx`
- Modify: `src/App.tsx`, pages as needed for skeletons/empty states, `README.md`, `CREDITS.md`
- Test: `tests/ui/Welcome.test.tsx`

**Interfaces:** Welcome dialog shows when `!settings.onboarded`: short intro, optional Lichess/Chess.com usernames, "Import my recent games" (runs the fetches, then `refresh()` the analyzer), "Skip". Either path sets `onboarded:true`. Polish checklist: loading skeletons on Library/Account/Review; every empty state has an action; focus rings visible; keyboard shortcuts listed in a "?" dialog; reduced-motion respected; no layout break at 375 px width; document title per page ("Play · Chess Trainer").

- [ ] **Step 1: Write failing tests**: fresh settings → welcome visible; "Skip" → hidden and `onboarded` true persisted; entering a Lichess name + Import calls the fetcher with that name (stub).
- [ ] **Step 2: Run** `npx vitest run tests/ui/Welcome.test.tsx` — FAIL.
- [ ] **Step 3: Implement** Welcome and the polish checklist; update README (features, credits link).
- [ ] **Step 4: Run** `npm test && npm run build` — pass. Preview at 1280 px and 375 px: screenshot Play, Library, Review, Account, Settings.
- [ ] **Step 5: Commit** `feat: first-run welcome and polish pass`
- [ ] **Step 6:** After the final branch review and merge to main, push; confirm the Pages deploy run succeeds and https://amm-04.github.io/chess-trainer/ loads with no console errors.
