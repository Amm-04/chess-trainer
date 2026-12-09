import { describe, expect, test } from 'vitest';
import type { EngineLine, Eval } from '../../src/analysis/types';
import {
  buildMove, criticalMoment, feedbackFor, firstTryOf, hintLadder, nullMoveFen, pausesOn, reportOf, threatFrom,
} from '../../src/train/coach';

const L = (pv: string[], ev: Eval, multipv = 1): EngineLine => ({ multipv, depth: 14, eval: ev, pv });

// 1.e4 e5 2.Bc4 Nc6 3.Qh5, Black to move: ...Nf6?? allows Qxf7#
const BEFORE_NF6 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';
// the same position after 3...Nf6, White to mate
const MATE_IN_ONE = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const beforeLines = [L(['g7g6', 'h5f3'], { cp: 20 }), L(['d8e7', 'b1c3'], { cp: 40 }, 2)];

describe('buildMove and feedbackFor', () => {
  test('a move that allows mate is a blunder, explained with red, green and orange arrows', () => {
    const m = buildMove(BEFORE_NF6, 'g8f6', beforeLines, [L(['h5f7'], { mate: 1 })], 6);
    expect(m.label).toBe('blunder');
    expect(m.san).toBe('Nf6');
    const f = feedbackFor(m);
    expect(f.headline).toMatch(/^Blunder\./);
    expect(f.why).toContain('checkmate');
    expect(f.arrows.map(a => a.kind)).toEqual(['played', 'best', 'reply']);
    expect(f.legend.map(l => [l.kind, l.san])).toEqual([['played', 'Nf6'], ['best', 'g6'], ['reply', 'Qxf7#']]);
  });

  test('the engine move is Best, with no arrows', () => {
    const m = buildMove(BEFORE_NF6, 'g7g6', beforeLines, [L(['h5f3'], { cp: 20 })], 6);
    expect(m.label).toBe('best');
    expect(feedbackFor(m)).toEqual({ label: 'best', headline: 'Best move.', arrows: [], legend: [] });
  });

  test('a Good move names the top choice with a green arrow', () => {
    const m = buildMove(BEFORE_NF6, 'd8e7', beforeLines, [L(['b1c3'], { cp: 40 })], 6);
    expect(m.label).toBe('good');
    const f = feedbackFor(m);
    expect(f.headline).toBe("Good move. The engine's top choice was g6.");
    expect(f.arrows).toEqual([{ from: 'g7', to: 'g6', kind: 'best' }]);
  });

  test('a mating move ends the game with no reply line and is Best', () => {
    const m = buildMove(MATE_IN_ONE, 'h5f7', [L(['h5f7'], { mate: 1 })], [], 7);
    expect(m.label).toBe('best');
    expect(m.replyLine).toBeUndefined();
    expect(m.evalAfter).toEqual({ mate: 0, matedSide: 'b' });
  });
});

describe('pausesOn', () => {
  test.each([
    ['guide', 'inaccuracy', true], ['guide', 'good', false], ['coach', 'inaccuracy', false],
    ['coach', 'mistake', true], ['coach', 'blunder', true], ['quiet', 'blunder', false],
  ] as const)('%s on %s → %s', (style, label, want) => expect(pausesOn(style, label)).toBe(want));
});

describe('criticalMoment', () => {
  test('a mate for the user', () => {
    expect(criticalMoment(MATE_IN_ONE, [L(['h5f7'], { mate: 1 })], 'w')?.kind).toBe('mate');
  });
  test('only one move holds', () => {
    const lines = [L(['e2e4'], { cp: 0 }), L(['e2e3'], { cp: -500 }, 2)];
    expect(criticalMoment(START, lines, 'w')?.kind).toBe('only-move');
  });
  test('a quiet position is not critical', () => {
    const lines = [L(['e2e4'], { cp: 30 }), L(['d2d4'], { cp: 25 }, 2)];
    expect(criticalMoment(START, lines, 'w')).toBeNull();
  });
});

describe('hintLadder', () => {
  test('idea, then the piece, then the move as a blue arrow', () => {
    const hints = hintLadder(MATE_IN_ONE, [L(['h5f7'], { mate: 1 })], 'w');
    expect(hints).toHaveLength(3);
    expect(hints[0].text).toMatch(/checkmate/i);
    expect(hints[1]).toEqual({ text: 'Move your queen on h5.', square: 'h5' });
    expect(hints[2].arrow).toEqual({ from: 'h5', to: 'f7', kind: 'hint' });
    expect(hints[2].text).toBe('Play Qxf7#.');
  });
  test('no lines, no hints', () => expect(hintLadder(START, [], 'w')).toEqual([]));
});

describe('nullMoveFen and threatFrom', () => {
  test('passes the move and clears en passant', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    expect(nullMoveFen(afterE4)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1');
  });
  test('no null move while in check', () => {
    expect(nullMoveFen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBeNull();
  });
  test('reports a mate threat with an orange arrow', () => {
    const nullFen = nullMoveFen(BEFORE_NF6)!;
    const t = threatFrom(nullFen, [L(['h5f7'], { mate: 1 })], 'b');
    expect(t).toEqual({ san: 'Qxf7#', text: 'Your opponent threatens Qxf7#, checkmate.', arrow: { from: 'h5', to: 'f7', kind: 'threat' } });
  });
  test('no threat in a quiet line', () => {
    expect(threatFrom(nullMoveFen(BEFORE_NF6)!, [L(['b1c3'], { cp: 50 })], 'b')).toBeNull();
  });
});

describe('reportOf', () => {
  test('counts first tries and picks the costliest error', () => {
    const blunder = buildMove(BEFORE_NF6, 'g8f6', beforeLines, [L(['h5f7'], { mate: 1 })], 6);
    const best = buildMove(BEFORE_NF6, 'g7g6', beforeLines, [L(['h5f3'], { cp: 20 })], 6);
    const tries = [firstTryOf(best, feedbackFor(best)), firstTryOf(blunder, feedbackFor(blunder))];
    const r = reportOf(tries, 1, 2);
    expect(r.counts).toEqual({ best: 1, good: 0, inaccuracy: 0, mistake: 0, blunder: 1 });
    expect(r.biggest?.san).toBe('Nf6');
    expect(r.retries).toBe(1);
    expect(r.hints).toBe(2);
    expect(r.accuracy).toBeLessThan(100);
  });
});
