import { useState } from 'react';
import { fetchChessComPgn, fetchLichessPgn } from '../../import/fetchers';
import { importPgnText, splitPgn } from '../../import/pgn';
import { saveGames } from '../../storage/db';
import { primaryName, type Settings } from '../../storage/settings';

type Tab = 'paste' | 'file' | 'username';
type FetchSite = 'chesscom' | 'lichess';
type Source = 'paste' | 'file' | 'fetch';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

interface Props { settings: Settings; onImported: () => void }

export default function ImportPanel({ settings, onImported }: Props) {
  const [tab, setTab] = useState<Tab>('paste');
  const [text, setText] = useState('');
  const [site, setSite] = useState<FetchSite>('chesscom');
  const [name, setName] = useState(primaryName(settings, 'chesscom') ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [fetchError, setFetchError] = useState('');

  async function run(texts: string[], source: Source) {
    let added = 0;
    let dups = 0;
    let empty = 0;
    const errs: string[] = [];
    for (const t of texts) {
      const r = importPgnText(t, source);
      // importPgnText drops in-batch duplicates silently; count them from the difference.
      const batchDups = splitPgn(t).length - r.games.length - r.errors.length - r.empty;
      const saved = await saveGames(r.games);
      added += saved.added;
      dups += saved.duplicates + batchDups;
      empty += r.empty;
      errs.push(...r.errors.map(e => e.error));
    }
    setMessage(`Imported ${plural(added, 'game', 'games')} (${plural(dups, 'duplicate', 'duplicates')} skipped)`
      + (empty > 0 ? `. ${plural(empty, 'empty game', 'empty games')} skipped.` : ''));
    setErrors(errs);
    onImported();
  }

  async function guarded(fn: () => Promise<void>) {
    setBusy(true); setFetchError(''); setMessage(''); setErrors([]);
    try { await fn(); } catch (e) {
      setFetchError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally { setBusy(false); }
  }

  const pickSite = (s: FetchSite) => { setSite(s); setName(primaryName(settings, s) ?? ''); };

  return (
    <section className="panel import-panel" aria-label="Import games">
      <div role="tablist" className="tabs" aria-label="Import method">
        {([['paste', 'Paste'], ['file', 'File'], ['username', 'Username']] as [Tab, string][]).map(([t, label]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{label}</button>
        ))}
      </div>

      {tab === 'paste' && (
        <div className="controls">
          <label>PGN text
            <textarea rows={6} value={text} onChange={e => setText(e.target.value)}
              placeholder="Paste one or more games in PGN format" />
          </label>
          <button type="button" className="primary" disabled={busy || !text.trim()}
            onClick={() => guarded(() => run([text], 'paste'))}>Import</button>
        </div>
      )}

      {tab === 'file' && (
        <div className="controls">
          <label>PGN files
            <input type="file" accept=".pgn" multiple disabled={busy}
              onChange={e => {
                const input = e.currentTarget;
                const files = Array.from(input.files ?? []);
                if (!files.length) return;
                void guarded(async () => { await run(await Promise.all(files.map(f => f.text())), 'file'); });
                input.value = '';
              }} />
          </label>
        </div>
      )}

      {tab === 'username' && (
        <div className="controls">
          <label>Site
            <select value={site} onChange={e => pickSite(e.target.value as FetchSite)}>
              <option value="chesscom">Chess.com</option>
              <option value="lichess">Lichess</option>
            </select>
          </label>
          <label>Username
            <input type="text" value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
          </label>
          <button type="button" className="primary" disabled={busy}
            onClick={() => guarded(async () => {
              const pgn = site === 'lichess' ? await fetchLichessPgn(name) : await fetchChessComPgn(name);
              await run([pgn], 'fetch');
            })}>{busy ? 'Fetching…' : 'Fetch'}</button>
        </div>
      )}

      {fetchError && <div className="alert" role="alert">{fetchError}</div>}
      {message && <p className="muted" role="status">{message}</p>}
      {errors.length > 0 && (
        <ul className="import-errors" aria-label="Import errors">
          {errors.map((e, i) => <li key={i}>{e}</li>)}
        </ul>
      )}
    </section>
  );
}
