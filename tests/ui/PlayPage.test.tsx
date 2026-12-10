import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { clear } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { EngineLine } from '../../src/analysis/types';
import type { Engine } from '../../src/engine/engine';
import { engineHeld } from '../../src/engine/foreground';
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

beforeEach(async () => { localStorage.clear(); await clear(store); });
afterEach(cleanup);

/** Level 10 never plays a random move, so the scripted replies are deterministic. */
function setLevel10() {
  fireEvent.keyDown(screen.getByRole('slider', { name: 'Level' }), { key: 'End' });
  expect(screen.getByRole('slider', { name: 'Level' })).toHaveAttribute('aria-valuenow', '10');
}

describe('PlayPage', () => {
  test('the − and + buttons step the level and stop at 1 and 10', () => {
    render(<PlayPage engine={() => new ScriptedEngine([])} navigate={vi.fn()} />);
    const slider = () => screen.getByRole('slider', { name: 'Level' });
    const lower = screen.getByRole('button', { name: 'Lower level' });
    const raise = screen.getByRole('button', { name: 'Raise level' });
    expect(lower).toBeDisabled();
    fireEvent.click(raise);
    fireEvent.click(raise);
    expect(slider()).toHaveAttribute('aria-valuenow', '3');
    fireEvent.click(lower);
    expect(slider()).toHaveAttribute('aria-valuenow', '2');
    setLevel10();
    expect(raise).toBeDisabled();
  });

  test('shows board and level control, and offers review after checkmate', async () => {
    const navigate = vi.fn();
    render(<PlayPage engine={() => new ScriptedEngine(['e7e5', 'd8h4'])} navigate={navigate} />);

    setLevel10();
    fireEvent.click(screen.getByRole('button', { name: 'Unlimited' }));
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(screen.getByTestId('board')).toBeInTheDocument();
    expect(screen.getByText('Stockfish · Level 10')).toBeInTheDocument();
    expect(screen.queryByText('Review this game')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('play f3'));
    await waitFor(() => expect(screen.getByRole('list', { name: 'Move list' })).toHaveTextContent('e5'));
    fireEvent.click(screen.getByText('play g4'));

    const dialog = await screen.findByRole('dialog');
    const review = await within(dialog).findByRole('button', { name: 'Review this game' });
    expect(within(dialog).getByRole('heading', { name: 'You lost' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('by checkmate');
    fireEvent.click(review);
    expect(navigate).toHaveBeenCalledWith({ name: 'review', gameId: expect.stringMatching(/^play:/) });
  });

  test('holds the engine only while a game is in progress, including between moves', async () => {
    render(<PlayPage engine={() => new ScriptedEngine(['e7e5', 'd8h4'])} navigate={vi.fn()} />);
    expect(engineHeld()).toBe(false); // the setup screen leaves it to the background analyzer
    setLevel10();
    fireEvent.click(screen.getByRole('button', { name: 'Unlimited' }));
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(engineHeld()).toBe(true);
    fireEvent.click(screen.getByText('play f3'));
    await waitFor(() => expect(screen.getByRole('list', { name: 'Move list' })).toHaveTextContent('e5'));
    expect(engineHeld()).toBe(true); // the user's turn: still held
    fireEvent.click(screen.getByText('play g4'));
    await screen.findByRole('dialog');
    expect(engineHeld()).toBe(false);
  });

  test('choosing 3+2 then New game shows two clocks reading 3:00', () => {
    render(<PlayPage engine={() => new ScriptedEngine([])} navigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '3+2' }));
    expect(screen.getByRole('button', { name: '3+2' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    const clocks = screen.getAllByRole('timer');
    expect(clocks).toHaveLength(2);
    for (const c of clocks) expect(c).toHaveTextContent('3:00');
  });

  test('a custom time control uses the minutes and increment entered', () => {
    render(<PlayPage engine={() => new ScriptedEngine([])} navigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('Minutes'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Increment (seconds)'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    for (const c of screen.getAllByRole('timer')) expect(c).toHaveTextContent('7:00');
  });

  test('Undo is absent in a timed game and present in an Unlimited one', () => {
    render(<PlayPage engine={() => new ScriptedEngine([])} navigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: '5+0' }));
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resign' })).toBeInTheDocument();

    // a finished (resigned) game brings the setup back
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Resign' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'New game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unlimited' }));
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(screen.queryAllByRole('timer')).toHaveLength(0);
  });

  test('resigning (after confirming) shows the game-over dialog with Review this game', async () => {
    render(<PlayPage engine={() => new ScriptedEngine(['e7e5'])} navigate={vi.fn()} />);
    setLevel10();
    fireEvent.click(screen.getByRole('button', { name: 'Unlimited' }));
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    fireEvent.click(screen.getByText('play f3'));
    await waitFor(() => expect(screen.getByRole('list', { name: 'Move list' })).toHaveTextContent('e5'));

    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    const confirm = screen.getByRole('dialog');
    expect(confirm).toHaveTextContent('Resign this game?');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Resign' }));

    const over = await screen.findByRole('dialog');
    expect(within(over).getByRole('heading', { name: 'You lost' })).toBeInTheDocument();
    expect(over).toHaveTextContent('by resignation');
    expect(await within(over).findByRole('button', { name: 'Review this game' })).toBeInTheDocument();
  });

  test('cancelling the resign dialog keeps playing', () => {
    render(<PlayPage engine={() => new ScriptedEngine([])} navigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Unlimited' }));
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep playing' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resign' })).toBeInTheDocument();
  });

  test('F flips the board; the mute toggle flips the muted setting', () => {
    render(<PlayPage engine={() => new ScriptedEngine([])} navigate={vi.fn()} />);
    const top = () => screen.getAllByTestId('player-bar')[0];
    expect(top()).toHaveTextContent('Stockfish');
    fireEvent.keyDown(window, { key: 'f' });
    expect(top()).toHaveTextContent('You');
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }));
    expect(top()).toHaveTextContent('Stockfish');

    const mute = screen.getByRole('button', { name: 'Mute sounds' });
    expect(mute).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(mute);
    expect(screen.getByRole('button', { name: 'Mute sounds' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('icon buttons explain themselves in a tooltip on keyboard focus', async () => {
    render(<PlayPage engine={() => new ScriptedEngine([])} navigate={vi.fn()} />);
    act(() => screen.getByRole('button', { name: 'Flip board' }).focus());
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Flip board (F)');
  });

  test('the level slider shows a strength hint', () => {
    render(<PlayPage engine={() => new ScriptedEngine([])} navigate={vi.fn()} />);
    setLevel10();
    expect(screen.getByText('Full-strength Stockfish.')).toBeInTheDocument();
  });
});

describe('PlayPage training', () => {
  /** Answers every position with its first legal move at 0.00. */
  class FirstMoveEngine implements Engine {
    async analyse(fen: string) {
      const { Chess } = await import('chess.js');
      const m = new Chess(fen).moves({ verbose: true })[0];
      return m ? [{ multipv: 1, depth: 14, eval: { cp: 0 }, pv: [m.from + m.to] }] : [];
    }
    async bestMove(fen: string) { return (await this.analyse(fen))[0]?.pv[0] ?? null; }
    setOption() {}
    newGame() {}
    dispose() {}
  }

  test('Train hides the clock choices, shows coach styles, and the coach rates your move', async () => {
    render(<PlayPage engine={() => new FirstMoveEngine()} navigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Train with a coach' }));
    expect(screen.queryByRole('button', { name: 'Unlimited' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Guide/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Quiet/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Coach/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Start training' }));

    expect(screen.getByRole('heading', { name: 'Training' })).toBeInTheDocument();
    const panel = screen.getByRole('region', { name: 'Coach' });
    await waitFor(() => expect(within(panel).getByRole('button', { name: 'Hint' })).toBeEnabled());
    expect(screen.getByRole('button', { name: /Undo/ })).toBeDisabled(); // nothing to take back yet

    fireEvent.click(screen.getByText('play f3'));
    await waitFor(() => expect(screen.getByRole('list', { name: 'Move list' })).toHaveTextContent(/f3.*\S/));
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Coach' })).getByText(/move/i)).toBeInTheDocument());
  });
});
