import { Chess } from 'chess.js';
import type { PieceSymbol } from 'chess.js';
import type { AnalyzedMove, Color, Eval } from '../analysis/types';
import { winPercent } from '../analysis/winprob';
import { PIECE_VALUE, pieceName } from '../chess/material';
import { lineToSan, playLine, uciToSan, uciToSquares } from '../chess/notation';
import {
  attackers, capturedOnReply, defenders, findFork, findPin, mateIn, materialSwing,
} from './detectors';
import type { Arrow, Explanation, Motif } from './types';

export interface ExplainOptions {
  perspective: 'you' | 'opponent';
  /** The game's previous ply (the mover's opponent's move), used to spot recaptures. */
  previous?: Pick<AnalyzedMove, 'uci' | 'fenBefore'>;
}

const MINUS = '−';
const LINE_PLIES = 6;

/** Pronoun set for the mover: the user ("you") or the user's opponent. */
interface Voice {
  Subj: string;          // sentence-start subject: "You" / "Your opponent"
  subj: string;          // mid-sentence subject: "you" / "your opponent"
  Poss: string;          // "Your" / "Their"
  poss: string;          // "your" / "their"
  isNow: string;         // "you're" / "your opponent is"
  loses: string;         // "you lose" / "your opponent loses"
  moverOpponent: string; // the mover's opponent, possessive: "your opponent's" / "your"
  moverOpponentObj: string; // the mover's opponent, object: "your opponent" / "you"
}

const VOICES: Record<ExplainOptions['perspective'], Voice> = {
  you: {
    Subj: 'You', subj: 'you', Poss: 'Your', poss: 'your', isNow: "you're",
    loses: 'you lose', moverOpponent: "your opponent's", moverOpponentObj: 'your opponent',
  },
  opponent: {
    Subj: 'Your opponent', subj: 'your opponent', Poss: 'Their', poss: 'their', isNow: 'your opponent is',
    loses: 'your opponent loses', moverOpponent: 'your', moverOpponentObj: 'you',
  },
};

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const points = (n: number) => `${n} point${n === 1 ? '' : 's'}`;
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/** Eval from the mover's POV: `+1.2`, `−0.3`, `0.0`, `M3`, `−M3`. */
export function evalText(e: Eval, mover: Color): string {
  if (e.mate !== undefined) {
    if (e.mate === 0) return e.matedSide === mover ? `${MINUS}M0` : 'M0';
    const n = mover === 'w' ? e.mate : -e.mate;
    return n > 0 ? `M${n}` : `${MINUS}M${-n}`;
  }
  const v = ((mover === 'w' ? 1 : -1) * (e.cp ?? 0)) / 100;
  const s = Math.abs(v).toFixed(1);
  if (s === '0.0') return '0.0';
  return (v > 0 ? '+' : MINUS) + s;
}

function costPhrase(win: number, v: Voice): string {
  if (win >= 60) return `${v.isNow} still better`;
  if (win >= 40) return 'roughly equal';
  if (win >= 15) return `${v.isNow} now worse`;
  return `${v.isNow} now losing`;
}

/**
 * The legal prefix of `pv` from `fen`, capped at `maxPlies`, plus one more ply when ply
 * `maxPlies` was a capture and a next legal ply exists (so a recapture is shown), mirroring
 * `materialSwing`'s counting. Any claim about material uses exactly these plies.
 */
function cappedLine(fen: string, pv: string[], maxPlies = LINE_PLIES): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv) {
    let captured: boolean;
    try {
      captured = chess.move(uciToSquares(uci)).captured !== undefined;
    } catch {
      break;
    }
    out.push(uci);
    if (out.length >= maxPlies && !(out.length === maxPlies && captured)) break;
  }
  return out;
}

const sanLine = (fen: string, ucis: string[]) => lineToSan(fen, ucis).join(' ');

function afterMove(fen: string, uci: string): string | undefined {
  const fens = playLine(fen, [uci]);
  return fens[0];
}

/** Fork targets, the king first and then by value, so the text names the biggest threats. */
function topTwo(targets: { piece: PieceSymbol }[]): [string, string] {
  const rank = (p: PieceSymbol) => (p === 'k' ? 100 : PIECE_VALUE[p]);
  const sorted = [...targets].sort((a, b) => rank(b.piece) - rank(a.piece));
  return [pieceName(sorted[0].piece), pieceName(sorted[1].piece)];
}

/** SAN for `uci` in `fen`, or null if the move is illegal there. */
function safeSan(fen: string, uci: string): string | null {
  try {
    return uciToSan(fen, uci);
  } catch {
    return null;
  }
}

