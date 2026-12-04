import { useMemo, useState } from 'react';
import type { GameFacts } from '../../analytics/facts';
import type { RatedClass, RatingHistory } from '../../import/profiles';
import { LineChart, SERIES, type LinePoint } from '../charts/LineChart';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../kit/Card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../kit/Tabs';
import { CLASS_NAME } from './ProfileCard';
import { formatDay, plural, toTime } from './format';

const CLASSES: RatedClass[] = ['bullet', 'blitz', 'rapid', 'classical', 'daily'];

/**
 * Chess.com's own class for a PGN TimeControl tag: estimated duration base + 40 × increment seconds,
 * under 180 s bullet, under 600 s blitz, otherwise rapid (it has no classical pool). Daily ("1/86400"),
 * unlimited and unreadable controls give null.
 */
export function chessComClass(tag: string | undefined): 'bullet' | 'blitz' | 'rapid' | null {
  const m = tag === undefined ? null : /^(\d+)(?:\+(\d+))?$/.exec(tag.trim());
  if (!m) return null;
  const est = Number(m[1]) + 40 * Number(m[2] ?? 0);
  return est < 180 ? 'bullet' : est < 600 ? 'blitz' : 'rapid';
}

/**
 * The user's rating in each imported, dated Chess.com game against a person, by Chess.com's own
 * time class (read from each game's TimeControl tag), oldest first.
 */
export function chessComHistory(
  all: GameFacts[], timeControlOf: (id: string) => string | undefined,
): Partial<Record<RatedClass, LinePoint[]>> {
  const out: Partial<Record<RatedClass, LinePoint[]>> = {};
  const games = all
    .filter(f => f.site === 'chess.com' && f.userElo !== undefined && f.date !== null && !f.vsComputer)
    .sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : a.id < b.id ? -1 : 1));
  for (const f of games) {
    const cls = chessComClass(timeControlOf(f.id));
    if (cls) (out[cls] ??= []).push({ x: toTime(f.date!), y: f.userElo!, id: f.id });
  }
  return out;
}

interface Props {
  lichess?: { username: string; history?: RatingHistory };
  chessCom?: { username: string; points: Partial<Record<RatedClass, LinePoint[]>> };
}

function Panel({ title, caption, points, empty, mark }: {
  title: string; caption: string; points: LinePoint[] | undefined; empty: string; mark?: 'line' | 'dot';
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="m-0 text-sm font-semibold text-fg">{title}</h3>
        {points?.length ? <span className="text-xs text-muted">{caption}</span> : null}
      </div>
      {points?.length
        ? <LineChart series={[{ name: title, color: SERIES.primary, points, mark }]} label={`${title} rating, ${caption}`}
            formatX={formatDay} formatY={v => String(Math.round(v))} height={180} />
        : <p className="m-0 rounded-md border border-dashed border-line-strong px-3 py-6 text-center text-xs text-muted">{empty}</p>}
    </div>
  );
}

export function RatingChart({ lichess, chessCom }: Props) {
  const lichessPoints = useMemo(() => {
    const out: Partial<Record<RatedClass, LinePoint[]>> = {};
    for (const cls of CLASSES) {
      const pts = lichess?.history?.[cls];
      if (pts?.length) out[cls] = pts.map(p => ({ x: toTime(p.date), y: p.rating }));
    }
    return out;
  }, [lichess?.history]);
  const ccPoints = chessCom?.points ?? {};
  const counts = CLASSES.map(c => ({ c, n: (lichessPoints[c]?.length ?? 0) + (ccPoints[c]?.length ?? 0) })).filter(x => x.n > 0);
  const fallback = counts.length ? counts.reduce((a, b) => (b.n > a.n ? b : a)).c : undefined;
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const tab = picked && counts.some(x => x.c === picked) ? picked : fallback;

  return (
    <Card aria-label="Rating history">
      <CardHeader>
        <CardTitle>Rating history</CardTitle>
        <CardDescription>Ratings from each site's own pool; the two sites' numbers aren't comparable.</CardDescription>
      </CardHeader>
      <CardContent>
        {!tab ? (
          <p className="m-0 text-sm text-muted">
            No rating history yet. {lichess ? 'Lichess history appears once its profile loads; ' : ''}
            {chessCom ? 'Chess.com history comes from your imported Chess.com games.' : ''}
          </p>
        ) : (
          <Tabs value={tab} onValueChange={setPicked}>
            <div className="overflow-x-auto">
              <TabsList aria-label="Time class">
                {counts.map(({ c }) => <TabsTrigger key={c} value={c}>{CLASS_NAME[c]}</TabsTrigger>)}
              </TabsList>
            </div>
            {counts.map(({ c }) => {
              const cc = ccPoints[c];
              return (
                <TabsContent key={c} value={c} className="grid gap-6 lg:grid-cols-2">
                  {lichess && (
                    <Panel title="Lichess" caption="rating history from Lichess" points={lichessPoints[c]}
                      empty={`No Lichess ${CLASS_NAME[c].toLowerCase()} history.`} />
                  )}
                  {chessCom && (
                    <Panel title="Chess.com" mark="dot" caption={`from your ${plural(cc?.length ?? 0, 'imported game')}`} points={cc}
                      empty={c === 'daily'
                        ? "Chess.com daily games aren't charted: their ratings come from imported live games only."
                        : `No imported Chess.com ${CLASS_NAME[c].toLowerCase()} games with a rating.`} />
                  )}
                </TabsContent>
              );
            })}
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
}
