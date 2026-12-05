import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import Board, { boardImage, destsFor, isPromotion } from '../../src/ui/components/Board';

/* chessground draws into the DOM with measured sizes, which jsdom lacks; a stand-in records its config. */
type Cfg = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const cg = vi.hoisted(() => ({
  initial: null as Cfg | null,
  sets: [] as Cfg[],
  premove: null as null | (() => void),
  shapesCleared: 0,
}));
vi.mock('chessground', () => ({
  Chessground: (_el: HTMLElement, config: Cfg) => {
    cg.initial = config;
    return {
      set: (c: Cfg) => { cg.sets.push(c); },
      setShapes: () => { cg.shapesCleared++; },
      playPremove: () => { cg.premove?.(); return !!cg.premove; },
      destroy: () => {},
    };
  },
}));
vi.mock('chessground/assets/chessground.base.css', () => ({}));

const last = (): Cfg => cg.sets[cg.sets.length - 1] ?? cg.initial!;
const userMove = (from: string, to: string, meta: Cfg = {}) =>
  act(() => { cg.initial!.movable.events.after(from, to, meta); });

const PROMO = '8/4P3/8/8/8/8/8/k6K w - - 0 1';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

beforeEach(() => { cg.initial = null; cg.sets = []; cg.premove = null; cg.shapesCleared = 0; });

describe('Board', () => {
  test('isPromotion detects only legal promotion moves', () => {
    expect(isPromotion(PROMO, 'e7', 'e8')).toBe(true);
    expect(isPromotion(START, 'e2', 'e4')).toBe(false);
  });

  test('destsFor lists every legal destination by origin', () => {
    const d = destsFor(START);
    expect(d.get('e2')).toEqual(['e3', 'e4']);
    expect(d.get('g1')?.sort()).toEqual(['f3', 'h3']);
    expect(d.has('e7')).toBe(false);
  });

  test('the squares are one crisp SVG in the theme colours', () => {
    const img = decodeURIComponent(boardImage('#eee', '#333'));
    expect(img).toContain('shape-rendering="crispEdges"');
    expect(img).toContain('fill="#eee"');
    expect(img).toContain('fill="#333"');
  });

  test('a normal move goes to onMove; a refused one puts the pieces back', () => {
    const onMove = vi.fn(() => false);
    render(<Board fen={START} orientation="white" onMove={onMove} />);
    userMove('e2', 'e4');
    expect(onMove).toHaveBeenCalledWith('e2', 'e4', undefined);
    expect(last().fen).toBe(START);
  });

  test('the side to move can move and its legal moves are shown (on click and while dragging)', () => {
    render(<Board fen={START} orientation="white" onMove={() => true} />);
    const c = last();
    expect(c.movable.color).toBe('white');
    expect(c.movable.dests.get('e2')).toEqual(['e3', 'e4']);
    expect(c.movable.showDests).toBe(true);
    expect(c.draggable.enabled).toBe(true);
  });

  test('promotion opens the picker and choosing knight fires onMove', () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={PROMO} orientation="white" onMove={onMove} />);
    userMove('e7', 'e8');
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Choose promotion piece' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Knight' }));
    expect(onMove).toHaveBeenCalledWith('e7', 'e8', 'n');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('cancelling a promotion restores the position; the picker clears when the fen changes', () => {
    const { rerender } = render(<Board fen={PROMO} orientation="white" onMove={() => true} />);
    userMove('e7', 'e8');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(last().fen).toBe(PROMO);
    userMove('e7', 'e8');
    rerender(<Board fen={START} orientation="white" onMove={() => true} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('with a player colour, the user keeps their pieces on the opponent turn (premoves)', () => {
    render(<Board fen={AFTER_E4} orientation="white" onMove={() => true} playerColor="white" />);
    expect(last().movable.color).toBe('white');
    expect(last().turnColor).toBe('black');
    expect(last().premovable.enabled).toBe(true);
  });

  test('a stored premove is played when the turn comes back', () => {
    const onMove = vi.fn(() => true);
    const { rerender } = render(<Board fen={AFTER_E4} orientation="white" onMove={onMove} playerColor="white" />);
    cg.premove = () => cg.initial!.movable.events.after('d2', 'd4', { premove: true });
    act(() => { rerender(<Board fen={AFTER_E5} orientation="white" onMove={onMove} playerColor="white" />); });
    expect(onMove).toHaveBeenCalledWith('d2', 'd4', undefined);
  });

  test('premoved promotions auto-queen', () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={PROMO} orientation="white" onMove={onMove} playerColor="white" />);
    userMove('e7', 'e8', { premove: true });
    expect(onMove).toHaveBeenCalledWith('e7', 'e8', 'q');
  });

  test('not draggable: no moves and no premoves', () => {
    render(<Board fen={START} orientation="white" onMove={() => true} draggable={false} playerColor="white" />);
    expect(last().movable.color).toBeUndefined();
    expect(last().premovable.enabled).toBe(false);
  });

  test('last move, highlights and check go to chessground', () => {
    render(<Board fen="4k3/8/8/8/8/8/4q3/4K3 w - - 0 1" orientation="black" highlights={{ e1: 'played' }}
      lastMove={{ from: 'e2', to: 'e1' }} />);
    const c = last();
    expect(c.orientation).toBe('black');
    expect(c.lastMove).toEqual(['e2', 'e1']);
    expect(c.check).toBe('white');
    expect(c.highlight.custom.get('e1')).toBe('hl-played');
  });

  test('analysis arrows are auto shapes in their colours', () => {
    render(<Board fen={START} orientation="white" arrows={[{ from: 'e2', to: 'e4', kind: 'best' }]} />);
    expect(last().drawable.autoShapes).toEqual([{ orig: 'e2', dest: 'e4', brush: 'best' }]);
    expect(cg.initial!.drawable.brushes.best.color).toBe('#30a46c');
  });

  test('planning marks clear when the position changes; userMarks=false turns them off', () => {
    const { rerender } = render(<Board fen={START} orientation="white" />);
    expect(last().drawable.enabled).toBe(true);
    rerender(<Board fen={AFTER_E4} orientation="white" />);
    expect(cg.shapesCleared).toBe(1);
    rerender(<Board fen={AFTER_E4} orientation="white" userMarks={false} />);
    expect(last().drawable.enabled).toBe(false);
  });
});
