import type { Color } from '../analysis/types';
import type { TimeClass } from '../chess/timeControl';
import type { Motif } from '../explain/types';
import type { EndReason } from '../import/pgn';
import type { ErrorCounts, GameFacts, Phase } from './facts';

export interface Filter { site?: 'lichess' | 'chess.com'; timeClass?: TimeClass; from?: string; to?: string; includeComputer: boolean }

type Record3 = { win: number; loss: number; draw: number };
export interface OpeningRow {
  side: Color; eco: string; name: string; games: number;
  win: number; draw: number; loss: number; undecided: number; analysed: number; avgAccuracy?: number;
}

export interface Summary {
  total: number; unknownSide: number;
  /** Games with a known side and a complete analysis: the coverage of accuracy and mistake stats. */
  analysed: number;
  results: Record3;
  /** Known-side games without a result ('*' or '?'): win + draw + loss + undecided + unknownSide === total. */
  undecided: number;
  byTimeClass: Record<string, Record3>;
  byColor: Record<Color, Record3>;
  byOppRating: ({ band: string } & Record3)[];
  streaks: { current: { kind: 'win' | 'loss' | 'draw'; length: number } | null; bestWin: number };
  endings: Record<EndReason, number>;
  accuracyTrend: { date: string; accuracy: number; id: string }[];   // analysed games, oldest first
  /** games = win + draw + loss + undecided; avgAccuracy is over `analysed` of them. Sorted by games desc. */
  openings: OpeningRow[];
  mistakes: { perGame: ErrorCounts; byPhase: Record<Phase, ErrorCounts>; motifs: { motif: Motif; count: number; examples: { gameId: string; ply: number }[] }[] };
}

/** Undated games never fall inside a date range. */
export function applyFilter(f: GameFacts[], flt: Filter): GameFacts[] {
  return f.filter(x =>
    !x.training
    && (flt.includeComputer || !x.vsComputer)
    && (flt.site === undefined || x.site === flt.site)
    && (flt.timeClass === undefined || x.timeClass === flt.timeClass)
    && (flt.from === undefined || (x.date !== null && x.date >= flt.from))
    && (flt.to === undefined || (x.date !== null && x.date <= flt.to)));
}

/** Opponent Elo minus user Elo. The outer bands are strict, so ±200 fall in the inner ones. */
const BANDS: { band: string; test: (d: number) => boolean }[] = [
  { band: '<-200', test: d => d < -200 },
  { band: '-200..-100', test: d => d >= -200 && d < -100 },
  { band: '-100..0', test: d => d >= -100 && d < 0 },
  { band: '0..100', test: d => d >= 0 && d < 100 },
  { band: '100..200', test: d => d >= 100 && d <= 200 },
  { band: '>200', test: d => d > 200 },
];

const END_REASONS: EndReason[] = [
  'checkmate', 'resignation', 'timeout', 'stalemate', 'repetition',
  'agreement', 'insufficient', 'fifty-move', 'abandoned', 'other',
];

const zero3 = (): Record3 => ({ win: 0, loss: 0, draw: 0 });
const zeroErrors = (): ErrorCounts => ({ inaccuracy: 0, mistake: 0, blunder: 0 });

/** By date ascending (undated last), ties by id. */
function chronological(a: GameFacts, b: GameFacts): number {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date < b.date ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Undated games are left out: their place in the sequence is unknown. */
function streaks(decided: GameFacts[]): Summary['streaks'] {
  let current = null as Summary['streaks']['current'];
  let bestWin = 0;
  for (const f of decided.filter(x => x.date !== null).sort(chronological)) {
    const kind = f.outcome!;
    current = current?.kind === kind ? { kind, length: current.length + 1 } : { kind, length: 1 };
    if (kind === 'win') bestWin = Math.max(bestWin, current.length);
  }
  return { current, bestWin };
}

const MAX_MOTIF_EXAMPLES = 5;

/** Most recent first (undated last), ties by id. */
function newestFirst(a: GameFacts, b: GameFacts): number {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date > b.date ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

const family = (name: string) => name.split(':')[0].trim();

function openings(mine: GameFacts[]): OpeningRow[] {
  const groups = new Map<string, OpeningRow & { accSum: number }>();
  for (const f of mine) {
    if (!f.opening) continue;
    const name = family(f.opening.name);
    const key = `${f.side}|${name}`;
    let g = groups.get(key);
    if (!g) {
      g = { side: f.side!, eco: f.opening.eco, name, games: 0, win: 0, draw: 0, loss: 0, undecided: 0, analysed: 0, accSum: 0 };
      groups.set(key, g);
    }
    if (f.opening.eco < g.eco) g.eco = f.opening.eco; // the family's lowest code
    g.games++;
    if (f.outcome) g[f.outcome]++;
    else g.undecided++;
    if (f.accuracy !== undefined) { g.accSum += f.accuracy; g.analysed++; }
  }
  return [...groups.values()]
    .map(({ accSum, ...row }) => (row.analysed > 0 ? { ...row, avgAccuracy: accSum / row.analysed } : row))
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name) || a.side.localeCompare(b.side));
}

