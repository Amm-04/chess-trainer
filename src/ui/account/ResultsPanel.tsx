import type { ReactNode } from 'react';
import type { GameFacts } from '../../analytics/facts';
import type { Summary } from '../../analytics/summaries';
import type { EndReason } from '../../import/pgn';
import { BarChart, SegmentedBar, type BarRow } from '../charts/BarChart';
import { OUTCOME } from '../charts/LineChart';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../kit/Card';
import { percent, plural } from './format';

type Record3 = { win: number; draw: number; loss: number };

const KEYS = [
  { key: 'win', name: 'Wins', color: OUTCOME.win },
  { key: 'draw', name: 'Draws', color: OUTCOME.draw },
  { key: 'loss', name: 'Losses', color: OUTCOME.loss },
];
const parts = (r: Record3) => KEYS.map(k => ({ ...k, value: r[k.key as keyof Record3] }));
const games = (r: Record3) => r.win + r.draw + r.loss;
const row = (key: string, label: string, r: Record3): BarRow => {
  const n = games(r);
  return { key, label, parts: parts(r), note: `${plural(n, 'game')} · ${percent(r.win, n)}% won` };
};

const CLASS_LABEL: Record<string, string> = {
  bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', unlimited: 'Unlimited', unknown: 'Unknown time control',
};
const CLASS_ORDER = ['bullet', 'blitz', 'rapid', 'classical', 'unlimited', 'unknown'];
const BAND_LABEL: Record<string, string> = {
  '<-200': 'Rated 200+ below you', '-200..-100': '100–200 below', '-100..0': '0–100 below',
  '0..100': '0–100 above', '100..200': '100–200 above', '>200': 'Rated 200+ above you',
};
const END_LABEL: Record<EndReason, string> = {
  checkmate: 'Checkmate', resignation: 'Resignation', timeout: 'On time', stalemate: 'Stalemate',
  repetition: 'Repetition', agreement: 'Draw by agreement', insufficient: 'Insufficient material',
  'fifty-move': 'Fifty-move rule', abandoned: 'Abandoned', other: 'Other or not recorded',
};
const KIND = { win: ['win', 'wins'], loss: ['loss', 'losses'], draw: ['draw', 'draws'] } as const;

function Block({ title, caption, children }: { title: string; caption?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="m-0 text-sm font-semibold text-fg">{title}</h3>
        {caption && <span className="text-xs text-muted">{caption}</span>}
      </div>
      {children}
    </div>
  );
}

export function ResultsPanel({ summary, facts }: { summary: Summary; facts: GameFacts[] }) {
  const { results, undecided, unknownSide, byColor, streaks } = summary;
  const decided = games(results);
  const timeRows = CLASS_ORDER.filter(c => summary.byTimeClass[c] && games(summary.byTimeClass[c]) > 0)
    .map(c => row(c, CLASS_LABEL[c], summary.byTimeClass[c]));
  const colorRows = [row('w', 'As White', byColor.w), row('b', 'As Black', byColor.b)].filter(r => r.parts.some(p => p.value > 0));
  const bandRows = summary.byOppRating.filter(b => games(b) > 0).map(b => row(b.band, BAND_LABEL[b.band] ?? b.band, b));
  const rated = summary.byOppRating.reduce((s, b) => s + games(b), 0);
  const undatedDecided = facts.filter(f => f.side !== null && f.outcome !== null && f.date === null).length;
  const endings = (Object.entries(summary.endings) as [EndReason, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);

  const notCounted = [
    undecided > 0 && `${plural(undecided, 'game')} without a result`,
    unknownSide > 0 && `${plural(unknownSide, 'game')} where your side is unknown (no username match)`,
  ].filter(Boolean);

  return (
    <Card aria-label="Results">
      <CardHeader>
        <CardTitle>Results</CardTitle>
        <CardDescription>From {plural(decided, 'game')} with a result.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p className="m-0 text-lg font-semibold text-fg">
            {plural(results.win, 'win')} · {plural(results.draw, 'draw')} · {plural(results.loss, 'loss', 'losses')}
          </p>
          {decided > 0 && <SegmentedBar tall parts={parts(results)} label="Results" />}
          {notCounted.length > 0 && (
            <p className="m-0 text-xs text-muted">Not counted: {notCounted.join('; ')}.</p>
          )}
        </div>

        {decided > 0 && (
          <div className="grid gap-6 md:grid-cols-2">
            <Block title="By time control">
              <BarChart rows={timeRows} keys={KEYS} label="Results by time control" normalize />
            </Block>
            <Block title="By colour">
              <BarChart rows={colorRows} keys={KEYS} label="Results by colour" normalize />
            </Block>
            <Block title="By opponent rating" caption={`from ${plural(rated, 'game')} with both ratings`}>
              {bandRows.length
                ? <BarChart rows={bandRows} keys={KEYS} label="Results by opponent rating" normalize />
                : <p className="m-0 text-xs text-muted">No games with both players' ratings.</p>}
            </Block>
            <div className="flex flex-col gap-6">
              <Block title="Streaks" caption={`from ${plural(decided - undatedDecided, 'dated game')}`}>
                <dl className="m-0 grid grid-cols-2 gap-3">
                  <div className="rounded-md border border-line bg-raised px-3 py-2">
                    <dt className="text-xs text-muted">Current streak</dt>
                    <dd className="m-0 text-lg font-semibold text-fg">
                      {streaks.current ? plural(streaks.current.length, KIND[streaks.current.kind][0], KIND[streaks.current.kind][1]) : '—'}
                    </dd>
                  </div>
                  <div className="rounded-md border border-line bg-raised px-3 py-2">
                    <dt className="text-xs text-muted">Best win streak</dt>
                    <dd className="m-0 text-lg font-semibold text-fg">{plural(streaks.bestWin, 'win')}</dd>
                  </div>
                </dl>
                {undatedDecided > 0 && (
                  <p className="m-0 text-xs text-muted">
                    {plural(undatedDecided, 'undated game')} {undatedDecided === 1 ? "isn't" : "aren't"} counted in streaks.
                  </p>
                )}
              </Block>
            </div>
          </div>
        )}

        {endings.length > 0 && (
          <Block title="How games ended" caption={`from ${plural(summary.total, 'game')}`}>
            <ul className="m-0 grid list-none gap-x-6 gap-y-1 p-0 text-sm sm:grid-cols-2">
              {endings.map(([reason, n]) => (
                <li key={reason} className="flex justify-between gap-3 border-b border-line py-1">
                  <span className="text-muted">{END_LABEL[reason]}</span>
                  <span className="text-fg tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          </Block>
        )}
      </CardContent>
    </Card>
  );
}
