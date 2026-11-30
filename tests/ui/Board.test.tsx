import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import Board, { isPromotion } from '../../src/ui/components/Board';

type Opts = { onPieceDrop: (a: { sourceSquare: string; targetSquare: string | null }) => boolean };
const captured = vi.hoisted(() => ({ opts: null as unknown }));
vi.mock('react-chessboard', () => ({
  Chessboard: ({ options }: { options: unknown }) => { captured.opts = options; return <div data-testid="cb" />; },
}));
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
});
