import { useState } from 'react';
import { toast } from 'sonner';
import type { Page } from '../../App';
import { fetchItems, importItems, importSummary, unreadableSummary, type FetchSite } from '../../import/importGames';
import { useSettings } from '../../storage/SettingsContext';
import type { UsernameLists } from '../../storage/settings';
import { Button } from '../kit/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../kit/Dialog';

const SITES: { site: FetchSite; label: string }[] = [
  { site: 'lichess', label: 'Lichess username' },
  { site: 'chesscom', label: 'Chess.com username' },
];

const FIELD = 'h-10 w-full rounded-md border border-line bg-raised px-3 text-sm text-fg placeholder:text-subtle '
  + 'hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent '
  + 'disabled:cursor-not-allowed disabled:opacity-45';

/** `name` becomes the primary name for its site, keeping any other names already set. */
function withPrimary(lists: UsernameLists, site: FetchSite, name: string): UsernameLists {
  const rest = lists[site].filter(n => n.toLowerCase() !== name.toLowerCase());
  return { ...lists, [site]: [name, ...rest] };
}

interface Props {
  /** Rescan for unanalysed games once the import is stored. */
  refresh: () => void;
  navigate?: (p: Page) => void;
}

/** First-run dialog: what the app does, and an optional import of the user's recent games. */
export default function Welcome({ refresh, navigate }: Props) {
  const [settings, update] = useSettings();
  const [names, setNames] = useState<Record<FetchSite, string>>({
    lichess: settings.usernames.lichess[0] ?? '',
    chesscom: settings.usernames.chesscom[0] ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const entries = SITES.map(({ site }) => [site, names[site].trim()] as const).filter(([, n]) => n);
  const skip = () => update({ onboarded: true });

  async function importNow() {
    let usernames = settings.usernames;
    for (const [site, n] of entries) usernames = withPrimary(usernames, site, n);
    update({ usernames });
    setBusy(true);
    setError('');
    let added = 0, duplicates = 0, empty = 0;
    const unreadable: string[] = [];
    const failures: string[] = [];
    for (const [site, n] of entries) {
      try {
        const o = await importItems(await fetchItems(site, n, settings.chesscomFetch), 'fetch');
        added += o.added; duplicates += o.duplicates; empty += o.empty; unreadable.push(...o.errors);
      } catch (e) {
        failures.push(e instanceof Error ? e.message : 'Something went wrong.');
      }
    }
    setBusy(false);
    if (failures.length === entries.length) { setError(failures.join(' ')); return; }
    refresh();
    toast.success(importSummary({ added, duplicates, empty, errors: unreadable }));
    if (unreadable.length) toast.error(unreadableSummary(unreadable.length));
    for (const f of failures) toast.error(f);
    update({ onboarded: true });
    navigate?.({ name: 'library' });
  }

  return (
    <Dialog open={!settings.onboarded} onOpenChange={open => { if (!open && !busy) skip(); }}>
      <DialogContent className="max-w-lg" aria-describedby="welcome-intro">
        <DialogHeader>
          <DialogTitle>Welcome to Chess Trainer</DialogTitle>
          <DialogDescription id="welcome-intro">
            Play Stockfish, bring in your own games, and see what went wrong in each one, move by move.
            Everything runs and stays in this browser.
          </DialogDescription>
        </DialogHeader>

        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm text-muted">
          <li><span className="font-medium text-fg">Play</span>: a timed or untimed game against the engine at 10 levels.</li>
          <li><span className="font-medium text-fg">Library and Review</span>: your games, with every move rated and the mistakes explained.</li>
          <li><span className="font-medium text-fg">Account</span>: ratings, results, openings and your most common mistakes.</li>
        </ul>

        <form className="flex flex-col gap-3" onSubmit={e => { e.preventDefault(); if (entries.length && !busy) void importNow(); }}>
          <p className="m-0 text-sm text-muted">
            Add your usernames to import your recent games now. Both are optional, and you can change them later in Settings.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {SITES.map(({ site, label }) => (
              <label key={site} className="flex flex-col gap-1.5 text-sm font-medium text-muted">{label}
                <input type="text" className={FIELD} value={names[site]} autoComplete="off" disabled={busy}
                  onChange={e => setNames(v => ({ ...v, [site]: e.target.value }))} />
              </label>
            ))}
          </div>
          {error && (
            <div role="alert" className="rounded-md border border-danger/45 bg-danger/12 px-3 py-2 text-sm text-danger-fg">{error}</div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={skip}>Skip</Button>
            <Button type="submit" variant="primary" disabled={busy || entries.length === 0}>
              {busy ? 'Importing…' : 'Import my recent games'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
