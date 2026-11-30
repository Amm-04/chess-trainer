import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { analyzeGame } from '../../src/analysis/analyzeGame';
import type { MoveLabel } from '../../src/analysis/types';
import MoveList from '../../src/ui/components/MoveList';
import { FakeEngine } from '../fixtures/fakeEngine';
import { SCHOLAR, scholarFixture } from '../fixtures/scholar';

afterEach(() => { cleanup(); });

async function analysed() {
  const { map } = scholarFixture();
  return (await analyzeGame({ gameId: 'g', sanMoves: SCHOLAR, userColor: 'b' }, new FakeEngine(map), { depth: 10 })).moves;
}

describe('MoveList', () => {
  test('renders ?? on the blunder ply and ★ on best moves', async () => {
    const moves = await analysed();
    render(<MoveList sans={SCHOLAR} moves={moves} ply={0} onSelect={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Nf6??' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Qxf7#★' })).toBeInTheDocument();
    expect(screen.getByText('1.')).toBeInTheDocument();
    expect(screen.getByText('4.')).toBeInTheDocument();
  });

  test('one badge per label, none for good moves', async () => {
    const labels: MoveLabel[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder', 'best', 'best'];
    const moves = (await analysed()).map((m, i) => ({ ...m, label: labels[i] }));
    render(<MoveList sans={SCHOLAR} moves={moves} ply={0} onSelect={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'e4★' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'e5' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bc4?!' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nc6?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Qh5??' })).toBeInTheDocument();
  });

  test('unanalysed moves have no badge; current move is marked; click selects a ply', async () => {
    const moves = (await analysed()).slice(0, 2);
    const onSelect = vi.fn();
    render(<MoveList sans={SCHOLAR} moves={moves} ply={3} onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: 'Nf6' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bc4' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'e4★' })).not.toHaveAttribute('aria-current');
    fireEvent.click(screen.getByRole('button', { name: 'Nc6' }));
    expect(onSelect).toHaveBeenCalledWith(4);
  });
});
