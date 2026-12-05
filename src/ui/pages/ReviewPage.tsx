import { Chess, type Square } from 'chess.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Page } from '../../App';
import { analyzeGame } from '../../analysis/analyzeGame';
import { refreshBackgroundAnalysis } from '../../analysis/backgroundAnalyzer';
import { explainerFor } from '../../analysis/explainerFor';
import type { AnalyzedMove, Color, Eval, GameAnalysis, MoveLabel } from '../../analysis/types';
import { START_FEN, lineToSan, playLine, uciToSquares } from '../../chess/notation';
import type { Engine } from '../../engine/engine';
import { useHoldEngine } from '../../engine/foreground';
import type { Arrow } from '../../explain/types';
import { userColor, type ImportedGame } from '../../import/pgn';
import { loadOpenings, openingFor, type Opening } from '../../openings/lookup';
import { getBestAnalysis, getGame, saveAnalysis } from '../../storage/db';
import { useSettings } from '../../storage/SettingsContext';
import AnalysisBoard from '../components/AnalysisBoard';
import Board, { type Highlight } from '../components/Board';
import EvalGraph, { EvalBar } from '../components/EvalGraph';
import ExplanationPanel, { isMistake, type LineView } from '../components/ExplanationPanel';
import MoveList, { LABEL_INFO, LabelIcon } from '../components/MoveList';
import { useStepSound } from '../../sound/useMoveSounds';
import { Button } from '../kit/Button';
import { ReviewSkeleton } from '../shell/PageSkeletons';
import { cn } from '../kit/cn';
import { FlipIcon } from '../kit/icons';
import PlayerBar from '../play/PlayerBar';

type Phase = 'loading' | 'notFound' | 'needColor' | 'running' | 'idle' | 'error';

interface Props {
  gameId: string; navigate: (page: Page) => void;
  /** Read at each run (in effects only), so Retry after a failure gets a fresh engine (see getSharedEngine). */
  engine: () => Engine;
  /** Position to open at (e.g. an example mistake from Account); clamped to the game. Default 0. */
  ply?: number;
}

