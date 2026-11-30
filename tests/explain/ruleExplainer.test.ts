import { describe, expect, test } from 'vitest';
import { explain } from '../../src/explain/ruleExplainer';
import {
  ALLOW_MATE_CASE, FAKE_FORK_CASE, FAKE_PIN_CASE, FORK_CASE, MATERIAL_LOSS_CASE, MISSED_MATE_CASE,
  OUTNUMBERED_CASE, PIN_CASE, POSITIONAL_CASE, QXE5_CASE, SMALL_LOSS_CASE, STALEMATE_CASE,
  MISSED_FORK_CASE, buildCase,
} from '../fixtures/explainCases';

const P = { perspective: 'you' } as const;
const OPP = { perspective: 'opponent' } as const;

describe('better clause: recapture', () => {
  // Black's knight is on e5; White's Nf3 can take it, but White plays Kb1 instead.
  const PREV_FEN_CAPTURE = 'k7/8/2n5/4N3/8/5N2/8/K7 b - - 0 1'; // ...Nxe5 takes White's knight
  const PREV_FEN_QUIET = 'k7/8/2n5/8/8/5N2/8/K7 b - - 0 1';     // ...Ne5 is a quiet move
  const SKIPPED_RECAPTURE = buildCase({
    fenBefore: 'k7/8/8/4n3/8/5N2/8/K7 w - - 0 1',
    played: 'a1b1',
    evalBefore: { cp: 10 }, evalAfter: { cp: -300 },
    best: { pv: ['f3e5', 'a8b7'], eval: { cp: 10 } },
    reply: { pv: ['e5d3', 'b1c2'], eval: { cp: -300 } },
  });

  test('taking back a piece just captured "wins back" the material', () =>
    expect(explain(SKIPPED_RECAPTURE, { ...P, previous: { uci: 'c6e5', fenBefore: PREV_FEN_CAPTURE } }).better)
      .toBe('Better was Nxe5 (+0.1). It wins back 3 points of material: Nxe5 Kb7.'));

  test('capturing a piece that arrived without capturing simply "wins" it', () =>
    expect(explain(SKIPPED_RECAPTURE, { ...P, previous: { uci: 'c6e5', fenBefore: PREV_FEN_QUIET } }).better)
      .toBe('Better was Nxe5 (+0.1). It wins 3 points of material: Nxe5 Kb7.'));

  test('winning more than the piece just lost says "wins", not "wins back"', () =>
    // the previous capture took only a pawn, but the recapture gains a knight (3 points)
    expect(explain(SKIPPED_RECAPTURE, { ...P, previous: { uci: 'c6e5', fenBefore: 'k7/8/2n5/4P3/8/5N2/8/K7 b - - 0 1' } }).better)
      .toBe('Better was Nxe5 (+0.1). It wins 3 points of material: Nxe5 Kb7.'));

  test('without a previous move it "wins"', () =>
    expect(explain(SKIPPED_RECAPTURE, P).better)
      .toBe('Better was Nxe5 (+0.1). It wins 3 points of material: Nxe5 Kb7.'));
});

