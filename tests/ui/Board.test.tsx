import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import Board, { isPromotion } from '../../src/ui/components/Board';

type Opts = { onPieceDrop: (a: { sourceSquare: string; targetSquare: string | null }) => boolean };
const captured = vi.hoisted(() => ({ opts: null as unknown }));
vi.mock('react-chessboard', () => ({
  Chessboard: ({ options }: { options: unknown }) => { captured.opts = options; return <div data-testid="cb" />; },
}));
type ClickOpts = { onSquareClick: (a: { piece: { pieceType: string } | null; square: string }) => void;
  squareStyles: Record<string, { backgroundImage?: string; backgroundColor?: string }> };
const click = (square: string, pieceType: string | null) =>
  (captured.opts as ClickOpts).onSquareClick({ piece: pieceType ? { pieceType } : null, square });
const styles = () => (captured.opts as ClickOpts).squareStyles;
const drop = (from: string, to: string) =>
  (captured.opts as Opts).onPieceDrop({ sourceSquare: from, targetSquare: to });

const PROMO = '8/4P3/8/8/8/8/8/k6K w - - 0 1';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('Board', () => {
  test('isPromotion detects only legal promotion moves', () => {
    expect(isPromotion(PROMO, 'e7', 'e8')).toBe(true);
    expect(isPromotion(START, 'e2', 'e4')).toBe(false);
  });

  test('promotion drop shows the picker and choosing knight fires onMove', () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={PROMO} orientation="white" onMove={onMove} />);
    let accepted = true;
    act(() => { accepted = drop('e7', 'e8'); });
    expect(accepted).toBe(false);
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Choose promotion piece' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Knight' }));
    expect(onMove).toHaveBeenCalledWith('e7', 'e8', 'n');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('normal drop calls onMove directly; picker clears when fen changes', () => {
    const onMove = vi.fn(() => true);
    const { rerender } = render(<Board fen={PROMO} orientation="white" onMove={onMove} />);
    act(() => { drop('e7', 'e8'); });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    rerender(<Board fen={START} orientation="white" onMove={onMove} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => { drop('e2', 'e4'); });
    expect(onMove).toHaveBeenCalledWith('e2', 'e4');
  });

  test('clicking a piece then a target square moves, showing hints in between', () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={START} orientation="white" onMove={onMove} />);
    act(() => { click('e2', 'wP'); });
    expect(styles().e4.backgroundImage).toContain('radial-gradient');
    expect(styles().e2.backgroundColor).toBeTruthy();
    act(() => { click('e4', null); });
    expect(onMove).toHaveBeenCalledWith('e2', 'e4');
  });

  test('clicking elsewhere deselects and the opponent piece is not selectable', () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={START} orientation="white" onMove={onMove} />);
    act(() => { click('e2', 'wP'); });
    act(() => { click('a5', null); });
    expect(styles().e4).toBeUndefined();
    act(() => { click('e7', 'bP'); });
    expect(styles().e5).toBeUndefined();
    expect(onMove).not.toHaveBeenCalled();
  });

  const LAST = 'rgba(255, 213, 79, 0.4)';
  const PLAYED = 'rgba(229, 72, 77, 0.45)';
  const SELECTED = 'rgba(80, 140, 255, 0.5)';

  test('precedence: highlight beats last move, selection beats highlight', () => {
    render(<Board fen={START} orientation="white" onMove={() => true} highlights={{ e2: 'played' }}
      lastMove={{ from: 'e2', to: 'e4' }} />);
    expect(styles().e4.backgroundColor).toBe(LAST);
    expect(styles().e2.backgroundColor).toBe(PLAYED);
    act(() => { click('e2', 'wP'); });
    expect(styles().e2.backgroundColor).toBe(SELECTED);
  });

  test('check glow sits on top of the highlight colour instead of replacing it', () => {
    render(<Board fen="4k3/8/8/8/8/8/4q3/4K3 w - - 0 1" orientation="white" highlights={{ e1: 'played' }}
      lastMove={{ from: 'e2', to: 'e1' }} />);
    expect(styles().e1.backgroundColor).toBe(PLAYED);
    expect(styles().e1.backgroundImage).toContain('radial-gradient(circle, rgba(229, 72, 77, 0.95)');
    expect(styles().e2.backgroundColor).toBe(LAST);
  });

  test('click-to-move promotion opens the picker and Queen fires onMove', () => {
    const onMove = vi.fn(() => true);
    render(<Board fen={PROMO} orientation="white" onMove={onMove} />);
    act(() => { click('e7', 'wP'); });
    act(() => { click('e8', null); });
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Choose promotion piece' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Queen' }));
    expect(onMove).toHaveBeenCalledWith('e7', 'e8', 'q');
  });
});
