import type { Page } from '../../App';
import type { AnalyzerStatus } from '../../analysis/backgroundAnalyzer';
import type { GameFacts } from '../../analytics/facts';
import type { Summary } from '../../analytics/summaries';
import { LineChart, mergeSameX, rollingAverage, SERIES, type LineSeries } from '../charts/LineChart';
import { Button } from '../kit/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../kit/Card';
import { formatDay, oneDecimal, plural, toTime } from './format';

/** What the background analyzer is doing, for sections that have nothing analysed to show yet. */
export function AnalyzerProgress({ status, enabled, navigate }: { status?: AnalyzerStatus; enabled: boolean; navigate: (p: Page) => void }) {
  if (!enabled) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-dashed border-line-strong px-4 py-4 text-sm text-muted">
        <span>Background analysis is off, so no games get analysed until you open them in Review.</span>
        <Button size="sm" onClick={() => navigate({ name: 'settings' })}>Turn it on in Settings</Button>
      </div>
    );
  }
  const busy = status && (status.state === 'running' || status.state === 'waiting' || status.state === 'paused');
  return (
    <div className="flex flex-col gap-2 rounded-md border border-dashed border-line-strong px-4 py-4 text-sm text-muted">
      {busy ? (
        <>
          <span>
            {status.state === 'paused' ? 'Background analysis is paused' : 'Analysing your games in the background'}:{' '}
            <span className="text-fg tabular-nums">{status.done} of {plural(status.total, 'stored game')}</span> done.
            {' '}Results appear here as games finish.
          </span>
          <div role="progressbar" aria-label="Background analysis" aria-valuemin={0} aria-valuemax={status.total} aria-valuenow={status.done}
            className="h-1 w-full overflow-hidden rounded-full bg-overlay">
            <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${status.total ? (status.done / status.total) * 100 : 0}%` }} />
          </div>
        </>
      ) : (
        <span>None of the games matching these filters is analysed yet.</span>
      )}
    </div>
  );
}

const AVERAGE_OF = 5;
/** The average line breaks over a month without analysed games instead of bridging it. */
const GAP_MS = 30 * 86_400_000;

interface Props {
  summary: Summary;
  facts: GameFacts[];
  navigate: (p: Page) => void;
  status?: AnalyzerStatus;
  analysisEnabled: boolean;
}

export function AccuracyChart({ summary, facts, navigate, status, analysisEnabled }: Props) {
  const ours = summary.accuracyTrend;
  const site = facts
    .filter(f => f.side !== null && f.siteAccuracy !== undefined && f.date !== null)
    .sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : a.id < b.id ? -1 : 1));
  // One dot per game; only our rolling average is a line. It rolls over daily means, so several games
  // on one day give one point instead of a zigzag.
  const ourPoints = ours.map(p => ({ x: toTime(p.date), y: p.accuracy, id: p.id }));
  const average = rollingAverage(mergeSameX(ourPoints), AVERAGE_OF);
  const series: LineSeries[] = [];
  if (ourPoints.length) series.push({ name: 'Ours', color: SERIES.primary, points: ourPoints, mark: 'dot' });
  if (average.length) series.push({ name: `${AVERAGE_OF}-day average`, color: SERIES.primary, points: average, breakGapMs: GAP_MS });
  if (site.length) {
    series.push({ name: 'Chess.com', color: SERIES.secondary, mark: 'dot', points: site.map(f => ({ x: toTime(f.date!), y: f.siteAccuracy!, id: f.id })) });
  }
  const withAcc = facts.filter(f => f.accuracy !== undefined);
  const avg = withAcc.length ? withAcc.reduce((s, f) => s + f.accuracy!, 0) / withAcc.length : null;
  const undated = withAcc.length - ours.length;

  return (
    <Card aria-label="Accuracy">
      <CardHeader>
        <CardTitle>Accuracy</CardTitle>
        <CardDescription>
          Your accuracy per game from our engine analysis, from {plural(withAcc.length, 'analysed game')}
          {site.length > 0 && <>; Chess.com's own figure from {plural(site.length, 'game')} it reviewed</>}.
          {average.length > 0 && <> The line averages your last {AVERAGE_OF} days played (each day's games averaged first).</>}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {avg !== null && (
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-fg">{oneDecimal(avg)}%</span>
            <span className="text-sm text-muted">average</span>
          </div>
        )}
        {withAcc.length === 0 && <AnalyzerProgress status={status} enabled={analysisEnabled} navigate={navigate} />}
        {series.length > 0 && (
          <LineChart series={series} label="Accuracy per game" yDomain={[0, 100]} formatX={formatDay}
            formatY={v => `${Math.round(v)}%`} selectHint="Select a game to open it in Review."
            onSelect={p => p.id && navigate({ name: 'review', gameId: p.id })} />
        )}
        {undated > 0 && <p className="m-0 text-xs text-muted">{plural(undated, 'undated game')} not plotted.</p>}
      </CardContent>
    </Card>
  );
}
