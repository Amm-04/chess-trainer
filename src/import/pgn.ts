import { Chess } from 'chess.js';
import type { Color } from '../analysis/types';
import type { UsernameLists } from '../storage/settings';

export type Site = 'chess.com' | 'lichess' | 'other';

export interface ImportedGame {
  id: string; site: Site; white: string; black: string; result: string;
  date: string; timeControl?: string; whiteElo?: string; blackElo?: string;
  sanMoves: string[]; pgn: string; importedAt: number; source: 'paste' | 'file' | 'fetch' | 'play';
  /** PGN Termination tag. */
  termination?: string;
  /** Chess.com's own accuracy figures, when the game was reviewed there. */
  siteAccuracy?: { white: number; black: number };
}

const TAG_LINE = /^\s*\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*$/;
const GENERIC_ERROR = "Couldn't read this as a chess game.";

/** Split a multi-game PGN export into one string per game. */
export function splitPgn(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').trim().split('\n');
  const games: string[] = [];
  let cur: string[] = [];
  let hasMoves = false;
  const flush = () => {
    const g = cur.join('\n').trim();
    if (g) games.push(g);
    cur = []; hasMoves = false;
  };
  for (const line of lines) {
    const isTag = TAG_LINE.test(line);
    if (isTag && hasMoves) flush();
    if (!isTag && line.trim()) hasMoves = true;
    cur.push(line);
  }
  flush();
  return games;
}

function parseHeaders(pgn: string): { headers: Record<string, string>; movetext: string } {
  const headers: Record<string, string> = {};
  const body: string[] = [];
  for (const line of pgn.split('\n')) {
    const m = TAG_LINE.exec(line);
    if (m) headers[m[1]] = m[2].replace(/\\(["\\])/g, '$1');
    else body.push(line);
  }
  return { headers, movetext: body.join('\n') };
}

function stripVariations(s: string): string {
  let depth = 0;
  let out = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    else if (ch === ')') { if (depth > 0) depth--; }
    else if (depth === 0) out += ch;
  }
  return out;
}

/** Remove comments, variations, NAGs, move numbers and the result token; return bare SAN tokens. */
function movetextTokens(movetext: string): string[] {
  const noComments = movetext.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  return stripVariations(noComments)
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\s*\.(\.\.)?/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^\.+/, '')) // standalone '...' (as in '12. ... Nc6') or '...Nc6'
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))
    .map((t) => t.replace(/[!?]+$/, ''))
    .filter(Boolean);
}

function replay(movetext: string): { san: string[] } | { error: string } {
  const chess = new Chess();
  const tokens = movetextTokens(movetext);
  for (const t of tokens) {
    try {
      chess.move(t);
    } catch {
      const n = Math.floor(chess.history().length / 2) + 1;
      return { error: `illegal move '${t}' at move ${n}` };
    }
  }
  return { san: chess.history() };
}

function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

function lastSegment(url: string): string {
  return url.split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop() ?? '';
}

function detectSite(site: string): Site {
  const s = site.toLowerCase();
  if (s.includes('chess.com')) return 'chess.com';
  if (s.includes('lichess.org')) return 'lichess';
  return 'other';
}

/** `empty` marks a game with no moves at all (e.g. aborted), which importers skip quietly. */
export function parseGame(
  pgn: string, source: ImportedGame['source'],
): { game: ImportedGame } | { error: string; empty?: true } {
  const { headers: h, movetext } = parseHeaders(pgn.replace(/\r\n?/g, '\n').trim());

  const variant = (h.Variant ?? 'Standard').toLowerCase();
  if ((variant !== 'standard' && variant !== 'chess') || h.SetUp === '1' || h.FEN !== undefined) {
    return { error: 'Skipped: non-standard start position or variant' };
  }

  let san: string[] | undefined;
  const r = replay(movetext);
  if ('san' in r) san = r.san;
  else return { error: r.error };
  if (san.length === 0) return { error: 'Skipped: the game has no moves', empty: true };

  const site = detectSite(h.Site ?? '');
  const white = h.White ?? '?';
  const black = h.Black ?? '?';
  const date = h.UTCDate ?? h.Date ?? '?';

  let id: string | undefined;
  if (h.GameId) id = `lichess:${h.GameId}`;
  else if (site === 'lichess' && /^https?:\/\//i.test(h.Site ?? '')) {
    const seg = lastSegment(h.Site);
    if (seg) id = `lichess:${seg}`;
  } else if (site === 'chess.com' && h.Link) {
    const seg = lastSegment(h.Link);
    if (seg) id = `chesscom:${seg}`;
  }
  id ??= `hash:${hash(`${white}|${black}|${date}|${san.join(' ')}`)}`;

  return {
    game: {
      id, site, white, black, result: h.Result ?? '?', date,
      timeControl: h.TimeControl, termination: h.Termination, whiteElo: h.WhiteElo, blackElo: h.BlackElo,
      sanMoves: san, pgn: pgn.replace(/\r\n?/g, '\n').trim(), importedAt: Date.now(), source,
    },
  };
}

