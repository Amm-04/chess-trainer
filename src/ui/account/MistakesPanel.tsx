import type { Page } from '../../App';
import type { AnalyzerStatus } from '../../analysis/backgroundAnalyzer';
import type { ErrorCounts, Phase } from '../../analytics/facts';
import type { Summary } from '../../analytics/summaries';
import { MOTIF_NAME } from '../components/ExplanationPanel';
import { BarChart, type BarRow } from '../charts/BarChart';
import { SEVERITY } from '../charts/LineChart';
import { Button } from '../kit/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../kit/Card';
import { AnalyzerProgress } from './AccuracyChart';
import { oneDecimal, plural } from './format';

const LABELS: { key: keyof ErrorCounts; name: string }[] = [
  { key: 'inaccuracy', name: 'Inaccuracies' }, { key: 'mistake', name: 'Mistakes' }, { key: 'blunder', name: 'Blunders' },
];
const KEYS = LABELS.map(l => ({ ...l, color: SEVERITY[l.key] }));
const PHASES: [Phase, string][] = [['opening', 'Opening (moves 1–10)'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame']];

interface Props {
  mistakes: Summary['mistakes'];
  analysed: number;
  navigate: (p: Page) => void;
  status?: AnalyzerStatus;
  analysisEnabled: boolean;
}

export function MistakesPanel({ mistakes, analysed, navigate, status, analysisEnabled }: Props) {
  const phaseRows: BarRow[] = PHASES.map(([phase, label]) => {
    const per = (k: keyof ErrorCounts) => (analysed ? mistakes.byPhase[phase][k] / analysed : 0);
    const total = LABELS.reduce((s, l) => s + per(l.key), 0);
    return { key: phase, label, parts: KEYS.map(k => ({ ...k, value: per(k.key) })), note: `${oneDecimal(total)} per game` };
  });

  return (
    <Card aria-label="Mistakes">
      <CardHeader>
        <CardTitle>Mistakes</CardTitle>
        <CardDescription>
          Your own moves only. Averages are per analysed game, over {plural(analysed, 'analysed game')}.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {analysed === 0 ? <AnalyzerProgress status={status} enabled={analysisEnabled} navigate={navigate} /> : (
          <>
            <dl className="m-0 grid grid-cols-3 gap-3">
              {LABELS.map(l => (
                <div key={l.key} className="flex flex-col gap-1 rounded-md border border-line bg-raised px-3 py-2">
                  <dt className="flex items-center gap-1.5 text-xs text-muted">
                    <span aria-hidden="true" className="inline-block size-2.5 rounded-[3px]" style={{ background: SEVERITY[l.key] }} />
                    {l.name}
                  </dt>
                  <dd className="m-0 text-xl font-semibold text-fg">
                    {oneDecimal(mistakes.perGame[l.key])}<span className="ml-1 text-xs font-normal text-muted">per game</span>
                  </dd>
                </div>
              ))}
            </dl>

            <div className="flex flex-col gap-3">
              <h3 className="m-0 text-sm font-semibold text-fg">By phase</h3>
              <BarChart rows={phaseRows} keys={KEYS} label="Errors per analysed game by phase" formatValue={oneDecimal} />
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h3 className="m-0 text-sm font-semibold text-fg">By motif</h3>
                <span className="text-xs text-muted">inaccuracies or worse that have an explanation</span>
              </div>
              {mistakes.motifs.length === 0
                ? <p className="m-0 text-sm text-muted">No explained mistakes in these games.</p>
                : (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {mistakes.motifs.map(m => (
                      <li key={m.motif} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2 first:border-t-0">
                        <span className="min-w-0 flex-1 text-sm text-fg">{MOTIF_NAME[m.motif]}</span>
                        <span className="text-sm text-muted tabular-nums">{plural(m.count, 'time')}</span>
                        <span className="flex items-center gap-1">
                          {m.examples.map((ex, i) => (
                            <Button key={`${ex.gameId}:${ex.ply}`} size="sm" variant={i === 0 ? 'secondary' : 'ghost'}
                              aria-label={`See example ${i + 1}: ${MOTIF_NAME[m.motif]}`}
                              title={i === 0 ? 'The most recent example' : undefined}
                              onClick={() => navigate({ name: 'review', gameId: ex.gameId, ply: ex.ply })}>
                              {i === 0 ? 'See example' : i + 1}
                            </Button>
                          ))}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
