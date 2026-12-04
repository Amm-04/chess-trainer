import { useState } from 'react';
import type { Page } from '../../App';
import type { Color } from '../../analysis/types';
import { PRESETS } from '../../chess/timeControl';
import type { Engine } from '../../engine/engine';
import { useHoldEngine } from '../../engine/foreground';
import type { LevelNumber } from '../../engine/levels';
import { formatClock } from '../../play/clock';
import { usePlayGame } from '../../play/usePlayGame';
import Board from '../components/Board';

type ColorChoice = Color | 'random';

function bannerText(status: string, result: string | undefined, userColor: Color): string {
  switch (status) {
    case 'checkmate': {
      const won = (result === '1-0') === (userColor === 'w');
      return won ? 'Checkmate. You won!' : 'Checkmate. You lost.';
    }
    case 'stalemate': return 'Draw by stalemate';
    case 'draw': return 'Draw';
    case 'resigned': return 'You resigned';
    case 'timeout': {
      if (result === '1/2-1/2') return 'Draw: time ran out, but no mating material remained';
      const won = (result === '1-0') === (userColor === 'w');
      return won ? 'Stockfish ran out of time. You won!' : 'You ran out of time.';
    }
    default: return 'Game over';
  }
}

interface Props { engine: Engine; navigate: (page: Page) => void }

export default function PlayPage({ engine, navigate }: Props) {
  useHoldEngine();
  const game = usePlayGame(engine);
  const [color, setColor] = useState<ColorChoice>('w');
  const [level, setLevel] = useState<LevelNumber>(1);
  const [tcId, setTcId] = useState('unlimited');
  const [flipped, setFlipped] = useState(false);
  const [started, setStarted] = useState(false);
  const [copyMsg, setCopyMsg] = useState('');

  const orientation = (game.userColor === 'w') !== flipped ? 'white' : 'black';
  const over = game.status !== 'playing';

  const start = () => {
    setFlipped(false);
    setStarted(true);
    setCopyMsg('');
    game.newGame(color, level, PRESETS.find(p => p.id === tcId)?.tc ?? null);
  };

  const copyPgn = async () => {
    try {
      await navigator.clipboard.writeText(game.pgn());
      setCopyMsg('PGN copied to clipboard.');
    } catch {
      setCopyMsg('Could not copy automatically. Your browser blocked clipboard access.');
    }
  };

  const pairs: { n: number; w: string; b?: string }[] = [];
  for (let i = 0; i < game.history.length; i += 2) {
    pairs.push({ n: i / 2 + 1, w: game.history[i], b: game.history[i + 1] });
  }

  const alerts = [game.engineError, game.saveError].filter(Boolean) as string[];
  const savedId = game.savedGameId;

  return (
    <div className="layout">
      <section className="board-col" aria-label="Chess board">
        <Board
          fen={game.fen}
          orientation={orientation}
          onMove={(f, t, p) => game.userMove(f, t, p)}
          draggable={started && !over && !game.thinking}
          lastMove={game.lastMove}
        />
      </section>

      <aside className="panel">
        <h1>Play Stockfish</h1>

        {alerts.map(a => <div key={a} className="alert" role="alert">{a}</div>)}

        {over && (
          <div className="banner" role="status">
            <strong>{bannerText(game.status, game.result, game.userColor)}</strong>
            {game.result && <span>Result {game.result}</span>}
            {savedId && (
              <button type="button" className="primary"
                onClick={() => navigate({ name: 'review', gameId: savedId })}>
                Review this game
              </button>
            )}
          </div>
        )}

        <fieldset className="controls">
          <legend>New game</legend>
          <label>
            Play as
            <select value={color} onChange={e => setColor(e.target.value as ColorChoice)}>
              <option value="w">White</option>
              <option value="b">Black</option>
              <option value="random">Random</option>
            </select>
          </label>
          <label>
            Level: <output>{level}</output>
            <input type="range" min={1} max={10} step={1} value={level}
              aria-label="Level"
              onChange={e => setLevel(Number(e.target.value) as LevelNumber)} />
          </label>
          <label>
            Time control
            <select value={tcId} onChange={e => setTcId(e.target.value)}>
              <option value="unlimited">Unlimited</option>
              {PRESETS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <button type="button" className="primary" onClick={start}>New game</button>
        </fieldset>

        <div className="controls row">
          <button type="button" onClick={game.undo} disabled={!started || over || game.clock !== null}>Undo</button>
          <button type="button" onClick={() => setFlipped(f => !f)}>Flip</button>
          <button type="button" onClick={game.resign} disabled={!started || over}>Resign</button>
          <button type="button" onClick={copyPgn} disabled={!started || game.history.length === 0}>Copy PGN</button>
        </div>
        {copyMsg && <p className="muted" role="status">{copyMsg}</p>}

        {game.clock && (
          <p className="clocks" aria-label="Clocks">
            <span className={game.clock.low.w ? 'low' : undefined}>White {formatClock(game.clock.white)}</span>
            {' · '}
            <span className={game.clock.low.b ? 'low' : undefined}>Black {formatClock(game.clock.black)}</span>
          </p>
        )}

        <p className="thinking" aria-live="polite">
          {game.thinking ? 'Stockfish is thinking…' : started && !over ? 'Your move' : ''}
        </p>
        {!started && <p className="muted">Choose a colour and level, then press New game.</p>}

        <h2>Moves</h2>
        <ol className="moves" aria-label="Move list">
          {pairs.map(p => (
            <li key={p.n}><span className="num">{p.n}.</span> <span>{p.w}</span> <span>{p.b ?? ''}</span></li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