describe('hung-piece', () => {
  test('Qxe5+?? → hung-piece naming queen and knight', () => {
    const e = explain(QXE5_CASE, { perspective: 'you' });
    expect(e.motif).toBe('hung-piece');
    expect(e.why).toBe('Your queen on e5 can be taken by the knight on c6 and nothing defends it.');
  });

  test('defended-but-outnumbered wording', () =>
    expect(explain(OUTNUMBERED_CASE, P).why).toMatch(/it's attacked twice but defended only once\.$/));

  test('outnumbered full sentence', () =>
    expect(explain(OUTNUMBERED_CASE, P).why)
      .toBe("Your knight on d5 can be taken by the pawn on e6 — it's attacked twice but defended only once."));

  test('a 1-point loss is not called a hung piece', () => {
    const e = explain(SMALL_LOSS_CASE, P);
    expect(e.motif).toBe('positional');
  });

  test('a 1-point loss is stated, not called "nothing is lost"', () =>
    expect(explain(SMALL_LOSS_CASE, P).why)
      .toBe('After dxe4 Ke3, you lose 1 point of material, and the engine rates this position much worse for you.'));

  test('a piece defended as often as attacked is not called hanging', () => {
    // Nd5 is attacked once (e6 pawn) and defended once (Rd1): exd5 Rxd5 loses 2 points.
    const m = buildCase({
      fenBefore: '4k3/8/4p3/8/8/2N5/8/3R2K1 w - - 0 1',
      played: 'c3d5',
      evalBefore: { cp: 100 }, evalAfter: { cp: -100 },
      best: { pv: ['c3e4', 'e8e7'], eval: { cp: 100 } },
      reply: { pv: ['e6d5', 'd1d5'], eval: { cp: -100 } },
    });
    const e = explain(m, P);
    expect(e.motif).toBe('material-loss');
    expect(e.why).toBe('After exd5 Rxd5, you lose 2 points of material.');
  });

  test('a plain trade followed by a later loss is not called a hung piece', () => {
    // Bxf6 gxf6 is an even trade; the knight on a4 drops later in the line.
    const m = buildCase({
      fenBefore: '6k1/3b2p1/5n2/6B1/N7/8/8/6K1 w - - 0 1',
      played: 'g5f6',
      evalBefore: { cp: -50 }, evalAfter: { cp: -350 },
      best: { pv: ['a4c3', 'g8f8'], eval: { cp: -50 } },
      reply: { pv: ['g7f6', 'g1h2', 'd7a4'], eval: { cp: -350 } },
    });
    const e = explain(m, P);
    expect(e.motif).toBe('material-loss');
    expect(e.why).toBe('After gxf6 Kh2 Bxa4, you lose 3 points of material.');
  });
});

describe('mates', () => {
  test('allowed mate', () => expect(explain(ALLOW_MATE_CASE, P).why).toMatch(/^This allows checkmate in 1: Qxf7#\.$/));

  test('allowed mate motif', () => expect(explain(ALLOW_MATE_CASE, P).motif).toBe('allowed-mate'));

  test('missed mate', () => {
    const e = explain(MISSED_MATE_CASE, P);
    expect(e.motif).toBe('missed-mate');
    expect(e.why).toBe('You had checkmate in 1: Qxf7#.');
    expect(e.better).toBe('Better was Qxf7# (M1). It leads to checkmate in 1: Qxf7#.');
  });

  test('missed mate, opponent perspective', () =>
    expect(explain(MISSED_MATE_CASE, OPP).why).toBe('Your opponent had checkmate in 1: Qxf7#.'));
});

describe('fork', () => {
  test('fork', () => {
    const e = explain(FORK_CASE, P);
    expect(e.motif).toBe('fork');
    expect(e.why).toBe('After Nc7+, the knight on c7 attacks your king and rook at the same time.');
    expect(e.better).toBe('Better was Ke7 (+3.0). It avoids that problem.');
  });

  test('fork, opponent perspective', () =>
    expect(explain(FORK_CASE, OPP).why).toBe('After Nc7+, the knight on c7 attacks their king and rook at the same time.'));

  test('no fork claim when the forking queen is simply taken (Kxd7)', () => {
    const e = explain(FAKE_FORK_CASE, P);
    expect(e.motif).not.toBe('fork');
    expect(e.motif).toBe('positional');
    expect(e.why).not.toMatch(/attacks/);
  });
});

describe('pin', () => {
  test('pin', () => {
    const e = explain(PIN_CASE, P);
    expect(e.motif).toBe('pin');
    expect(e.why).toBe("After Bb5, your knight on c6 is pinned to your king and can't move safely.");
  });

  test('pin, opponent perspective', () =>
    expect(explain(PIN_CASE, OPP).why).toBe("After Bb5, their knight on c6 is pinned to their king and can't move safely."));

  test('no pin claim when the pinned bishop can capture its pinner', () => {
    const e = explain(FAKE_PIN_CASE, P);
    expect(e.motif).not.toBe('pin');
    expect(e.why).not.toMatch(/pinned/);
  });
});

describe('material-loss', () => {
  test('skewer line → material-loss with plural points', () => {
    const e = explain(MATERIAL_LOSS_CASE, P);
    expect(e.motif).toBe('material-loss');
    expect(e.why).toBe('After Bb5+ Ke3 Bxf1, you lose 5 points of material.');
  });

  test('opponent perspective conjugates the verb', () =>
    expect(explain(MATERIAL_LOSS_CASE, OPP).why).toBe('After Bb5+ Ke3 Bxf1, your opponent loses 5 points of material.'));
});

describe('positional and game-over', () => {
  test('positional fallback is used when no detector fires', () => {
    const e = explain(POSITIONAL_CASE, P);
    expect(e.motif).toBe('positional');
    expect(e.why).toBe('Nothing is lost right away, but the engine rates this position worse for you. Its main line is: e5 e4 Nf6.');
    expect(e.better).toBe('Better was Nf3 (+0.3). Engine line: Nf3 d5 d4.');
  });

  test('positional fallback, opponent perspective', () =>
    expect(explain(POSITIONAL_CASE, OPP).why).toMatch(/rates this position worse for your opponent\. Its main line/));

  test('stalemating move', () => {
    const e = explain(STALEMATE_CASE, P);
    expect(e.motif).toBe('positional');
    expect(e.why).toBe('This stalemates your opponent — the game is a draw instead of a win.');
    expect(e.arrows.map(a => a.kind)).toEqual(['played', 'best']);
  });

  test('no reply line and no stalemate → fallback without a line', () => {
    const e = explain({ ...POSITIONAL_CASE, replyLine: undefined }, P);
    expect(e.motif).toBe('positional');
    expect(e.why).toBe('Nothing is lost right away, but the engine rates this position worse for you.');
  });
});

describe('opponent perspective', () => {
  test('opponent perspective rewrites pronouns', () =>
    expect(explain(QXE5_CASE, { perspective: 'opponent' }).why).toMatch(/^Their queen on e5/));
});

describe('cost', () => {
  test('mover POV, Unicode minus, mate against', () =>
    expect(explain(ALLOW_MATE_CASE, P).cost).toBe('−0.3 → −M1. You\'re now losing.'));

  test('roughly equal', () =>
    expect(explain(SMALL_LOSS_CASE, P).cost).toBe('+1.0 → −1.0. Roughly equal.'));

  test('now worse', () => expect(explain(FORK_CASE, P).cost).toBe('+3.0 → −2.5. You\'re now worse.'));

  test('still better; opponent wording', () => {
    const m = { ...POSITIONAL_CASE, evalAfter: { cp: 200 } };
    expect(explain(m, P).cost).toBe('+0.3 → +2.0. You\'re still better.');
    expect(explain(m, OPP).cost).toBe('+0.3 → +2.0. Your opponent is still better.');
  });

  test('mate for mover', () => expect(explain(MISSED_MATE_CASE, P).cost).toBe('M1 → +0.2. Roughly equal.'));
});

describe('better clause', () => {
  test('better clause names best move with eval', () => {
    const e = explain(QXE5_CASE, P);
    expect(e.better).toMatch(/^Better was Nf3 \(\+0\.\d\)\./);
    expect(e.better).toBe('Better was Nf3 (+0.3). It avoids that problem.');
  });

  test('wins material, singular point', () =>
    expect(explain(SMALL_LOSS_CASE, P).better).toBe('Better was exd5 (+1.0). It wins 1 point of material: exd5 Kd7.'));
});

describe('arrows', () => {
  test('played, best, reply', () => {
    expect(explain(QXE5_CASE, P).arrows).toEqual([
      { from: 'h5', to: 'e5', kind: 'played' },
      { from: 'g1', to: 'f3', kind: 'best' },
      { from: 'c6', to: 'e5', kind: 'reply' },
    ]);
  });

  test('no best arrow when best equals played', () => {
    const m = { ...POSITIONAL_CASE, bestLines: [{ ...POSITIONAL_CASE.bestLines[0], pv: ['f2f3'] }] };
    expect(explain(m, P).arrows.map(a => a.kind)).toEqual(['played', 'reply']);
  });
});

describe('extra wording', () => {
  test('stalemate, opponent perspective', () =>
    expect(explain(STALEMATE_CASE, OPP).why).toBe('This stalemates you — the game is a draw instead of a win.'));

  test('three attackers → "3 times"', () => {
    // Black knight on f6 is a third attacker of d5.
    const m = buildCase({
      fenBefore: '4k3/8/2p1pn2/8/8/2N5/8/3R2K1 w - - 0 1',
      played: 'c3d5',
      evalBefore: { cp: 100 }, evalAfter: { cp: -200 },
      best: { pv: ['c3e4', 'f6e4'], eval: { cp: 100 } },
      reply: { pv: ['e6d5', 'd1d5', 'c6d5'], eval: { cp: -200 } },
    });
    expect(explain(m, P).why).toMatch(/it's attacked 3 times but defended only once\.$/);
  });
});

describe('better clause: fork', () => {
  test('best move is a fork that wins material', () => {
    const e = explain(MISSED_FORK_CASE, P);
    expect(e.motif).toBe('positional');
    expect(e.better).toBe("Better was Nc7+ (+6.0). It forks your opponent's king and rook.");
  });

  test('fork reason, opponent perspective', () =>
    expect(explain(MISSED_FORK_CASE, OPP).better).toBe('Better was Nc7+ (+6.0). It forks your king and rook.'));

  test('no fork claim when the best line wins < 2 points', () => {
    // Same position, but the engine line stops after Nc7+ Kd7: no material won, so no fork claim.
    const m = { ...MISSED_FORK_CASE, bestLines: [{ ...MISSED_FORK_CASE.bestLines[0], pv: ['b5c7', 'e8d7'] }] };
    expect(explain(m, P).better).toBe('Better was Nc7+ (+6.0). Engine line: Nc7+ Kd7.');
  });
});

describe('review fixes', () => {
  test('mistake/blunder fallback says "much worse"', () => {
    expect(FAKE_FORK_CASE.label).toBe('mistake');
    expect(explain(FAKE_FORK_CASE, P).why)
      .toBe('Nothing is lost right away, but the engine rates this position much worse for you. Its main line is: Qd7+ Kxd7.');
  });

  test('zero shown as 0.0', () => expect(explain(FAKE_FORK_CASE, P).cost).toBe('0.0 → −1.5. You\'re now worse.'));

  test('stalemate from a position that was not winning', () => {
    const m = { ...STALEMATE_CASE, evalBefore: { cp: 0 } };
    expect(explain(m, P).why).toBe('This stalemates your opponent, so the game ends in a draw.');
    expect(explain(m, OPP).why).toBe('This stalemates you, so the game ends in a draw.');
  });

  test('allowed mate with a truncated PV: no line shown', () => {
    const m = { ...ALLOW_MATE_CASE, replyLine: { ...ALLOW_MATE_CASE.replyLine!, eval: { mate: 3 }, pv: ['c4b5'] } };
    const e = explain(m, P);
    expect(e.motif).toBe('allowed-mate');
    expect(e.why).toBe('This allows checkmate in 3.');
  });

  test('missed mate with a truncated PV: no line shown in why or better', () => {
    const m = {
      ...MISSED_MATE_CASE,
      evalBefore: { mate: 2 },
      bestLines: [{ ...MISSED_MATE_CASE.bestLines[0], eval: { mate: 2 }, pv: ['d2d3'] }],
    };
    const e = explain(m, P);
    expect(e.why).toBe('You had checkmate in 2.');
    expect(e.better).toBe('Better was d3 (M2). It leads to checkmate in 2.');
  });

  test('illegal best move: no better sentence and no best arrow, no throw', () => {
    const m = { ...POSITIONAL_CASE, bestLines: [{ ...POSITIONAL_CASE.bestLines[0], pv: ['a1a8'] }] };
    const e = explain(m, P);
    expect(e.better).toBe('');
    expect(e.arrows.map(a => a.kind)).toEqual(['played', 'reply']);
  });
});
