import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { gameFacts, isTraining, phaseOf } from '../../src/analytics/facts';
import type { ImportedGame } from '../../src/import/pgn';
import type { AnalyzedMove, GameAnalysis, MoveLabel } from '../../src/analysis/types';
import type { Motif } from '../../src/explain/types';
import { epdOf, type OpeningIndex } from '../../src/openings/lookup';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MIDDLE20 = 'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N2N2/PP2BPPP/R2QKB1R w KQ - 0 20';
const names = { chesscom: ['Alice'], lichess: ['alice'] };

function game(over: Partial<ImportedGame> = {}): ImportedGame {
  return {
    id: 'g1', site: 'chess.com', white: 'bob', black: 'alice', result: '0-1', date: '2026.11.03',
    timeControl: '180+2', whiteElo: '1500', blackElo: '1450', sanMoves: ['e4', 'e5'], pgn: '',
    importedAt: 0, source: 'fetch', termination: 'alice won on time', ...over,
  };
}

function move(ply: number, label: MoveLabel, fenBefore = MIDDLE20, motif?: Motif): AnalyzedMove {
  return {
    ply, color: ply % 2 === 1 ? 'w' : 'b', san: 'x', uci: 'a1a2', fenBefore, fenAfter: fenBefore,
    evalBefore: {}, evalAfter: {}, bestLines: [], label, winLoss: 0, missedWin: false,
    explanation: motif ? { motif, cost: '', why: '', better: '', arrows: [] } : undefined,
  };
}

function analysis(moves: AnalyzedMove[], complete = true): GameAnalysis {
  return {
    gameId: 'g1', depth: 12, version: 3, complete, moves,
    accuracy: { w: 61.5, b: 88.25 },
    counts: { w: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 }, b: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } },
  };
}

describe('phaseOf', () => {
  it('start position is the opening', () => expect(phaseOf(START)).toBe('opening'));
  it('king and rook vs king at move 40 is the endgame', () => {
    expect(phaseOf('8/5k2/8/8/8/8/5K2/3R4 w - - 0 40')).toBe('endgame');
  });
  it('full material at move 20 is the middlegame', () => expect(phaseOf(MIDDLE20)).toBe('middlegame'));
  it('move 10 is still the opening, move 11 is not', () => {
    expect(phaseOf(MIDDLE20.replace(/ 20$/, ' 10'))).toBe('opening');
    expect(phaseOf(MIDDLE20.replace(/ 20$/, ' 11'))).toBe('middlegame');
  });
  it('13 points of pieces is the endgame, 14 is not', () => {
    expect(phaseOf('4k3/8/8/8/8/8/8/RR1NK3 w - - 0 30')).toBe('endgame');
    expect(phaseOf('4k3/8/8/8/8/8/8/QR2K3 w - - 0 30')).toBe('middlegame');
  });
});

