import { useState } from 'react';
import { toast } from 'sonner';
import { refreshBackgroundAnalysis } from '../../analysis/backgroundAnalyzer';
import { fetchChessComGames, fetchLichessPgn } from '../../import/fetchers';
import { importPgnText, splitPgn, type ImportedGame } from '../../import/pgn';
import { saveGames } from '../../storage/db';
import { primaryName, type Settings } from '../../storage/settings';
import { Button } from '../kit/Button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../kit/Select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../kit/Tabs';

type FetchSite = 'chesscom' | 'lichess';
type Source = 'paste' | 'file' | 'fetch';
interface Item { text: string; siteAccuracy?: ImportedGame['siteAccuracy'] }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const FIELD = 'w-full rounded-md border border-line bg-raised px-3 text-sm text-fg placeholder:text-subtle '
  + 'hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent '
  + 'disabled:cursor-not-allowed disabled:opacity-45';
const LABEL = 'flex flex-col gap-1.5 text-sm font-medium text-muted';

interface Props { settings: Settings; onImported: () => void }

export default function ImportPanel({ settings, onImported }: Props) {
  const [text, setText] = useState('');
  const [site, setSite] = useState<FetchSite>('chesscom');
  const [name, setName] = useState(primaryName(settings, 'chesscom') ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [fetchError, setFetchError] = useState('');

  async function run(items: Item[], source: Source) {
    let dups = 0;
    let empty = 0;
    const errs: string[] = [];
    const games: ImportedGame[] = [];
    for (const { text: t, siteAccuracy } of items) {
      const r = importPgnText(t, source);
      // importPgnText drops in-batch duplicates silently; count them from the difference.
      dups += splitPgn(t).length - r.games.length - r.errors.length - r.empty;
      empty += r.empty;
      errs.push(...r.errors.map(e => e.error));
      for (const g of r.games) games.push(siteAccuracy ? { ...g, siteAccuracy } : g);
    }
    const saved = await saveGames(games);
    if (saved.added > 0) refreshBackgroundAnalysis();
    dups += saved.duplicates;
    const summary = `Imported ${plural(saved.added, 'game', 'games')} (${plural(dups, 'duplicate', 'duplicates')} skipped)`
      + (empty > 0 ? `. ${plural(empty, 'empty game', 'empty games')} skipped.` : '');
    setMessage(summary);
    setErrors(errs);
    if (saved.added > 0) toast.success(summary);
    else toast(summary);
    if (errs.length) toast.error(`${plural(errs.length, 'game', 'games')} couldn't be read.`);
    onImported();
  }

  async function guarded(fn: () => Promise<void>) {
    setBusy(true); setFetchError(''); setMessage(''); setErrors([]);
    try { await fn(); } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong.';
      setFetchError(msg);
      toast.error(msg);
    } finally { setBusy(false); }
  }

  const pickSite = (s: FetchSite) => { setSite(s); setName(primaryName(settings, s) ?? ''); };

  return (
    <section aria-label="Import games" className="flex flex-col gap-4">
      <Tabs defaultValue="username">
        <TabsList aria-label="Import method">
          <TabsTrigger value="username">Username</TabsTrigger>
          <TabsTrigger value="paste">Paste</TabsTrigger>
          <TabsTrigger value="file">File</TabsTrigger>
        </TabsList>

        <TabsContent value="username" className="flex flex-col gap-3">
          <div className={LABEL}>
            Site
            <Select value={site} onValueChange={v => pickSite(v as FetchSite)}>
              <SelectTrigger aria-label="Site"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="chesscom">Chess.com</SelectItem>
                <SelectItem value="lichess">Lichess</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className={LABEL}>Username
            <input type="text" className={`${FIELD} h-10`} value={name} autoComplete="off"
              onChange={e => setName(e.target.value)} />
          </label>
          <p className="m-0 text-xs text-subtle">
            {site === 'chesscom'
              ? `Fetches up to ${settings.chesscomFetch.maxGames} games from the last ${plural(settings.chesscomFetch.months, 'month', 'months')}.`
              : 'Fetches your 100 most recent games.'}
          </p>
          <Button variant="primary" disabled={busy}
            onClick={() => guarded(async () => {
              if (site === 'lichess') return run([{ text: await fetchLichessPgn(name) }], 'fetch');
              const fetched = await fetchChessComGames(name, settings.chesscomFetch);
              return run(fetched.map(g => ({ text: g.pgn, siteAccuracy: g.siteAccuracy })), 'fetch');
            })}>{busy ? 'Fetching…' : 'Fetch'}</Button>
        </TabsContent>

        <TabsContent value="paste" className="flex flex-col gap-3">
          <label className={LABEL}>PGN text
            <textarea rows={7} className={`${FIELD} py-2 font-mono text-xs`} value={text}
              onChange={e => setText(e.target.value)} placeholder="Paste one or more games in PGN format" />
          </label>
          <Button variant="primary" disabled={busy || !text.trim()}
            onClick={() => guarded(() => run([{ text }], 'paste'))}>Import</Button>
        </TabsContent>

        <TabsContent value="file" className="flex flex-col gap-3">
          <label className={LABEL}>PGN files
            <input type="file" accept=".pgn" multiple disabled={busy}
              className={`${FIELD} cursor-pointer py-2 file:mr-3 file:cursor-pointer file:rounded-sm file:border-0 file:bg-overlay file:px-2.5 file:py-1 file:text-sm file:text-fg`}
              onChange={e => {
                const input = e.currentTarget;
                const files = Array.from(input.files ?? []);
                if (!files.length) return;
                void guarded(async () => {
                  await run((await Promise.all(files.map(f => f.text()))).map(t => ({ text: t })), 'file');
                });
                input.value = '';
              }} />
          </label>
        </TabsContent>
      </Tabs>

      {fetchError && (
        <div role="alert" className="rounded-md border border-danger/45 bg-danger/12 px-3 py-2 text-sm text-danger-fg">
          {fetchError}
        </div>
      )}
      {message && <p className="m-0 text-sm text-muted" role="status">{message}</p>}
      {errors.length > 0 && (
        <ul aria-label="Import errors" className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-danger-fg">
          {errors.map((e, i) => <li key={i}>{e}</li>)}
        </ul>
      )}
    </section>
  );
}
