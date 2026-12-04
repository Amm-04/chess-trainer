import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { endReason, importPgnText, parseGame, splitPgn, userColor } from '../../src/import/pgn';
import type { ImportedGame } from '../../src/import/pgn';

const fx = (n: string) => readFileSync(`tests/fixtures/pgn/${n}.pgn`, 'utf8').split('\r\n').join('\n');
const CHESSCOM = fx('chesscom');
const LICHESS = fx('lichess');
const CHESS960 = fx('chess960');
const ILLEGAL = fx('illegal');
const [GOOD, GOOD2] = splitPgn(CHESSCOM);
const ok = (pgn: string, src: ImportedGame['source'] = 'paste') => (parseGame(pgn, src) as { game: ImportedGame }).game;

describe('splitPgn', () => {
  test('splits two games separated by blank lines', () => expect(splitPgn(CHESSCOM)).toHaveLength(2));
  test('handles CRLF, extra blank lines and surrounding whitespace', () => {
    const t = '  \r\n\r\n' + CHESSCOM.replace(/\n/g, '\r\n').replace('\r\n\r\n[Event', '\r\n\r\n\r\n\r\n[Event') + '\r\n\r\n  ';
    const parts = splitPgn(t);
    expect(parts).toHaveLength(2);
    expect(parts[0]).not.toContain('\r');
    expect(parts[1].startsWith('[Event')).toBe(true);
  });
  test('headerless movetext is one game', () => {
    expect(splitPgn('1. e4 e5 2. Nf3')).toHaveLength(1);
    const g = ok('1. e4 e5 2. Nf3');
    expect(g.sanMoves).toEqual(['e4', 'e5', 'Nf3']);
    expect(g.white).toBe('?');
  });
  test('empty text gives no games', () => expect(splitPgn('  \n ')).toEqual([]));
});

