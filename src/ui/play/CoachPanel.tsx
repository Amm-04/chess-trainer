import type { MoveLabel } from '../../analysis/types';
import { LABEL_TEXT, type CoachStyle, type TrainingReport } from '../../train/coach';
import type { useCoach } from '../../train/useCoach';
import { ARROW_COLORS } from '../theme/arrowColors';
import { Badge } from '../kit/Badge';
import { Button } from '../kit/Button';
import { cn } from '../kit/cn';

type Coach = ReturnType<typeof useCoach>;

const LABELS: MoveLabel[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

function Callout({ tone, title, children }: { tone: 'warn' | 'danger' | 'info'; title: string; children?: string }) {
  return (
    <div
      role="status"
      className={cn(
        'rounded-md border px-3 py-2 text-sm',
        tone === 'warn' && 'border-inaccuracy/45 bg-inaccuracy/10',
        tone === 'danger' && 'border-mistake/45 bg-mistake/10',
        tone === 'info' && 'border-accent/40 bg-accent/10',
      )}
    >
      <p className="m-0 font-semibold text-fg">{title}</p>
      {children && <p className="m-0 mt-0.5 text-muted">{children}</p>}
    </div>
  );
}

/** What the coach says during a training game: alerts, hints, feedback and the retry choice. */
export default function CoachPanel({ coach, style, yourTurn }: { coach: Coach; style: CoachStyle; yourTurn: boolean }) {
  const fb = coach.feedback;
  const quiet = style === 'quiet';
  return (
    <section aria-label="Coach" className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <header className="flex items-center justify-between">
        <h2 className="m-0 text-sm font-semibold text-muted">Coach</h2>
        {coach.judging && <span className="text-xs text-subtle" aria-live="polite">Looking at your move…</span>}
      </header>

      {coach.error && <p role="alert" className="m-0 text-sm text-danger-fg">{coach.error}</p>}

      {fb && (
        <div className="flex flex-col gap-2" aria-live="polite">
          <div className="flex items-start gap-2">
            <Badge variant={fb.label}>{LABEL_TEXT[fb.label]}</Badge>
            {/* the badge already says the label; show the rest of the headline */}
            {!quiet && fb.headline.replace(/^[^.]+\.\s*/, '') && (
              <p className="m-0 text-sm text-fg">{fb.headline.replace(/^[^.]+\.\s*/, '')}</p>
            )}
          </div>
          {!quiet && fb.why && <p className="m-0 text-sm text-muted">{fb.why}</p>}
          {!quiet && fb.better && <p className="m-0 text-sm text-muted">{fb.better}</p>}
          {!quiet && coach.showingArrows && fb.legend.length > 0 && (
            <ul aria-label="Arrows on the board" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
              {fb.legend.map(item => (
                <li key={item.kind}>
                  <button
                    type="button"
                    aria-pressed={coach.focus === item.kind}
                    onMouseEnter={() => coach.setFocus(item.kind)}
                    onMouseLeave={() => coach.setFocus(null)}
                    onFocus={() => coach.setFocus(item.kind)}
                    onBlur={() => coach.setFocus(null)}
                    className={cn(
                      'inline-flex h-7 cursor-default items-center gap-1.5 rounded-full border border-line bg-raised px-2.5 text-xs',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                      coach.focus === item.kind && 'border-line-strong text-fg',
                    )}
                  >
                    <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: ARROW_COLORS[item.kind] }} />
                    <span className="font-semibold text-fg">{item.san}</span>
                    <span className="text-muted">{item.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {coach.paused && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <p className="m-0 text-sm font-semibold text-fg">Want to try that move again?</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={coach.retry} disabled={!!coach.previewFen}>Try again</Button>
            <Button size="sm" onClick={coach.showMe} disabled={!!coach.previewFen}>
              {coach.previewFen ? 'Showing…' : 'Show me'}
            </Button>
            <Button size="sm" variant="ghost" onClick={coach.continueGame}>Continue</Button>
          </div>
        </div>
      )}

      {yourTurn && !coach.paused && !coach.judging && (
        <>
          {coach.best && (
            <Callout tone="info" title={`Best move here: ${coach.best.san}`}>
              The green arrow shows it. Play it to follow the engine's line, or try your own idea.
            </Callout>
          )}
          {coach.threat && <Callout tone="danger" title="Watch out">{coach.threat.text}</Callout>}
          {coach.critical && <Callout tone="warn" title={coach.critical.message} />}
          {coach.hints.length > 0 && (
            <ol aria-label="Hints" className="m-0 flex list-none flex-col gap-1 p-0">
              {coach.hints.map((h, i) => (
                <li key={i} className="text-sm text-fg">
                  <span className="mr-1.5 text-xs font-semibold text-accent">Hint {i + 1}</span>{h.text}
                </li>
              ))}
            </ol>
          )}
          {!quiet && (
            <Button size="sm" className="self-start" onClick={coach.requestHint} disabled={!coach.canHint}>
              {coach.hints.length === 0 ? 'Hint' : coach.canHint ? 'Another hint' : 'No more hints'}
            </Button>
          )}
        </>
      )}

      {!fb && !coach.judging && !yourTurn && !coach.report && (
        <p className="m-0 text-sm text-subtle">The coach comments after each of your moves.</p>
      )}
    </section>
  );
}

/** "best", "good", "inaccuracies", "1 mistake"…, for the report's count badges. */
function countLabel(l: MoveLabel, n: number): string {
  if (l === 'best' || l === 'good') return l;
  if (n === 1) return l;
  return l === 'inaccuracy' ? 'inaccuracies' : `${l}s`;
}

/** End-of-game summary of a training game. */
export function TrainingReportView({ report }: { report: TrainingReport }) {
  const b = report.biggest;
  return (
    <section aria-label="Training report" className="flex flex-col gap-3 text-left">
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-muted">Accuracy of your first tries</span>
        <span className="text-2xl font-bold tabular-nums">{report.accuracy.toFixed(0)}%</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {LABELS.map(l => (
          <Badge key={l} variant={l}>{report.counts[l]} {countLabel(l, report.counts[l])}</Badge>
        ))}
      </div>
      <p className="m-0 text-sm text-muted">
        {report.retries === 0 ? 'No retries' : `${report.retries} ${report.retries === 1 ? 'retry' : 'retries'}`}
        {' · '}
        {report.hints === 0 ? 'no hints' : `${report.hints} ${report.hints === 1 ? 'hint' : 'hints'}`}
      </p>
      {b && (
        <div className="rounded-md border border-line bg-raised px-3 py-2 text-sm">
          <p className="m-0 font-semibold text-fg">Biggest mistake: {b.san}</p>
          {b.feedback.why && <p className="m-0 mt-0.5 text-muted">{b.feedback.why}</p>}
          {b.feedback.better && <p className="m-0 mt-0.5 text-muted">{b.feedback.better}</p>}
        </div>
      )}
    </section>
  );
}
