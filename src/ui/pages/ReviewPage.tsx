import { Chess, type Square } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Page } from '../../App';
import { analyzeGame } from '../../analysis/analyzeGame';
import type { AnalyzedMove, Color, GameAnalysis, MoveLabel } from '../../analysis/types';
import { START_FEN, lineToSan, playLine, uciToSquares } from '../../chess/notation';
import type { Engine } from '../../engine/engine';
import { explain } from '../../explain/ruleExplainer';
import type { Arrow } from '../../explain/types';
import { userColor, type ImportedGame } from '../../import/pgn';
import { getAnalysis, getGame, saveAnalysis } from '../../storage/db';
import { useSettings } from '../../storage/SettingsContext';
import AnalysisBoard from '../components/AnalysisBoard';
import Board, { type Highlight } from '../components/Board';
import EvalGraph from '../components/EvalGraph';
import ExplanationPanel, { isMistake, type LineView } from '../components/ExplanationPanel';
import MoveList, { LABEL_INFO } from '../components/MoveList';
import { useStepSound } from '../../sound/useMoveSounds';

type Phase = 'loading' | 'notFound' | 'needColor' | 'running' | 'idle' | 'error';

interface Props { gameId: string; engine: Engine; navigate: (page: Page) => void }

const NO_MOVES: string[] = [];
const SUMMARY_LABELS: MoveLabel[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];
const SIDE = { w: 'White', b: 'Black' } as const;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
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

