import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { EngineLine } from '../../src/analysis/types';
import type { Engine } from '../../src/engine/engine';
import { store } from '../../src/storage/db';
import PlayPage from '../../src/ui/pages/PlayPage';

// Drag and drop is impractical in jsdom: stand in a Board that exposes onMove as buttons.
vi.mock('../../src/ui/components/Board', () => ({
  default: ({ onMove, fen }: { onMove: (f: string, t: string) => boolean; fen: string }) => (
    <div data-testid="board" data-fen={fen}>
      <button onClick={() => onMove('f2', 'f3')}>play f3</button>
      <button onClick={() => onMove('g2', 'g4')}>play g4</button>
    </div>
  ),
}));

const line = (uci: string): EngineLine => ({ multipv: 1, depth: 1, eval: { cp: 0 }, pv: [uci] });

class ScriptedEngine implements Engine {
  private i = 0;
  constructor(private script: string[]) {}
  async analyse() { return [line(this.script[this.i++])]; }
  async bestMove() { return this.script[this.i++]; }
  setOption() {}
  newGame() {}
  dispose() {}
}

beforeEach(async () => { await clear(store); });

describe('PlayPage', () => {
  test('shows board and level control, and offers review after checkmate', async () => {
    const navigate = vi.fn();
    render(<PlayPage engine={new ScriptedEngine(['e7e5', 'd8h4'])} navigate={navigate} />);

    // Level 10 never plays a random move, so the scripted replies are deterministic.
    fireEvent.change(screen.getByRole('slider', { name: 'Level' }), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(screen.getByTestId('board')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Level' })).toBeInTheDocument();
    expect(screen.queryByText('Review this game')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('play f3'));
    await waitFor(() => expect(screen.getByRole('list', { name: 'Move list' })).toHaveTextContent('e5'));
    fireEvent.click(screen.getByText('play g4'));

    const review = await screen.findByRole('button', { name: 'Review this game' });
    expect(screen.getByText('Checkmate. You lost.')).toBeInTheDocument();
    fireEvent.click(review);
    expect(navigate).toHaveBeenCalledWith({ name: 'review', gameId: expect.stringMatching(/^play:/) });
  });
});
