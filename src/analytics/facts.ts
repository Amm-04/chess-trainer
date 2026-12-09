import type { Color, GameAnalysis, MoveLabel } from '../analysis/types';
import { PIECE_VALUE } from '../chess/material';
import { timeClassOf, type TimeClass } from '../chess/timeControl';
import type { Motif } from '../explain/types';
import { endReason, userColor, type EndReason, type ImportedGame } from '../import/pgn';
import { openingFor, type Opening, type OpeningIndex } from '../openings/lookup';
import type { UsernameLists } from '../storage/settings';

export type Phase = 'opening' | 'middlegame' | 'endgame';
export type ErrorCounts = { inaccuracy: number; mistake: number; blunder: number };
type ErrorLabel = keyof ErrorCounts;

export interface GameFacts {
  id: string; site: ImportedGame['site']; date: string | null /* YYYY-MM-DD */; timeClass: TimeClass;
  side: Color | null; outcome: 'win' | 'loss' | 'draw' | null; userElo?: number; oppElo?: number; opponent: string;
  vsComputer: boolean; opening: Opening | null; end: EndReason;
  /** A coached training game: retries replaced its mistakes, so it never counts in the stats. */
  training?: true;
  /** A complete analysis of this game exists (partial analyses are ignored) and,
   *  with the side known, the user made at least one move in it. */
  analysed: boolean;
  /** The user's accuracy from our analysis; only with a known side and a complete analysis. */
  accuracy?: number;
  /** Chess.com's accuracy for the user's side, when it reviewed the game. */
  siteAccuracy?: number;
  labels?: Record<MoveLabel, number>;                       // user's moves only
  errorsByPhase?: Record<Phase, ErrorCounts>;
  motifs?: Partial<Record<Motif, number>>;                  // user's inaccuracy-or-worse moves with an explanation
  examples?: { motif: Motif; ply: number }[];               // up to 3 per game
}

const ENDGAME_MATERIAL = 13;
const OPENING_LAST_MOVE = 10;
const MAX_EXAMPLES = 3;
/** 'bot' only as a standalone token: 'maia_bot' and 'my-bot' match, 'Talbot' does not. */
const COMPUTER_NAME = /stockfish|computer|AI level|(?:^|[^a-z0-9])bot(?:[^a-z0-9]|$)/i;
const SEVERITY: Record<ErrorLabel, number> = { blunder: 0, mistake: 1, inaccuracy: 2 };

/** Opening through move 10; endgame once both sides' pieces (no pawns, no kings) total 13 or less. */
export function phaseOf(fenBefore: string): Phase {
  const [placement = '', , , , , fullmove = '1'] = fenBefore.trim().split(/\s+/);
  if (Number(fullmove) <= OPENING_LAST_MOVE) return 'opening';
  let material = 0;
  for (const ch of placement.toLowerCase()) {
    if (ch === 'n' || ch === 'b' || ch === 'r' || ch === 'q') material += PIECE_VALUE[ch];
  }
  return material <= ENDGAME_MATERIAL ? 'endgame' : 'middlegame';
}

function isoDate(date: string): string | null {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(date.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function elo(tag: string | undefined): number | undefined {
  if (tag === undefined || !/^\d+$/.test(tag.trim())) return undefined;
  return Number(tag.trim());
}

function outcomeOf(result: string, side: Color | null): GameFacts['outcome'] {
  if (side === null) return null;
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return side === 'w' ? 'win' : 'loss';
  if (result === '0-1') return side === 'b' ? 'win' : 'loss';
  return null;
}

const isError = (l: MoveLabel): l is ErrorLabel => l === 'inaccuracy' || l === 'mistake' || l === 'blunder';
const zeroErrors = (): ErrorCounts => ({ inaccuracy: 0, mistake: 0, blunder: 0 });

function moveStats(a: GameAnalysis, side: Color): Pick<GameFacts, 'labels' | 'errorsByPhase' | 'motifs' | 'examples'> {
  const labels: Record<MoveLabel, number> = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  const errorsByPhase: Record<Phase, ErrorCounts> = { opening: zeroErrors(), middlegame: zeroErrors(), endgame: zeroErrors() };
  const motifs: Partial<Record<Motif, number>> = {};
  const explained: { motif: Motif; ply: number; label: ErrorLabel }[] = [];
  for (const m of a.moves) {
    if (m.color !== side) continue;
    labels[m.label]++;
    if (!isError(m.label)) continue;
    errorsByPhase[phaseOf(m.fenBefore)][m.label]++;
    if (m.explanation) {
      motifs[m.explanation.motif] = (motifs[m.explanation.motif] ?? 0) + 1;
      explained.push({ motif: m.explanation.motif, ply: m.ply, label: m.label });
    }
  }
  // the worst errors make the best examples; earlier first within a severity
  const examples = explained
    .sort((x, y) => SEVERITY[x.label] - SEVERITY[y.label] || x.ply - y.ply)
    .slice(0, MAX_EXAMPLES)
    .map(({ motif, ply }) => ({ motif, ply }));
  return { labels, errorsByPhase, motifs, examples };
}

/** A training game played here (its PGN Event says so). */
export function isTraining(g: ImportedGame): boolean {
  return g.source === 'play' && /^\[Event "Training game"\]$/m.test(g.pgn);
}

/** A game against an engine: played here, or the opponent's name looks like one. With the side unknown either player could be the opponent. */
export function isVsComputer(g: ImportedGame, side: Color | null): boolean {
  if (g.source === 'play') return true;
  if (side !== null) return COMPUTER_NAME.test(side === 'w' ? g.black : g.white);
  return COMPUTER_NAME.test(g.white) || COMPUTER_NAME.test(g.black);
}

export function gameFacts(
  g: ImportedGame, a: GameAnalysis | undefined, names: UsernameLists, openings: OpeningIndex | null,
): GameFacts {
  const side = userColor(g, names);
  const opponent = side === 'w' ? g.black : side === 'b' ? g.white : '';
  const vsComputer = isVsComputer(g, side);
  // with no user moves there is nothing to measure (e.g. the opponent resigned before the user's first move)
  const analysed = a?.complete === true && (side === null || a.moves.some(m => m.color === side));
  const facts: GameFacts = {
    id: g.id, site: g.site, date: isoDate(g.date), timeClass: timeClassOf(g.timeControl),
    side, outcome: outcomeOf(g.result, side), opponent, vsComputer,
    opening: openings ? openingFor(openings, g.sanMoves) : null, end: endReason(g), analysed,
  };
  if (isTraining(g)) facts.training = true;
  if (side === null) return facts;
  const [mine, theirs] = side === 'w' ? [g.whiteElo, g.blackElo] : [g.blackElo, g.whiteElo];
  const userElo = elo(mine), oppElo = elo(theirs);
  if (userElo !== undefined) facts.userElo = userElo;
  if (oppElo !== undefined) facts.oppElo = oppElo;
  if (g.siteAccuracy) facts.siteAccuracy = side === 'w' ? g.siteAccuracy.white : g.siteAccuracy.black;
  if (analysed && a) {
    facts.accuracy = a.accuracy[side];
    Object.assign(facts, moveStats(a, side));
  }
  return facts;
}
