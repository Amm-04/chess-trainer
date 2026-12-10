import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { Page } from '../../App';
import type { Color } from '../../analysis/types';
import type { TimeControl } from '../../chess/timeControl';
import type { Engine } from '../../engine/engine';
import { useHoldEngine } from '../../engine/foreground';
import { usePlayGame, type PlayStatus } from '../../play/usePlayGame';
import type { CoachStyle } from '../../train/coach';
import { useCoach } from '../../train/useCoach';
import { useSettings } from '../../storage/SettingsContext';
import Board from '../components/Board';
import { Button } from '../kit/Button';
import { cn } from '../kit/cn';
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '../kit/Dialog';
import { CopyIcon, FlagIcon, FlipIcon, UndoIcon, VolumeIcon, VolumeOffIcon } from '../kit/icons';
import { Tooltip, TooltipContent, TooltipTrigger } from '../kit/Tooltip';
import CoachPanel, { TrainingReportView } from '../play/CoachPanel';
import GameSetup, { DEFAULT_SETUP, setupTimeControl, type SetupValue } from '../play/GameSetup';
import PlayerBar from '../play/PlayerBar';
import PlayMoveList from '../play/PlayMoveList';

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const tcLabel = (tc: TimeControl) => `${tc.initialMs / 60000}+${tc.incrementMs / 1000}`;

/** Headline and one-sentence reason for a finished game, from the user's point of view. */
export function outcomeText(status: PlayStatus, result: string | undefined, userColor: Color) {
  const draw = result === '1/2-1/2';
  const won = !draw && (result === '1-0') === (userColor === 'w');
  const headline = draw ? 'Draw' : won ? 'You won' : 'You lost';
  const winner = won ? 'You' : 'Stockfish';
  switch (status) {
    case 'checkmate': return { headline, reason: `${winner} won by checkmate.` };
    case 'resigned': return { headline, reason: 'Stockfish won by resignation.' };
    case 'stalemate': return { headline, reason: 'Drawn by stalemate.' };
    case 'draw': return { headline, reason: 'Drawn by repetition, the fifty-move rule or insufficient material.' };
    case 'timeout':
      if (draw) return { headline, reason: 'Time ran out, but the other side had no pieces left that could mate.' };
      return { headline, reason: won ? 'Stockfish ran out of time. You won on time.' : 'You ran out of time. Stockfish won on time.' };
    default: return { headline: 'Game over', reason: '' };
  }
}

function IconButton({ label, hint, pressed, onClick, children }: {
  label: string; hint: string; pressed?: boolean; onClick: () => void; children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} aria-pressed={pressed} onClick={onClick}
          className="size-9">
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}

/** `engine` is read at each new game, so a failed engine is replaced (see getSharedEngine). */
interface Props { engine: () => Engine; navigate: (page: Page) => void }