const NO_MOVES: string[] = [];
const SUMMARY_LABELS: MoveLabel[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
const SIDE = { w: 'White', b: 'Black' } as const;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const SOLO = 'mx-4 my-6 flex max-w-xl flex-col gap-3 rounded-lg border border-line bg-surface p-5 sm:mx-auto';
const ALERT = 'm-0 flex flex-wrap items-center gap-3 rounded-md border border-danger/45 bg-danger/12 px-3 py-2 text-sm text-danger-fg';
const BANNER = 'm-0 flex flex-wrap items-center gap-3 rounded-md border border-line bg-raised px-3 py-2.5 text-sm';
const isTyping = (t: EventTarget | null) => t instanceof HTMLElement
  && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

/** FEN of every position (index = ply) and the UCI of every move of a game. */
function replay(sans: string[]): { fens: string[]; ucis: string[] } {
  const chess = new Chess(START_FEN);
  const fens = [chess.fen()];
  const ucis: string[] = [];
  for (const san of sans) {
    const m = chess.move(san);
    ucis.push(m.from + m.to + (m.promotion ?? ''));
    fens.push(chess.fen());
  }
  return { fens, ucis };
}

function moveArrows(m: AnalyzedMove, useExplanation: boolean): Arrow[] {
  if (useExplanation && m.explanation) return m.explanation.arrows;
  const { from, to } = uciToSquares(m.uci);
  const out: Arrow[] = [{ from, to, kind: 'played' }];
  const best = m.bestLines[0]?.pv[0];
  if (best && best !== m.uci) {
    const b = uciToSquares(best);
    out.push({ from: b.from, to: b.to, kind: 'best' });
  }
  return out;
}

/** A cached analysis is usable only if it was made for the same side (older ones lack the field). */
const sameSide = (a: GameAnalysis, c: Color | null) => a.userColor === undefined || a.userColor === c;

function squaresOf(uci: string | undefined): Partial<Record<Square, Highlight>> {
  if (!uci) return {};
  const { from, to } = uciToSquares(uci);
  return { [from]: 'played', [to]: 'played' };
}

export default function ReviewPage({ gameId, engine, navigate, ply: initialPly = 0 }: Props) {
  useHoldEngine();
  const [settings] = useSettings();
  const [phase, setPhase] = useState<Phase>('loading');
  const [game, setGame] = useState<ImportedGame | null>(null);
  const [color, setColor] = useState<Color | null>(null);
  const [analysis, setAnalysis] = useState<GameAnalysis | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [ply, setPly] = useState(0);
  const [line, setLine] = useState<LineView | null>(null);
  const [tryFen, setTryFen] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const cancelRef = useRef<(() => void) | null>(null);
  const engineGetter = useRef(engine);
  engineGetter.current = engine;
  const getEngine = useCallback(() => engineGetter.current(), []);

  const startRun = (g: ImportedGame) => {
    // The analysis board holds the shared engine with an endless search; close it first.
    setTryFen(null);
    setLine(null);
    setPhase('running');
    setAnalysis(null);
    setError(null);
    setSaveError(null);
    setProgress({ done: 0, total: g.sanMoves.length + 1 });
    setRun(r => r + 1);
  };

  // Load the game and the best stored analysis at any depth (e.g. a background depth-12 one).
  const { usernames } = settings;
  useEffect(() => {
    let alive = true;
    Promise.all([getGame(gameId), getBestAnalysis(gameId)]).then(([g, cached]) => {
      if (!alive) return;
      if (!g) { setPhase('notFound'); return; }
      // no username match (e.g. site 'other'): fall back to the side the cached analysis was made for
      const c = userColor(g, usernames) ?? cached?.userColor ?? null;
      setGame(g);
      setColor(c);
      const usable = cached && (c === null || sameSide(cached, c)) ? cached : null; // side unknown: checked on choice
      setAnalysis(usable);
      setPly(Math.min(g.sanMoves.length, Math.max(0, Math.floor(initialPly))));
      setLine(null);
      setTryFen(null);
      if (!c) setPhase('needColor');
      else if (usable) setPhase('idle');
      else startRun(g);
    }).catch((e: unknown) => {
      if (!alive) return;
      setError(e instanceof Error ? e.message : 'Could not load this game.');
      setPhase('error');
    });
    return () => { alive = false; };
  }, [gameId, usernames, initialPly]);

  // Run the analysis each time a run is requested; abort on unmount, game change or a new run.
  useEffect(() => {
    if (run === 0 || !game || game.id !== gameId || !color) return;
    const ctrl = new AbortController();
    let cancelled = false; // user pressed Cancel (as opposed to leaving the page)
    let latest: GameAnalysis | null = null;
    cancelRef.current = () => { cancelled = true; ctrl.abort(); };
    const live = () => !ctrl.signal.aborted || cancelled;

    const save = (a: GameAnalysis) => saveAnalysis(a).then(refreshBackgroundAnalysis, () => {
      if (live()) setSaveError("Couldn't save the analysis. It will be redone next time.");
    });

    analyzeGame({ gameId: game.id, sanMoves: game.sanMoves, userColor: color }, getEngine(), {
      depth: settings.depth,
      signal: ctrl.signal,
      explainer: explainerFor(color),
      onProgress: (a, done, total) => {
        latest = a;
        if (!live()) return;
        setAnalysis(a);
        setProgress({ done, total });
      },
    }).then(a => {
      if (ctrl.signal.aborted) return;
      setAnalysis(a);
      setPhase('idle');
      void save(a);
    }, (e: unknown) => {
      // Keep the finished plies (cancel, leaving the page or an engine failure).
      if (latest && latest.moves.length > 0) void save(latest);
      if ((e as { name?: string })?.name === 'AbortError' || ctrl.signal.aborted) {
        if (cancelled) setPhase('idle');
        return;
      }
      setError(e instanceof Error ? e.message : 'The chess engine failed.');
      setPhase('error');
    });
    return () => { ctrl.abort(); cancelRef.current = null; };
  }, [run, game, gameId, color, getEngine, settings.depth]);

  // Kept with the game it belongs to, so a new game never shows the previous one's name while loading.
  const [openingOf, setOpeningOf] = useState<{ gameId: string; opening: Opening | null } | null>(null);
  const opening = openingOf && openingOf.gameId === game?.id ? openingOf.opening : null;
  useEffect(() => {
    if (!game) return;
    let alive = true;
    loadOpenings()
      .then(index => { if (alive) setOpeningOf({ gameId: game.id, opening: openingFor(index, game.sanMoves) }); })
      .catch(() => { /* header just shows no opening name */ });
    return () => { alive = false; };
  }, [game]);

  const { fens, ucis } = useMemo(() => replay(game?.sanMoves ?? []), [game]);
  const lastPly = fens.length - 1;
  useStepSound(game?.sanMoves ?? NO_MOVES, ply);

  const goTo = (p: number) => {
    setLine(null);
    setPly(Math.min(lastPly, Math.max(0, p)));
  };

  // Keyboard: F flips the board; ←/→ by ply and Home/End, except on the analysis board. Not while typing.
  const onAnalysisBoard = tryFen !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'f' || e.key === 'F') { setFlipped(f => !f); return; }
      if (onAnalysisBoard) return;
      const step: Record<string, (p: number) => number> = {
        ArrowLeft: p => Math.max(0, p - 1),
        ArrowRight: p => Math.min(lastPly, p + 1),
        Home: () => 0,
        End: () => lastPly,
      };
      const f = step[e.key];
      if (!f) return;
      e.preventDefault();
      setLine(null);
      setPly(f);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onAnalysisBoard, lastPly]);

  if (phase === 'loading') return <ReviewSkeleton />;
  if (phase === 'notFound' || !game) {
    return (
      <div className={SOLO} role="alert">
        <h1 className="m-0 text-xl font-bold tracking-tight">{error ? "Couldn't open this game" : 'Game not found'}</h1>
        {error && <p className="m-0">{error}</p>}
        <div><Button onClick={() => navigate({ name: 'library' })}>Back to library</Button></div>
      </div>
    );
  }
  if (phase === 'needColor' || !color) {
    const choose = (c: Color) => {
      setColor(c);
      if (analysis && sameSide(analysis, c)) setPhase('idle');
      else startRun(game);
    };
    return (
      <div className={SOLO}>
        <h1 className="m-0 text-xl font-bold tracking-tight">Which side were you?</h1>
        <p className="m-0 text-muted">{game.white} (White) vs {game.black} (Black)</p>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => choose('w')}>White</Button>
          <Button variant="primary" onClick={() => choose('b')}>Black</Button>
        </div>
        <p className="m-0 text-sm text-muted">Set your usernames in Settings to skip this question.</p>
      </div>
    );
  }

  const orientation = (color === 'w') !== flipped ? 'white' : 'black';
  const moves = analysis?.moves ?? [];
  const running = phase === 'running';
  const m: AnalyzedMove | undefined = moves[ply - 1];
  const showExplanation = !!m && (m.color === color || settings.showBothSides);
  const considered = (mv: AnalyzedMove) => settings.showBothSides || mv.color === color;
  const mistakePlies = moves.filter(mv => isMistake(mv) && considered(mv)).map(mv => mv.ply);
  const nextMistake = mistakePlies.find(p => p > ply);
  const prevMistake = [...mistakePlies].reverse().find(p => p < ply);

  const linePv = m ? (isMistake(m) ? m.replyLine?.pv : m.bestLines[0]?.pv) ?? [] : [];
  const showLine = () => {
    if (!m || linePv.length === 0) return;
    const start = isMistake(m) ? m.fenAfter : m.fenBefore;
    const lineFens = playLine(start, linePv);
    const sans = lineToSan(start, linePv);
    const n = Math.min(lineFens.length, sans.length);
    if (n === 0) return;
    setLine({
      title: isMistake(m) ? 'How the engine punishes it' : 'Best line',
      start, fens: lineFens.slice(0, n), sans: sans.slice(0, n), ucis: linePv.slice(0, n), idx: 1,
    });
  };

  let boardFen = fens[ply];
  let arrows: Arrow[] = [];
  let highlights = squaresOf(ucis[ply - 1]);
  let lastMove = ucis[ply - 1] ? uciToSquares(ucis[ply - 1]) : undefined;
  if (line) {
    lastMove = line.ucis[line.idx - 1] ? uciToSquares(line.ucis[line.idx - 1]) : undefined;
    boardFen = line.idx === 0 ? line.start : line.fens[line.idx - 1];
    highlights = squaresOf(line.ucis[line.idx - 1]);
  } else if (m) {
    arrows = moveArrows(m, showExplanation);
  }
  // The eval bar follows the game position (not a line being stepped through).
  const shownEval: Eval | undefined = line ? undefined : ply === 0 ? moves[0]?.evalBefore : m?.evalAfter;

  const youC = color;
  const oppC = other(color);
  const topColor: Color = orientation === 'white' ? 'b' : 'w';
  const playerName = (c: Color) => `${c === 'w' ? game.white : game.black}${c === color ? ' (you)' : ''}`;
  const canDeeper = !!analysis?.complete && !running && settings.depth > analysis.depth;

  const header = (
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="m-0 truncate text-xl font-bold tracking-tight">{game.white} vs {game.black}</h1>
        <p className="m-0 truncate text-sm text-muted tabular-nums">{game.result}, {game.date}
          {opening && <span data-slot="opening"> · {opening.eco} {opening.name}</span>}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="icon" className="size-9" aria-label="Flip board" title="Flip board (F)"
          onClick={() => setFlipped(f => !f)}>
          <FlipIcon />
        </Button>
        <Button size="sm" onClick={() => navigate({ name: 'library' })}>Back to library</Button>
      </div>
    </header>
  );

  const notices = (
    <>
      {error && (
        <div className={ALERT} role="alert">
          <span>{error}</span>
          <Button size="sm" className="ml-auto" onClick={() => startRun(game)}>Retry</Button>
        </div>
      )}
      {saveError && <div className={ALERT} role="alert">{saveError}</div>}
      {running && (
        <div className={BANNER} role="status">
          <span className="font-semibold tabular-nums">{`Analyzing… ${progress.done} / ${progress.total}`}</span>
          <span className="text-muted">at depth {settings.depth}</span>
          <progress value={progress.done} max={progress.total} aria-label="Analysis progress"
            className="h-1.5 min-w-24 flex-1 accent-accent" />
          <Button size="sm" onClick={() => cancelRef.current?.()}>Cancel</Button>
        </div>
      )}
      {!running && !error && phase === 'idle' && !analysis?.complete && (
        <div className={BANNER} role="status">
          <span>Analysis was stopped early. Only part of the game is rated.</span>
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => startRun(game)}>Re-run analysis</Button>
        </div>
      )}
    </>
  );

  const summary = analysis && analysis.moves.length > 0 && (
    <section aria-label="Game summary" className="rounded-lg border border-line bg-surface">
      <table aria-label="Summary" className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            <th scope="col" className="py-2 pl-4 text-left font-semibold">Player</th>
            <th scope="col" className="px-1 py-2 text-right font-semibold">Accuracy</th>
            {SUMMARY_LABELS.map(l => (
              <th key={l} scope="col" title={LABEL_INFO[l].name} className="w-8 px-0.5 py-2 last:pr-3">
                <span className="flex justify-center"><LabelIcon label={l} /></span>
                <span className="sr-only">{LABEL_INFO[l].name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {([[youC, `You (${SIDE[youC]})`], [oppC, `Opponent (${SIDE[oppC]})`]] as const).map(([c, name]) => (
            <tr key={c} className="border-b border-line last:border-0">
              <th scope="row" className="py-2.5 pl-4 text-left font-semibold whitespace-nowrap">{name}</th>
              <td className="px-1 py-2.5 text-right text-base font-bold">{Math.round(analysis.accuracy[c])}%</td>
              {SUMMARY_LABELS.map(l => (
                <td key={l} className={cn('px-0.5 py-2.5 text-center last:pr-3', analysis.counts[c][l] === 0 && 'text-subtle')}>
                  {analysis.counts[c][l]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!running && (
        <p className="m-0 flex flex-wrap items-center gap-x-2 border-t border-line px-4 py-2 text-xs text-muted">
          <span>{`Analysed at depth ${analysis.depth}${analysis.complete ? '' : ' (part of the game)'}`}</span>
          {canDeeper && (
            <Button variant="ghost" size="sm" className="-my-1 ml-auto h-7 px-2 text-accent hover:text-accent-strong"
              onClick={() => startRun(game)}>
              Re-run deeper
            </Button>
          )}
        </p>
      )}
    </section>
  );

  const bar = (c: Color, edge: 'top' | 'bottom') => (
    <PlayerBar edge={edge} color={c} name={playerName(c)} clockMs={null} />
  );

  // Header and notices stay mounted when the analysis board opens, so Re-run and Cancel keep working.
  return (
    <div className="flex flex-col">
      <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-3 px-4 pt-4 md:px-6 md:pt-6">
        {header}
        {notices}
      </div>
      {tryFen !== null ? (
        <AnalysisBoard fen={tryFen} orientation={orientation} engine={getEngine} onClose={() => setTryFen(null)} />
      ) : (
        <div className="mx-auto grid w-full max-w-[1320px] gap-5 pt-4 md:gap-6 md:p-6 md:pt-4 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start xl:gap-8">
          <div className="mx-auto flex w-full min-w-0 flex-col gap-3 md:max-w-[min(36rem,calc(100dvh-11rem))] xl:sticky xl:top-4 xl:mx-0 xl:w-full xl:justify-self-end">
            <section aria-label="Chess board" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-1.5 md:gap-x-2">
              <div className="col-start-2">{bar(topColor, 'top')}</div>
              <div className="row-start-2 pl-1 md:pl-0"><EvalBar value={shownEval} orientation={orientation} /></div>
              <div className="row-start-2 [&_.board]:max-w-none [&_.board]:rounded-none">
                <Board fen={boardFen} orientation={orientation} arrows={arrows} highlights={highlights} lastMove={lastMove} draggable={false} />
              </div>
              <div className="col-start-2">{bar(other(topColor), 'bottom')}</div>
            </section>
            <div className="flex items-center justify-center gap-1.5 px-4 md:px-0">
              <Button variant="ghost" aria-label="First move" onClick={() => goTo(0)} disabled={ply === 0}>⏮</Button>
              <Button aria-label="Previous move" className="w-16 text-lg" onClick={() => goTo(ply - 1)} disabled={ply === 0}>‹</Button>
              <Button aria-label="Next move" className="w-16 text-lg" onClick={() => goTo(ply + 1)} disabled={ply === lastPly}>›</Button>
              <Button variant="ghost" aria-label="Last move" onClick={() => goTo(lastPly)} disabled={ply === lastPly}>⏭</Button>
            </div>
            <div className="px-4 md:px-0">
              <EvalGraph moves={moves} totalPlies={lastPly} ply={ply} onSelect={goTo} marked={considered} />
            </div>
          </div>

          <aside aria-label="Review panel" className="mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-4 px-4 pb-6 md:px-0 md:pb-0 xl:max-w-none">
            {summary}
            <ExplanationPanel
              ply={ply}
              san={game.sanMoves[ply - 1]}
              move={m}
              userColor={color}
              showExplanation={showExplanation}
              line={line}
              canShowLine={linePv.length > 0}
              onShowLine={showLine}
              onLineStep={d => setLine(l => (l ? { ...l, idx: Math.min(l.fens.length, Math.max(0, l.idx + d)) } : l))}
              onLineBack={() => setLine(null)}
              canTry={!!m && !running}
              tryHint={running ? 'Available once the analysis finishes' : undefined}
              onTryIt={() => { if (m) { setLine(null); setTryFen(m.fenBefore); } }}
              prevMistake={prevMistake}
              nextMistake={nextMistake}
              onGoto={goTo}
            />
            <section aria-label="Moves" className="rounded-lg border border-line bg-surface px-2 py-2">
              <MoveList sans={game.sanMoves} moves={moves} ply={ply} onSelect={goTo} />
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