describe('gameFacts', () => {
  it('a chess.com win as Black on time', () => {
    const f = gameFacts(game(), undefined, names, null);
    expect(f).toMatchObject({
      id: 'g1', site: 'chess.com', date: '2026-11-03', timeClass: 'blitz', side: 'b', outcome: 'win',
      userElo: 1450, oppElo: 1500, opponent: 'bob', vsComputer: false, opening: null, end: 'timeout', analysed: false,
    });
    expect(f.accuracy).toBeUndefined();
    expect(f.labels).toBeUndefined();
  });

  it('a play game against Stockfish is vs the computer', () => {
    const g = game({ source: 'play', site: 'other', white: 'You', black: 'Stockfish level 5', result: '1-0' });
    const f = gameFacts(g, undefined, names, null);
    expect(f.vsComputer).toBe(true);
    expect(f.side).toBe('w');
    expect(f.outcome).toBe('win');
    expect(f.opponent).toBe('Stockfish level 5');
  });

  it('opponent names that look like bots are vs the computer', () => {
    expect(gameFacts(game({ white: 'Komodo-Bot' }), undefined, names, null).vsComputer).toBe(true);
    expect(gameFacts(game({ white: 'AI level 3' }), undefined, names, null).vsComputer).toBe(true);
    for (const white of ['maia_bot', 'Bot level 3', 'my-bot', 'BOT', 'Computer 2', 'stockfish16']) {
      expect(gameFacts(game({ white }), undefined, names, null).vsComputer, white).toBe(true);
    }
  });

  it('"bot" only counts as a standalone token', () => {
    for (const white of ['Talbot', 'Abbot', 'bottleneck', 'Robotnik']) {
      expect(gameFacts(game({ white }), undefined, names, null).vsComputer, white).toBe(false);
    }
  });

  it('a complete analysis with no moves by the user gives no accuracy and is not analysed', () => {
    // the opponent (White) moved once, then the game ended before the user's first move
    const f = gameFacts(game({ sanMoves: ['e4'] }), analysis([move(1, 'good', START)]), names, null);
    expect(f.analysed).toBe(false);
    expect(f.accuracy).toBeUndefined();
    expect(f.labels).toBeUndefined();
    expect(f.errorsByPhase).toBeUndefined();
  });

  it('unknown side gives null side, outcome and no Elo split', () => {
    const f = gameFacts(game({ black: 'carol' }), analysis([move(2, 'blunder')]), names, null);
    expect(f.side).toBeNull();
    expect(f.outcome).toBeNull();
    expect(f.userElo).toBeUndefined();
    expect(f.oppElo).toBeUndefined();
    expect(f.analysed).toBe(true);
    expect(f.accuracy).toBeUndefined();
    expect(f.labels).toBeUndefined();
  });

  it('outcomes: loss, draw, unfinished', () => {
    expect(gameFacts(game({ result: '1-0' }), undefined, names, null).outcome).toBe('loss');
    expect(gameFacts(game({ result: '1/2-1/2' }), undefined, names, null).outcome).toBe('draw');
    expect(gameFacts(game({ result: '*' }), undefined, names, null).outcome).toBeNull();
    expect(gameFacts(game({ result: '?' }), undefined, names, null).outcome).toBeNull();
  });

  it('dates with ? are null; missing or non-numeric Elo is undefined', () => {
    const f = gameFacts(game({ date: '2026.??.??', whiteElo: '?', blackElo: undefined }), undefined, names, null);
    expect(f.date).toBeNull();
    expect(f.userElo).toBeUndefined();
    expect(f.oppElo).toBeUndefined();
  });

  it('takes the opening from the index', () => {
    const c = new Chess(); c.move('e4'); c.move('e5');
    const idx: OpeningIndex = { [epdOf(c.fen())]: ['C20', "King's Pawn Game"] };
    expect(gameFacts(game(), undefined, names, idx).opening).toEqual({ eco: 'C20', name: "King's Pawn Game" });
  });

  it('uses only complete analyses', () => {
    const f = gameFacts(game(), analysis([move(2, 'blunder')], false), names, null);
    expect(f.analysed).toBe(false);
    expect(f.accuracy).toBeUndefined();
    expect(f.labels).toBeUndefined();
  });

  it('counts the user side only: accuracy, labels, phases, motifs, examples', () => {
    const moves = [
      move(1, 'blunder', START, 'hung-piece'),           // White (opponent): ignored
      move(2, 'best', START),
      move(4, 'inaccuracy', START, 'positional'),
      move(6, 'mistake', MIDDLE20, 'fork'),
      move(8, 'blunder', MIDDLE20, 'hung-piece'),
      move(10, 'blunder', '8/5k2/8/8/8/8/5K2/3R4 b - - 0 40', 'hung-piece'),
      move(12, 'mistake', MIDDLE20),                     // no explanation: not a motif
      move(14, 'good', MIDDLE20, 'pin'),                 // not an error: not a motif
    ];
    const f = gameFacts(game({ siteAccuracy: { white: 70, black: 90.1 } }), analysis(moves), names, null);
    expect(f.analysed).toBe(true);
    expect(f.accuracy).toBe(88.25);
    expect(f.siteAccuracy).toBe(90.1);
    expect(f.labels).toEqual({ best: 1, good: 1, inaccuracy: 1, mistake: 2, blunder: 2 });
    expect(f.errorsByPhase).toEqual({
      opening: { inaccuracy: 1, mistake: 0, blunder: 0 },
      middlegame: { inaccuracy: 0, mistake: 2, blunder: 1 },
      endgame: { inaccuracy: 0, mistake: 0, blunder: 1 },
    });
    expect(f.motifs).toEqual({ positional: 1, fork: 1, 'hung-piece': 2 });
    expect(f.examples).toEqual([
      { motif: 'hung-piece', ply: 8 }, { motif: 'hung-piece', ply: 10 }, { motif: 'fork', ply: 6 },
    ]);
  });

  it('site accuracy is reported without our analysis', () => {
    const f = gameFacts(game({ siteAccuracy: { white: 70, black: 90.1 } }), undefined, names, null);
    expect(f.siteAccuracy).toBe(90.1);
    expect(f.accuracy).toBeUndefined();
  });
});

describe('isTraining', () => {
  const game = (pgn: string, source: ImportedGame['source'] = 'play') => ({ source, pgn } as ImportedGame);
  it('reads the Event tag of games played here', () => {
    expect(isTraining(game('[Event "Training game"]\n[Site "Chess Trainer"]\n\n1. e4 *'))).toBe(true);
    expect(isTraining(game('[Event "Casual game"]\n\n1. e4 *'))).toBe(false);
    expect(isTraining(game('[Event "Training game"]\n\n1. e4 *', 'paste'))).toBe(false);
  });
});
