import { describe, expect, test } from 'vitest';
import {
  attackers, capturedOnReply, defenders, findFork, findPin, mateIn, materialSwing,
} from '../../src/explain/detectors';
import { START_FEN, playLine } from '../../src/chess/notation';

const QH5 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3';

describe('materialSwing', () => {
  test('Qxe5+ Nxe5 loses 8 for white', () => expect(materialSwing(QH5, ['h5e5', 'c6e5'], 'w')).toBe(-8));

  test('same line is +8 from black POV', () => expect(materialSwing(QH5, ['h5e5', 'c6e5'], 'b')).toBe(8));

  // 1.e4 d5 2.Nf3 Nf6 3.Nc3 dxe4 (capture at ply 6) 4.Nxe4 (ply 7 recapture) Nxe4 (ply 8)
  const LINE = ['e2e4', 'd7d5', 'g1f3', 'g8f6', 'b1c3', 'd5e4', 'c3e4', 'f6e4'];

  test('recapture extension: line ends on capture at ply 6 -> 7th ply counted, 8th not', () => {
    expect(materialSwing(START_FEN, LINE.slice(0, 6), 'w')).toBe(-1);
    expect(materialSwing(START_FEN, LINE, 'w')).toBe(0);
  });

  test('no extension when ply maxPlies is not a capture', () => {
    // with maxPlies 5 the 5th ply (Nc3) is quiet, so dxe4 is not played
    expect(materialSwing(START_FEN, LINE, 'w', 5)).toBe(0);
    // with maxPlies 4 nothing is captured either
    expect(materialSwing(START_FEN, LINE, 'w', 4)).toBe(0);
  });

  test('stops early at an illegal move', () => {
    // second move is illegal (white queen cannot be played by black); rest ignored
    expect(materialSwing(QH5, ['h5e5', 'h5e5', 'c6e5'], 'w')).toBe(1);
  });

  test('empty line is 0', () => expect(materialSwing(QH5, [], 'w')).toBe(0));
});

describe('mateIn', () => {
  test('mateIn', () => { expect(mateIn({ mate: 2 }, 'w')).toBe(2); expect(mateIn({ mate: 2 }, 'b')).toBeNull(); });
  test('black mates', () => { expect(mateIn({ mate: -3 }, 'b')).toBe(3); expect(mateIn({ mate: -3 }, 'w')).toBeNull(); });
  test('cp eval and mate 0 are null', () => {
    expect(mateIn({ cp: 500 }, 'w')).toBeNull();
    expect(mateIn({ mate: 0, matedSide: 'b' }, 'w')).toBeNull();
  });
});

describe('capturedOnReply', () => {
  test('capturedOnReply finds the queen', () => {
    const after = playLine(QH5, ['h5e5'])[0];
    expect(capturedOnReply(after, 'c6e5')).toEqual({ piece: 'q', square: 'e5' });
  });
  test('quiet reply is null', () => expect(capturedOnReply(QH5, 'h5h4')).toBeNull());
  test('illegal reply is null', () => expect(capturedOnReply(QH5, 'e8e1')).toBeNull());
  test('en passant reports the captured pawn square', () =>
    expect(capturedOnReply('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'e5d6')).toEqual({ piece: 'p', square: 'd5' }));
});

describe('attackers / defenders', () => {
  test('attackers of e5 in QH5', () => {
    expect(attackers(QH5, 'e5', 'w')).toEqual(['h5']);
    expect(attackers(QH5, 'e5', 'b').sort()).toEqual(['c6']);
  });
  test('defenders ignore whose turn it is and exclude the piece itself', () => {
    // black pawn e5 defended by Nc6 even though it is white's turn
    expect(defenders(QH5, 'e5', 'b')).toEqual(['c6']);
    // white queen h5 has no defenders
    expect(defenders(QH5, 'h5', 'w')).toEqual([]);
  });
});

describe('findFork', () => {
  test('knight fork king + rook', () =>
    expect(findFork('r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', 'c7')).toEqual({
      attacker: 'n', targets: expect.arrayContaining([{ piece: 'k', square: 'e8' }, { piece: 'r', square: 'a8' }]) }));

  test('no fork when targets are defended pawns', () =>
    expect(findFork('3k4/2p1p3/8/3N4/8/8/8/4K3 w - - 0 1', 'd5')).toBeNull());

  test('no fork when targets are defended and worth the same as the attacker', () =>
    // Nd5 attacks Bc7 (defended by Kd7) and Nf6 (defended by pawn g7)
    expect(findFork('8/2bk2p1/5n2/3N4/8/8/8/4K3 w - - 0 1', 'd5')).toBeNull());

  test('one qualifying target is not a fork', () =>
    // Nd5 attacks Rc7 (worth more) and the pawn e7 defended by the king
    expect(findFork('3k4/2r1p3/8/3N4/8/8/8/4K3 w - - 0 1', 'd5')).toBeNull());

  test('undefended equal-value targets count', () =>
    expect(findFork('7k/2b5/5n2/3N4/8/8/8/4K3 w - - 0 1', 'd5')).toEqual({
      attacker: 'n', targets: expect.arrayContaining([{ piece: 'b', square: 'c7' }, { piece: 'n', square: 'f6' }]) }));

  test('pawn fork of two knights', () =>
    expect(findFork('4k3/8/8/2n1n3/3P4/8/8/4K3 w - - 0 1', 'd4')).toEqual({
      attacker: 'p', targets: expect.arrayContaining([{ piece: 'n', square: 'c5' }, { piece: 'n', square: 'e5' }]) }));

  test('pawn push square does not count as a target', () =>
    // d4 attacks Nc5 only; Rd5 is directly ahead (not attacked)
    expect(findFork('4k3/8/8/2nr4/3P4/8/8/4K3 w - - 0 1', 'd4')).toBeNull());

  test('empty square is null', () => expect(findFork(QH5, 'e3')).toBeNull());
});

describe('findPin', () => {
  test('bishop pins knight to king', () =>
    expect(findPin('4k3/8/2n5/8/B7/8/8/4K3 b - - 0 1', 'a4')).toMatchObject({
      pinned: { piece: 'n', square: 'c6' }, behind: { piece: 'k', square: 'e8' } }));

  test('rook pins knight to queen', () =>
    expect(findPin('3qk3/8/8/3n4/8/8/8/3RK3 w - - 0 1', 'd1')).toEqual({
      pinned: { piece: 'n', square: 'd5' }, behind: { piece: 'q', square: 'd8' } }));

  test('no pin when the piece behind is less valuable', () =>
    expect(findPin('7k/3p4/2n5/8/B7/8/8/K7 w - - 0 1', 'a4')).toBeNull());

  test('no pin when the piece behind is equal value', () =>
    expect(findPin('7k/3b4/2n5/8/B7/8/8/K7 w - - 0 1', 'a4')).toBeNull());

  test('no pin when the piece behind is your own', () =>
    expect(findPin('7k/3Q4/2n5/8/B7/8/8/K7 w - - 0 1', 'a4')).toBeNull());

  test('a bishop does not pin along a file', () =>
    expect(findPin('3qk3/8/8/3n4/8/8/8/3BK3 w - - 0 1', 'd1')).toBeNull());

  test('a knight is not a pinner', () =>
    expect(findPin('4k3/8/2n5/8/N7/8/8/4K3 w - - 0 1', 'a4')).toBeNull());
});
