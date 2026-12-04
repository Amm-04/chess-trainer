import type { Page } from '../../App';
import type { Color } from '../../analysis/types';
import type { GameFacts } from '../../analytics/facts';
import type { OpeningRow } from '../../analytics/summaries';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../kit/Card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../kit/Tabs';
import { oneDecimal, percent, plural } from './format';

const SIDES: [Color, string][] = [['w', 'As White'], ['b', 'As Black']];

function Rows({ rows, navigate, includeComputer }: { rows: OpeningRow[]; navigate: (p: Page) => void; includeComputer: boolean }) {
  if (!rows.length) return <p className="m-0 text-sm text-muted">No games with a recognised opening on this side.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] border-collapse text-sm tabular-nums">
        <thead className="text-xs text-muted">
          <tr>
            <th className="pb-2 text-left font-medium">Opening</th>
            <th className="pb-2 text-right font-medium">Games</th>
            <th className="pb-2 text-right font-medium" title="Wins / draws / losses">W / D / L</th>
            <th className="pb-2 text-right font-medium" title="Wins out of games with a result">Won</th>
            <th className="pb-2 text-right font-medium" title="Average of our accuracy over the analysed games">Accuracy</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const decided = r.win + r.draw + r.loss;
            const won = percent(r.win, decided);
            return (
              <tr key={`${r.side}${r.name}`} className="border-t border-line">
                <td className="py-1.5 pr-3">
                  <button type="button" data-slot="opening-link" onClick={() => navigate({ name: 'library', opening: r.name, openingSide: r.side, includeComputer })}
                    title="Show these games in the Library"
                    className="cursor-pointer rounded-sm border-0 bg-transparent p-0 text-left text-fg hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                    <span className="mr-2 text-xs text-subtle">{r.eco}</span>{r.name}
                  </button>
                </td>
                <td className="py-1.5 text-right text-fg">{r.games}</td>
                <td className="py-1.5 text-right text-muted">
                  {r.win} / {r.draw} / {r.loss}
                  {r.undecided > 0 && <span title="Games without a result"> (+{r.undecided} no result)</span>}
                </td>
                <td className="py-1.5 text-right text-muted">{won === null ? '—' : `${won}%`}</td>
                <td className="py-1.5 text-right">
                  {r.avgAccuracy !== undefined && <span className="text-fg">{oneDecimal(r.avgAccuracy)}% </span>}
                  <span className="text-xs text-muted">accuracy {r.analysed} of {r.games}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function OpeningsTable({ openings, facts, openingsLoaded, navigate, includeComputer }: {
  openings: OpeningRow[]; facts: GameFacts[]; openingsLoaded: boolean; navigate: (p: Page) => void;
  /** Account's filter: the Library opened from a row matches it. */
  includeComputer: boolean;
}) {
  const mine = facts.filter(f => f.side !== null);
  const unnamed = mine.filter(f => f.opening === null).length;
  return (
    <Card aria-label="Openings">
      <CardHeader>
        <CardTitle>Openings</CardTitle>
        <CardDescription>
          By opening family, from {plural(mine.length - unnamed, 'game')} with a recognised opening. "Accuracy n of N" is how many of
          the N games are analysed. Select an opening to see its games.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!openingsLoaded ? (
          <p className="m-0 text-sm text-muted">Opening names couldn't be loaded. Reload the page to try again.</p>
        ) : (
          <Tabs defaultValue="w">
            <TabsList aria-label="Side">
              {SIDES.map(([s, label]) => <TabsTrigger key={s} value={s}>{label}</TabsTrigger>)}
            </TabsList>
            {SIDES.map(([s]) => (
              <TabsContent key={s} value={s}><Rows rows={openings.filter(r => r.side === s)} navigate={navigate} includeComputer={includeComputer} /></TabsContent>
            ))}
          </Tabs>
        )}
        {openingsLoaded && unnamed > 0 && (
          <p className="m-0 text-xs text-muted">{plural(unnamed, 'game')} had no recognised opening and {unnamed === 1 ? "isn't" : "aren't"} listed.</p>
        )}
      </CardContent>
    </Card>
  );
}