export function importPgnText(
  text: string,
  source: ImportedGame['source'],
): { games: ImportedGame[]; errors: { index: number; error: string }[]; empty: number } {
  const games: ImportedGame[] = [];
  const errors: { index: number; error: string }[] = [];
  const seen = new Set<string>();
  let empty = 0;
  splitPgn(text).forEach((pgn, index) => {
    let r: ReturnType<typeof parseGame>;
    try {
      r = parseGame(pgn, source);
    } catch {
      r = { error: GENERIC_ERROR };
    }
    if ('error' in r && r.empty) empty++;
    else if ('error' in r) errors.push({ index, error: `Game ${index + 1}: ${r.error}` });
    else if (!seen.has(r.game.id)) { seen.add(r.game.id); games.push(r.game); }
  });
  return { games, errors, empty };
}

/** Which side the user played, by case-insensitive match against any of the site's listed names. */
export function userColor(g: ImportedGame, names: UsernameLists): Color | null {
  if (g.source === 'play') return g.white === 'You' ? 'w' : 'b';
  const list = g.site === 'chess.com' ? names.chesscom : g.site === 'lichess' ? names.lichess : [];
  const set = new Set(list.map(n => n.trim().toLowerCase()).filter(Boolean));
  if (set.has(g.white.toLowerCase())) return 'w';
  if (set.has(g.black.toLowerCase())) return 'b';
  return null;
}

export type EndReason =
  | 'checkmate' | 'resignation' | 'timeout' | 'stalemate' | 'repetition'
  | 'agreement' | 'insufficient' | 'fifty-move' | 'abandoned' | 'other';

const REASONS: [RegExp, EndReason][] = [
  [/insufficient/i, 'insufficient'], // before timeout: 'drawn by timeout vs insufficient material'
  [/time|forfeit/i, 'timeout'],
  [/resign/i, 'resignation'],
  [/stalemate/i, 'stalemate'],
  [/repetition/i, 'repetition'],
  [/agreement/i, 'agreement'],
  [/fifty|50[- ]move/i, 'fifty-move'],
  [/abandon/i, 'abandoned'],
];

/** A drawn game's final position, replayed: what drew it, or agreement if the position itself didn't. */
function drawReason(sanMoves: string[]): EndReason {
  const c = new Chess();
  try {
    for (const san of sanMoves) c.move(san);
  } catch {
    return 'other';
  }
  if (c.isStalemate()) return 'stalemate';
  if (c.isThreefoldRepetition()) return 'repetition';
  if (c.isInsufficientMaterial()) return 'insufficient';
  if (Number(c.fen().split(' ')[4]) >= 100) return 'fifty-move';
  return 'agreement';
}

/** Lichess's and the play page's "Normal" says only that the game ended over the board. */
function normalReason(g: ImportedGame): EndReason {
  // stored SAN comes from chess.js, so a mating last move always carries '#' (checked by the caller)
  if (g.result === '1-0' || g.result === '0-1') return 'resignation';
  if (g.result === '1/2-1/2') return drawReason(g.sanMoves);
  return 'other';
}

/** A game's moves never change, so each reason is worked out once (a draw replays the game). */
const reasonCache = new WeakMap<ImportedGame, EndReason>();

/**
 * How the game ended: a mating last move wins over the Termination tag's wording. Records saved
 * before the `termination` field existed fall back to the tag in their PGN.
 */
export function endReason(g: ImportedGame): EndReason {
  if (g.sanMoves[g.sanMoves.length - 1]?.endsWith('#')) return 'checkmate';
  const cached = reasonCache.get(g);
  if (cached) return cached;
  // stored PGNs are LF-normalised on import; TAG_LINE also tolerates a trailing '\r'
  const t = (g.termination ?? (g.pgn ? parseHeaders(g.pgn).headers.Termination : undefined) ?? '').trim();
  const reason = REASONS.find(([re]) => re.test(t))?.[1] ?? (/^normal$/i.test(t) ? normalReason(g) : 'other');
  reasonCache.set(g, reason);
  return reason;
}