describe('parseGame', () => {
  test('parses clock comments across wrapped lines', () => {
    const g = ok(GOOD);
    expect(g.sanMoves).toEqual(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']);
    expect(g.site).toBe('chess.com');
    expect(g.timeControl).toBe('600');
    expect(g.whiteElo).toBe('1200');
    expect(g.date).toBe('2026.11.29');
  });
  test('handles comments, NAGs and variations', () => {
    const g = ok(LICHESS, 'file');
    expect(g.sanMoves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(g.source).toBe('file');
    expect(g.site).toBe('lichess');
  });
  test('nested variations are removed', () => {
    const g = ok('[White "a"]\n[Black "b"]\n\n1. e4 (1. d4 (1. c4) d5) e5 $2 {x} 2. Nf3 *');
    expect(g.sanMoves).toEqual(['e4', 'e5', 'Nf3']);
  });
  test('lichess id from GameId', () => expect(ok(LICHESS, 'file').id).toBe('lichess:mWVsAAAA'));
  test('lichess id from Site url when GameId missing', () => {
    const p = LICHESS.replace('[GameId "mWVsAAAA"]\n', '').replace('lichess.org/mWVsAAAA', 'lichess.org/game/zzzz9999');
    expect(ok(p).id).toBe('lichess:zzzz9999');
  });
  test('chess.com id from Link header', () => {
    const p = GOOD.replace('[Round "-"]', '[Link "https://www.chess.com/game/live/123"]');
    expect(ok(p).id).toBe('chesscom:123');
  });
  test('falls back to hash id, stable across imports', () => {
    expect(ok(GOOD).id).toMatch(/^hash:/);
    expect(ok(GOOD, 'paste').id).toBe(ok(GOOD, 'file').id);
    expect(ok(GOOD).id).not.toBe(ok(GOOD2).id);
  });
  test('variant and setup games are skipped', () => {
    expect(parseGame(CHESS960, 'paste')).toEqual({ error: 'Skipped: non-standard start position or variant' });
    const fen = '[White "a"]\n[Black "b"]\n[FEN "8/8/8/8/8/8/4K3/k7 w - - 0 1"]\n\n1. Kd2 *';
    expect(parseGame(fen, 'paste')).toHaveProperty('error');
  });
  test('illegal move error names the move and number', () => {
    const r = parseGame(ILLEGAL, 'paste') as { error: string };
    expect(r.error).toBe("illegal move 'Qxf9' at move 3");
  });
  test('black move numbers written "12. ... Nc6" or "2. ...Nc6" are accepted', () => {
    expect(ok('1. e4 e5 2. Nf3 2. ... Nc6 3. Bb5 *').sanMoves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    expect(ok('1. e4 1. ...e5 2. Nf3 *').sanMoves).toEqual(['e4', 'e5', 'Nf3']);
  });
  test('site other, date prefers UTCDate', () => {
    const g = ok('[Site "Club"]\n[Date "2020.01.01"]\n[UTCDate "2020.02.02"]\n\n1. e4 *');
    expect(g.site).toBe('other');
    expect(g.date).toBe('2020.02.02');
  });
});

describe('importPgnText', () => {
  test('illegal move gives error, others still import', () => {
    const r = importPgnText(GOOD + '\n\n' + ILLEGAL, 'paste');
    expect(r.games).toHaveLength(1);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].index).toBe(1);
    expect(r.errors[0].error).toMatch(/^Game 2: illegal move 'Qxf9'/);
  });
  test('garbage text gives error, no throw', () => {
    const r = importPgnText('hello', 'paste');
    expect(r.errors).toHaveLength(1);
    expect(r.games).toHaveLength(0);
  });
  test('games with no moves (aborted) are counted as empty, not errors', () => {
    const aborted = '[White "a"]\n[Black "b"]\n[Result "*"]\n\n*';
    const r = importPgnText([GOOD, aborted, aborted.replace('"a"', '"c"')].join('\n\n'), 'paste');
    expect(r.games).toHaveLength(1);
    expect(r.errors).toEqual([]);
    expect(r.empty).toBe(2);
  });
  test('same game imported twice has same id and is de-duplicated', () => {
    const r = importPgnText(GOOD + '\n\n' + GOOD, 'paste');
    expect(r.games).toHaveLength(1);
    expect(ok(GOOD).id).toBe(ok(GOOD).id);
  });
});

describe('userColor', () => {
  const g = ok(LICHESS);
  const L = (lichess: string[] = [], chesscom: string[] = []) => ({ chesscom, lichess });
  test('matches case-insensitively', () => expect(userColor(g, L(['delta_test']))).toBe('b'));
  test('white side', () => expect(userColor(g, L(['GAMMA_TEST']))).toBe('w'));
  test('uses the username for the matching site only', () => {
    expect(userColor(g, L([], ['gamma_test']))).toBeNull();
    expect(userColor(ok(GOOD), L(['alphatest'], ['betatest']))).toBe('b');
  });
  test('play games: user is the side named You', () => {
    const w = { ...g, source: 'play' as const, white: 'You', black: 'Stockfish level 3' };
    expect(userColor(w, L())).toBe('w');
    expect(userColor({ ...w, white: 'Stockfish level 3', black: 'You' }, L())).toBe('b');
  });
  test('no match gives null', () => expect(userColor(g, L())).toBeNull());
  test('userColor matches any listed name, case-insensitive', () => {
    expect(userColor(ok(GOOD), { chesscom: ['old_alice', 'BETATEST'], lichess: [] })).toBe('b');
    expect(userColor(ok(GOOD), { chesscom: ['old_alice'], lichess: [] })).toBeNull();
  });
});

describe('endReason', () => {
  const tagged = (termination: string | undefined, sanMoves = ['e4', 'e5']) =>
    ({ termination, sanMoves } as ImportedGame);
  test.each([
    ['alice won on time', 'timeout'],
    ['Time forfeit', 'timeout'],
    ['bob won by resignation', 'resignation'],
    ['Game drawn by repetition', 'repetition'],
    ['Game drawn by agreement', 'agreement'],
    ['Game drawn by stalemate', 'stalemate'],
    ['Game drawn by insufficient material', 'insufficient'],
    ['Game drawn by the fifty-move rule', 'fifty-move'],
    ['Abandoned', 'abandoned'],
    ['Normal', 'other'],
  ])('%s -> %s', (t, expected) => expect(endReason(tagged(t))).toBe(expected));
  test('a last SAN ending in # is checkmate whatever the tag says', () => {
    expect(endReason(tagged('alice won by checkmate', ['e4', 'Qh7#']))).toBe('checkmate');
    expect(endReason(tagged(undefined, ['e4', 'Qh7#']))).toBe('checkmate');
  });
  test('no termination and no mate is other', () => expect(endReason(tagged(undefined))).toBe('other'));
  test('parseGame keeps the Termination tag', () => {
    const g = ok('[Termination "bob won by resignation"]\n[Result "0-1"]\n\n1. e4 e5 0-1');
    expect(g.termination).toBe('bob won by resignation');
  });
});