/**
 * `"checkmate in {n}: {line}"` when the first n*2−1 plies of `pv` are legal and end in mate
 * (SAN ends with '#'); otherwise just `"checkmate in {n}"`, since an unverified line is not shown.
 */
function mateText(fen: string, pv: string[], n: number): string {
  const sans = lineToSan(fen, pv.slice(0, n * 2 - 1));
  const verified = sans.length > 0 && sans[sans.length - 1].endsWith('#');
  return verified ? `checkmate in ${n}: ${sans.join(' ')}` : `checkmate in ${n}`;
}

interface Why { motif: Motif; why: string }

function explainWhy(m: AnalyzedMove, v: Voice): Why {
  const mover = m.color;
  const opp = other(mover);
  const reply = m.replyLine;
  const replyPv = reply?.pv ?? [];
  // "worse" for an inaccuracy, "much worse" for a mistake or blunder
  const worse = m.label === 'inaccuracy' ? 'worse' : 'much worse';
  const rates = `the engine rates this position ${worse} for ${v.subj}`;
  const fallback = `Nothing is lost right away, but ${rates}.`;

  if (!reply || replyPv.length === 0) {
    if (new Chess(m.fenAfter).isStalemate()) {
      const wasWinning = winPercent(m.evalBefore, mover) >= 70;
      return {
        motif: 'positional',
        why: wasWinning
          ? `This stalemates ${v.moverOpponentObj} — the game is a draw instead of a win.`
          : `This stalemates ${v.moverOpponentObj}, so the game ends in a draw.`,
      };
    }
  }

  // allowed-mate
  if (reply) {
    const n = mateIn(reply.eval, opp);
    if (n !== null) return { motif: 'allowed-mate', why: `This allows ${mateText(m.fenAfter, replyPv, n)}.` };
  }

  // missed-mate
  const missedN = mateIn(m.evalBefore, mover);
  const playedMates = mateIn(m.evalAfter, mover) !== null
    || (m.evalAfter.mate === 0 && m.evalAfter.matedSide === opp);
  if (missedN !== null && !playedMates) {
    const bestPv = m.bestLines[0]?.pv ?? [];
    return { motif: 'missed-mate', why: `${v.Subj} had ${mateText(m.fenBefore, bestPv, missedN)}.` };
  }

  if (!reply || replyPv.length === 0) return { motif: 'positional', why: fallback };

  const first = replyPv[0];
  const fenReply = afterMove(m.fenAfter, first);
  const tacticSwing = materialSwing(m.fenBefore, [m.uci, ...replyPv], mover);

  if (fenReply && tacticSwing <= -2) {
    const { from, to } = uciToSquares(first);
    const replySan = uciToSan(m.fenAfter, first);
    const board = new Chess(m.fenAfter);
    const replyPiece = board.get(from);

    // hung-piece: only when the immediate exchange (played move, the capture, and the
    // recapture) itself loses material and the piece is undefended or outnumbered — a defended
    // piece or a plain trade is not "hanging", whatever happens later in the line
    const cap = capturedOnReply(m.fenAfter, first);
    const capturedPiece = cap ? board.get(cap.square) : undefined;
    if (cap && replyPiece && capturedPiece?.color === mover
      && materialSwing(m.fenBefore, [m.uci, ...replyPv], mover, 2) <= -2) {
      const a = attackers(m.fenAfter, cap.square, opp).length;
      const d = defenders(m.fenAfter, cap.square, mover).length;
      if (d === 0 || a > d) {
        const head = `${v.Poss} ${pieceName(cap.piece)} on ${cap.square} can be taken by the ${pieceName(replyPiece.type)} on ${from}`;
        const tail = d === 0 ? ' and nothing defends it.' : ` — it's attacked ${times(a)} but defended only ${times(d)}.`;
        return { motif: 'hung-piece', why: head + tail };
      }
    }

    // fork
    const fork = findFork(fenReply, to);
    if (fork) {
      const [t1, t2] = topTwo(fork.targets);
      return {
        motif: 'fork',
        why: `After ${replySan}, the ${pieceName(fork.attacker)} on ${to} attacks ${v.poss} ${t1} and ${t2} at the same time.`,
      };
    }

    // pin (not when the pinned piece can simply take the pinner)
    const pin = findPin(fenReply, to);
    if (pin) {
      const canTakePinner = new Chess(fenReply)
        .moves({ square: pin.pinned.square, verbose: true })
        .some(mv => mv.to === to);
      if (!canTakePinner) {
        return {
          motif: 'pin',
          why: `After ${replySan}, ${v.poss} ${pieceName(pin.pinned.piece)} on ${pin.pinned.square} is pinned to ${v.poss} ${pieceName(pin.behind.piece)} and can't move safely.`,
        };
      }
    }
  }

  // material-loss over exactly the reply plies shown
  const shown = cappedLine(m.fenAfter, replyPv);
  const lossSwing = materialSwing(m.fenBefore, [m.uci, ...shown], mover, Infinity);
  if (lossSwing <= -2) {
    return {
      motif: 'material-loss',
      why: `After ${sanLine(m.fenAfter, shown)}, ${v.loses} ${points(-lossSwing)} of material.`,
    };
  }

  const main = sanLine(m.fenAfter, shown);
  // a 1-point loss is below the material-loss threshold, but "nothing is lost" would be false
  if (lossSwing < 0) {
    return { motif: 'positional', why: `After ${main}, ${v.loses} ${points(-lossSwing)} of material, and ${rates}.` };
  }
  return { motif: 'positional', why: main ? `${fallback} Its main line is: ${main}.` : fallback };
}

