import type { AnalyzerStatus } from '../../analysis/backgroundAnalyzer';
import { Button } from '../kit/Button';

/**
 * Shown only while there is something to report: running, waiting, paused by the user, failed, or
 * finished with games that couldn't be analysed.
 */
export function hasAnalysisStatus(s: AnalyzerStatus, enabled: boolean): boolean {
  if (s.state === 'running' || s.state === 'waiting' || s.state === 'error') return true;
  if (s.state === 'done') return s.skipped > 0;
  return s.state === 'paused' && enabled && s.done + s.skipped < s.total; // switched off in Settings: hidden
}

const couldNot = (n: number) => `${n} ${n === 1 ? 'game' : 'games'} couldn't be analysed`;

interface Props {
  status: AnalyzerStatus;
  pause: () => void;
  resume: () => void;
}

const VERB: Record<string, string> = { running: 'Analysing', waiting: 'Waiting', paused: 'Paused' };

/**
 * Background-analysis progress for the shell: sidebar footer from 768 px, compact in the top bar below
 * (count, mini bar and button; the verb stays available to screen readers).
 */
export default function AnalysisStatus({ status, pause, resume }: Props) {
  if (status.state === 'error') {
    return (
      <div className="flex items-center gap-2 md:flex-col md:items-stretch" title={status.error}>
        <span className="truncate md:whitespace-normal">
          Analysis stopped<span className="sr-only md:not-sr-only">: {status.error}</span>
        </span>
        <Button size="sm" variant="secondary" onClick={resume} className="md:self-start">Retry</Button>
      </div>
    );
  }
  const { done, total, state, skipped } = status;
  if (state === 'done') {
    return <span className="truncate md:whitespace-normal" title={couldNot(skipped)}>{couldNot(skipped)}</span>;
  }
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const paused = state === 'paused';
  return (
    <div
      className="flex items-center gap-2 md:flex-col md:items-stretch"
      title={state === 'waiting' ? 'Background analysis waits while Play or Review uses the engine.' : undefined}
    >
      <span className="tabular-nums">
        <span className="sr-only md:not-sr-only">{VERB[state] ?? 'Analysing'} </span>
        {done} / {total}
        {state === 'waiting' && <span className="sr-only md:not-sr-only"> · engine in use</span>}
        {skipped > 0 && <span className="sr-only md:not-sr-only"> · {skipped} skipped</span>}
      </span>
      <div
        role="progressbar"
        aria-label="Background analysis"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-1 w-12 shrink-0 overflow-hidden rounded-full bg-overlay md:w-full"
      >
        <div
          className={paused || state === 'waiting' ? 'h-full bg-subtle' : 'h-full bg-accent transition-[width] duration-300'}
          style={{ width: `${pct}%` }}
        />
      </div>
      <Button size="sm" variant="ghost" onClick={paused ? resume : pause} className="md:self-start md:-ml-3">
        {paused ? 'Resume' : 'Pause'}
      </Button>
    </div>
  );
}