function mistakes(analysed: GameFacts[]): Summary['mistakes'] {
  const totals = zeroErrors();
  const byPhase: Record<Phase, ErrorCounts> = { opening: zeroErrors(), middlegame: zeroErrors(), endgame: zeroErrors() };
  const motifs = new Map<Motif, { motif: Motif; count: number; examples: { gameId: string; ply: number }[] }>();
  const motifRow = (motif: Motif) => {
    let row = motifs.get(motif);
    if (!row) { row = { motif, count: 0, examples: [] }; motifs.set(motif, row); }
    return row;
  };
  for (const f of [...analysed].sort(newestFirst)) {
    for (const phase of Object.keys(byPhase) as Phase[]) {
      for (const label of Object.keys(totals) as (keyof ErrorCounts)[]) {
        const n = f.errorsByPhase?.[phase][label] ?? 0;
        byPhase[phase][label] += n;
        totals[label] += n;
      }
    }
    for (const [motif, count] of Object.entries(f.motifs ?? {}) as [Motif, number][]) motifRow(motif).count += count;
    for (const ex of f.examples ?? []) {
      const row = motifRow(ex.motif);
      if (row.examples.length < MAX_MOTIF_EXAMPLES) row.examples.push({ gameId: f.id, ply: ex.ply });
    }
  }
  const n = analysed.length;
  const perGame: ErrorCounts = n === 0 ? zeroErrors()
    : { inaccuracy: totals.inaccuracy / n, mistake: totals.mistake / n, blunder: totals.blunder / n };
  return {
    perGame, byPhase,
    motifs: [...motifs.values()].sort((a, b) => b.count - a.count || a.motif.localeCompare(b.motif)),
  };
}

export function summarize(facts: GameFacts[]): Summary {
  const mine = facts.filter(f => f.side !== null);
  const decided = mine.filter(f => f.outcome !== null);
  const analysed = mine.filter(f => f.analysed);

  const results = zero3();
  const byTimeClass: Record<string, Record3> = {};
  const byColor: Record<Color, Record3> = { w: zero3(), b: zero3() };
  const byOppRating = BANDS.map(b => ({ band: b.band, ...zero3() }));
  for (const f of decided) {
    const o = f.outcome!;
    results[o]++;
    (byTimeClass[f.timeClass] ??= zero3())[o]++;
    byColor[f.side!][o]++;
    if (f.userElo !== undefined && f.oppElo !== undefined) {
      const i = BANDS.findIndex(b => b.test(f.oppElo! - f.userElo!));
      byOppRating[i][o]++;
    }
  }

  const endings = Object.fromEntries(END_REASONS.map(r => [r, 0])) as Record<EndReason, number>;
  for (const f of facts) endings[f.end]++;

  const accuracyTrend = analysed
    .filter(f => f.date !== null && f.accuracy !== undefined)
    .sort(chronological)
    .map(f => ({ date: f.date!, accuracy: f.accuracy!, id: f.id }));

  return {
    total: facts.length, unknownSide: facts.length - mine.length, analysed: analysed.length,
    results, undecided: mine.length - decided.length, byTimeClass, byColor, byOppRating, streaks: streaks(decided), endings, accuracyTrend,
    openings: openings(mine), mistakes: mistakes(analysed),
  };
}