export default function PlayPage({ engine, navigate }: Props) {
  const game = usePlayGame(engine);
  const [coachStyle, setCoachStyle] = useState<CoachStyle>('guide');
  const coach = useCoach(game, coachStyle, engine);
  const [settings, patchSettings] = useSettings();
  const [setup, setSetup] = useState<SetupValue>(DEFAULT_SETUP);
  const [flipped, setFlipped] = useState(false);
  const [gameNo, setGameNo] = useState(0); // 0 = no game started yet
  const [dismissedNo, setDismissedNo] = useState(0);
  const [resignOpen, setResignOpen] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);

  const started = gameNo > 0;
  const playing = started && game.status === 'playing';
  const over = started && !playing;
  const timed = game.timeControl !== null;
  // Hold the engine for the whole game (between moves too), not on the setup screen or after the end,
  // so the background analyzer can use it then.
  useHoldEngine(playing || game.thinking);

  // F flips the board, unless the user is typing somewhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'f' && e.key !== 'F') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      setFlipped(f => !f);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const start = () => {
    setFlipped(false);
    setGameNo(n => n + 1);
    coach.reset();
    setCoachStyle(setup.coach);
    game.newGame(setup.color, setup.level, setupTimeControl(setup), { training: setup.mode === 'train' });
  };

  const copyPgn = async () => {
    try {
      await navigator.clipboard.writeText(game.pgn());
      toast.success('PGN copied');
    } catch {
      toast.error("Couldn't copy the PGN. Your browser blocked clipboard access.");
    }
  };

  // Board and bars: before the first game, preview the chosen colour, level and clock.
  const userColor: Color = started ? game.userColor : setup.color === 'b' ? 'b' : 'w';
  const level = started ? game.level : setup.level;
  const previewTc = setupTimeControl(setup);
  const orientation = (userColor === 'w') !== flipped ? 'white' : 'black';
  const topColor: Color = orientation === 'white' ? 'b' : 'w';

  const bar = (color: Color, edge: 'top' | 'bottom') => {
    const isUser = color === userColor;
    const ck = game.clock;
    const clockMs = started
      ? (ck ? (color === 'w' ? ck.white : ck.black) : null)
      : (previewTc ? previewTc.initialMs : null);
    return (
      <PlayerBar
        edge={edge}
        color={color}
        name={isUser ? 'You' : `Stockfish · Level ${level}`}
        clockMs={clockMs}
        running={playing && ck?.running === color}
        low={started && !!ck?.low[color]}
        note={!isUser && game.thinking ? 'Thinking' : undefined}
      />
    );
  };

  const outcome = over ? outcomeText(game.status, game.result, game.userColor) : null;
  const savedId = game.savedGameId;
  const reviewButton = savedId && (
    <Button variant="primary" onClick={() => navigate({ name: 'review', gameId: savedId })}>Review this game</Button>
  );

  const statusLine = !started ? ''
    : over ? `${outcome!.headline}, ${game.result}`
    : game.thinking ? 'Stockfish is thinking' : game.engineError ? ''
    : coach.judging ? 'The coach is looking at your move'
    : coach.paused ? 'Paused: try again or continue'
    : 'Your move';
  const training = started && game.training;
  const yourTurn = playing && !game.thinking && game.fen.split(' ')[1] === game.userColor;

  return (
    <div className="mx-auto grid w-full max-w-[1320px] gap-5 md:gap-6 md:p-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:gap-8">
      <section
        aria-label="Chess board"
        className="mx-auto w-full md:max-w-[min(34rem,calc(100dvh-10rem))] lg:mx-0 lg:justify-self-end"
      >
        {bar(topColor, 'top')}
        <div className="[&_.board]:max-w-none [&_.board]:rounded-none">
          <Board
            fen={coach.previewFen ?? game.fen}
            orientation={orientation}
            onMove={(f, t, p) => coach.userMove(f, t, p)}
            draggable={playing && !coach.paused && !coach.judging && !coach.previewFen}
            playerColor={game.userColor === 'w' ? 'white' : 'black'}
            lastMove={coach.previewFen ? undefined : game.lastMove}
            arrows={coach.arrows}
            highlights={coach.highlights}
          />
        </div>
        {bar(other(topColor), 'bottom')}
      </section>

      <aside className="flex min-w-0 flex-col gap-4 px-4 pb-6 md:px-0 md:pb-0" aria-label="Game panel">
        <header className="flex items-center justify-between gap-2">
          <h1 className="m-0 text-xl font-bold tracking-tight">{training ? 'Training' : 'Play Stockfish'}</h1>
          <div className="flex items-center gap-1">
            <IconButton label="Flip board" hint="Flip board (F)" onClick={() => setFlipped(f => !f)}>
              <FlipIcon />
            </IconButton>
            <IconButton
              label="Mute sounds"
              hint={settings.muted ? 'Sounds off' : 'Sounds on'}
              pressed={settings.muted}
              onClick={() => patchSettings({ muted: !settings.muted })}
            >
              {settings.muted ? <VolumeOffIcon /> : <VolumeIcon />}
            </IconButton>
          </div>
        </header>

        {training && playing && <CoachPanel coach={coach} style={coachStyle} yourTurn={yourTurn} />}
        {training && over && coach.report && (
          <div className="rounded-lg border border-line bg-surface p-4"><TrainingReportView report={coach.report} /></div>
        )}

        {started && (
          <section aria-label="Current game" className="flex flex-col rounded-lg border border-line bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <p className={cn('m-0 text-sm font-semibold', over ? 'text-fg' : 'text-accent')} aria-live="polite">
                {statusLine}
              </p>
              <span className="text-xs text-muted tabular-nums">
                {game.timeControl ? tcLabel(game.timeControl) : 'Unlimited'}
              </span>
            </div>
            {[game.engineError, game.saveError].filter(Boolean).map(msg => (
              <p key={msg} role="alert"
                className="m-3 mb-0 rounded-md border border-danger/45 bg-danger/12 px-3 py-2 text-sm text-danger-fg">
                {msg}
              </p>
            ))}
            <div className="px-2 py-2">
              <PlayMoveList history={game.history} />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-3">
              {playing && (
                <Dialog open={resignOpen} onOpenChange={setResignOpen}>
                  <DialogTrigger asChild>
                    <Button variant="danger" size="sm"><FlagIcon />Resign</Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Resign this game?</DialogTitle>
                      <DialogDescription>Stockfish wins, and the game is saved to your library.</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                      <DialogClose asChild><Button>Keep playing</Button></DialogClose>
                      <Button variant="danger" onClick={() => { setResignOpen(false); game.resign(); }}>Resign</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              )}
              {playing && !timed && !training && (
                <Button size="sm" onClick={game.undo} disabled={game.history.length === 0}><UndoIcon />Undo</Button>
              )}
              {playing && training && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button size="sm" onClick={coach.undo} disabled={!coach.canUndo}><UndoIcon />Undo</Button>
                  </TooltipTrigger>
                  <TooltipContent>Take back your last move and see the best one</TooltipContent>
                </Tooltip>
              )}
              <Button size="sm" onClick={copyPgn} disabled={game.history.length === 0}><CopyIcon />Copy PGN</Button>
              {over && savedId && (
                <Button size="sm" variant="ghost" className="ml-auto"
                  onClick={() => navigate({ name: 'review', gameId: savedId })}>
                  Review
                </Button>
              )}
            </div>
          </section>
        )}

        {!playing && <GameSetup value={setup} onChange={setSetup} onStart={start} startRef={startRef} />}
      </aside>

      <Dialog open={over && dismissedNo !== gameNo} onOpenChange={open => { if (!open) setDismissedNo(gameNo); }}>
        {outcome && (
          <DialogContent
            className="max-w-sm text-center"
            onCloseAutoFocus={e => { e.preventDefault(); startRef.current?.focus(); }}
          >
            <DialogHeader className="items-center pr-0">
              <p aria-hidden="true" className="m-0 text-[13px] font-semibold text-muted tabular-nums">{game.result}</p>
              <DialogTitle className="text-3xl font-bold tracking-tight">{outcome.headline}</DialogTitle>
              <DialogDescription>{outcome.reason}</DialogDescription>
            </DialogHeader>
            {training && coach.report && <TrainingReportView report={coach.report} />}
            {game.saveError && <p role="alert" className="m-0 text-sm text-danger-fg">{game.saveError}</p>}
            <DialogFooter className="flex-col-reverse justify-center sm:flex-row">
              <DialogClose asChild><Button>New game</Button></DialogClose>
              {reviewButton}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