/**
 * True when `uci` (from `fen`) recaptures on the square where `previous` just took one of the mover's
 * pieces, and the gain does not exceed that lost piece's value (otherwise it is more than a win-back).
 */
function recaptures(fen: string, uci: string, gain: number, previous?: ExplainOptions['previous']): boolean {
  const lost = previous ? capturedOnReply(previous.fenBefore, previous.uci) : null;
  if (!previous || !lost || gain > PIECE_VALUE[lost.piece]) return false;
  return capturedOnReply(fen, uci) !== null && uciToSquares(uci).to === uciToSquares(previous.uci).to;
}

function explainBetter(m: AnalyzedMove, playedMotif: Motif, v: Voice, previous?: ExplainOptions['previous']): string {
  const best = m.bestLines[0];
  if (!best || best.pv.length === 0) return '';
  const bestSan = safeSan(m.fenBefore, best.pv[0]);
  if (bestSan === null) return '';
  const mover = m.color;
  const head = `Better was ${bestSan} (${evalText(best.eval, mover)}). `;

  const n = mateIn(best.eval, mover);
  if (n !== null) return `${head}It leads to ${mateText(m.fenBefore, best.pv, n)}.`;

  const shown = cappedLine(m.fenBefore, best.pv);
  const gain = materialSwing(m.fenBefore, shown, mover, Infinity);

  // a fork only counts when the engine line actually wins material with it
  if (gain >= 2) {
    const { to } = uciToSquares(best.pv[0]);
    const fenBest = afterMove(m.fenBefore, best.pv[0]);
    const fork = fenBest ? findFork(fenBest, to) : null;
    if (fork && new Chess(fenBest).get(to)?.color === mover) {
      const [t1, t2] = topTwo(fork.targets);
      return `${head}It forks ${v.moverOpponent} ${t1} and ${t2}.`;
    }
  }

  if (gain >= 1) {
    const wins = recaptures(m.fenBefore, best.pv[0], gain, previous) ? 'wins back' : 'wins';
    return `${head}It ${wins} ${points(gain)} of material: ${sanLine(m.fenBefore, shown)}.`;
  }

  if (playedMotif === 'hung-piece' || playedMotif === 'fork' || playedMotif === 'pin') {
    return `${head}It avoids that problem.`;
  }
  return `${head}Engine line: ${sanLine(m.fenBefore, shown)}.`;
}

function arrows(m: AnalyzedMove): Arrow[] {
  const out: Arrow[] = [];
  const sq = (uci: string) => {
    const { from, to } = uciToSquares(uci);
    return { from, to };
  };
  out.push({ ...sq(m.uci), kind: 'played' });
  const best = m.bestLines[0]?.pv[0];
  if (best && best !== m.uci && safeSan(m.fenBefore, best) !== null) out.push({ ...sq(best), kind: 'best' });
  const reply = m.replyLine?.pv[0];
  if (reply) out.push({ ...sq(reply), kind: 'reply' });
  return out;
}

/**
 * Plain-English explanation of a move, built only from the engine lines and chess.js board
 * calculations. Tactical claims are gated on the engine line actually winning material; when
 * nothing is verified the always-true positional fallback is used.
 */
export function explain(m: AnalyzedMove, opts: ExplainOptions): Explanation {
  const v = VOICES[opts.perspective];
  const { motif, why } = explainWhy(m, v);
  const cost = `${evalText(m.evalBefore, m.color)} → ${evalText(m.evalAfter, m.color)}. `
    + `${capitalise(costPhrase(winPercent(m.evalAfter, m.color), v))}.`;
  return { motif, cost, why, better: explainBetter(m, motif, v, opts.previous), arrows: arrows(m) };
}