export default function ReviewPage({ gameId, engine, navigate }: Props) {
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
  const cancelRef = useRef<(() => void) | null>(null);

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

  // Load the game and any cached analysis at the settings depth.
  useEffect(() => {
    let alive = true;
    Promise.all([getGame(gameId), getAnalysis(gameId, settings.depth)]).then(([g, cached]) => {
      if (!alive) return;
      if (!g) { setPhase('notFound'); return; }
      // no username match (e.g. site 'other'): fall back to the side the cached analysis was made for
      const c = userColor(g, settings.usernames) ?? cached?.userColor ?? null;
      setGame(g);
      setColor(c);
      const usable = cached && (c === null || sameSide(cached, c)) ? cached : null; // side unknown: checked on choice
      setAnalysis(usable);
      setPly(0);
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
  }, [gameId, settings]);

  // Run the analysis each time a run is requested; abort on unmount, game change or a new run.
  useEffect(() => {
    if (run === 0 || !game || game.id !== gameId || !color) return;
    const ctrl = new AbortController();
    let cancelled = false; // user pressed Cancel (as opposed to leaving the page)
    let latest: GameAnalysis | null = null;
    cancelRef.current = () => { cancelled = true; ctrl.abort(); };
    const live = () => !ctrl.signal.aborted || cancelled;

    const save = (a: GameAnalysis) => saveAnalysis(a).catch(() => {
      if (live()) setSaveError("Couldn't save the analysis. It will be redone next time.");
    });

    analyzeGame({ gameId: game.id, sanMoves: game.sanMoves, userColor: color }, engine, {
      depth: settings.depth,
      signal: ctrl.signal,
      explainer: (m, all) => explain(m, {
        perspective: m.color === color ? 'you' : 'opponent',
        previous: all.find(x => x.ply === m.ply - 1),
      }),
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
  }, [run, game, gameId, color, engine, settings.depth]);

  const { fens, ucis } = useMemo(() => replay(game?.sanMoves ?? []), [game]);
  const lastPly = fens.length - 1;
  useStepSound(game?.sanMoves ?? NO_MOVES, ply);

  const goTo = (p: number) => {
    setLine(null);
    setPly(Math.min(lastPly, Math.max(0, p)));
  };

  // Keyboard navigation: ←/→ by ply, Home/End; not while typing or on the analysis board.
  useEffect(() => {
    if (tryFen !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.altKey || e.ctrlKey || e.metaKey) return;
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
  }, [tryFen, lastPly]);

  if (phase === 'loading') return <div className="panel solo"><p className="muted">Loading game…</p></div>;
  if (phase === 'notFound' || !game) {
    return (
      <div className="panel solo" role="alert">
        <h1>{error ? "Couldn't open this game" : 'Game not found'}</h1>
        {error && <p>{error}</p>}
        <button type="button" onClick={() => navigate({ name: 'library' })}>Back to library</button>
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
      <div className="panel solo">
        <h1>Which side were you?</h1>
        <p className="muted">{game.white} (White) vs {game.black} (Black)</p>
        <div className="controls row">
          <button type="button" className="primary" onClick={() => choose('w')}>White</button>
          <button type="button" className="primary" onClick={() => choose('b')}>Black</button>
        </div>
        <p className="muted">Set your usernames in Settings to skip this question.</p>
      </div>
    );
  }

  const orientation = color === 'w' ? 'white' : 'black';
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

  const youC = color;
  const oppC = other(color);

  return (
    <div className="review">
      <header className="review-head">
        <div>
          <h1>{game.white} vs {game.black}</h1>
          <p className="muted">{game.result} · {game.date}</p>
        </div>
        <button type="button" onClick={() => navigate({ name: 'library' })}>Back to library</button>
      </header>

      {error && (
        <div className="alert alert-row" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => startRun(game)}>Retry</button>
        </div>
      )}
      {saveError && <div className="alert" role="alert">{saveError}</div>}

      {running && (
        <div className="banner progress-row" role="status">
          <span>{`Analyzing… ${progress.done} / ${progress.total}`}</span>
          <progress value={progress.done} max={progress.total} aria-label="Analysis progress" />
          <button type="button" onClick={() => cancelRef.current?.()}>Cancel</button>
        </div>
      )}
      {!running && !error && phase === 'idle' && !analysis?.complete && (
        <div className="banner" role="status">
          <span>Analysis was stopped early. Only part of the game is rated.</span>
          <button type="button" className="primary" onClick={() => startRun(game)}>Re-run analysis</button>
        </div>
      )}

      {analysis && analysis.moves.length > 0 && (
        <table className="summary" aria-label="Summary">
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">Accuracy</th>
              {SUMMARY_LABELS.map(l => (
                <th key={l} scope="col" className={`label-${l}`}>
                  {LABEL_INFO[l].badge && <span className="badge">{LABEL_INFO[l].badge}</span>} {LABEL_INFO[l].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {([[youC, `You (${SIDE[youC]})`], [oppC, `Opponent (${SIDE[oppC]})`]] as const).map(([c, name]) => (
              <tr key={c}>
                <th scope="row">{name}</th>
                <td>{Math.round(analysis.accuracy[c])}%</td>
                {SUMMARY_LABELS.map(l => <td key={l}>{analysis.counts[c][l]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {tryFen !== null ? (
        <AnalysisBoard fen={tryFen} orientation={orientation} engine={engine} onClose={() => setTryFen(null)} />
      ) : (
        <div className="review-main">
          <section className="board-col" aria-label="Chess board">
            <Board fen={boardFen} orientation={orientation} arrows={arrows} highlights={highlights} lastMove={lastMove} draggable={false} />
            <div className="controls row ply-nav">
              <button type="button" aria-label="First move" onClick={() => goTo(0)} disabled={ply === 0}>⏮</button>
              <button type="button" aria-label="Previous move" onClick={() => goTo(ply - 1)} disabled={ply === 0}>‹</button>
              <button type="button" aria-label="Next move" onClick={() => goTo(ply + 1)} disabled={ply === lastPly}>›</button>
              <button type="button" aria-label="Last move" onClick={() => goTo(lastPly)} disabled={ply === lastPly}>⏭</button>
            </div>
          </section>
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
        </div>
      )}

      <EvalGraph moves={moves} totalPlies={lastPly} ply={ply} onSelect={goTo} marked={considered} />
      <MoveList sans={game.sanMoves} moves={moves} ply={ply} onSelect={goTo} />
    </div>
  );
}
