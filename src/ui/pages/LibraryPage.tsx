import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Page } from '../../App';
import type { Color } from '../../analysis/types';
import { timeClassOf, type TimeClass } from '../../chess/timeControl';
import { isTraining, isVsComputer } from '../../analytics/facts';
import { RELOAD_INTERVAL_MS, useThrottledReload } from '../../analytics/useAccountData';
import { endReason, userColor, type EndReason, type ImportedGame } from '../../import/pgn';
import { loadOpenings, openingFor, type OpeningIndex } from '../../openings/lookup';
import { deleteGame, getBestAnalyses, listGames } from '../../storage/db';
import { useSettings } from '../../storage/SettingsContext';
import ImportPanel from '../components/ImportPanel';
import { Badge } from '../kit/Badge';
import { Button } from '../kit/Button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../kit/Dialog';
import { EmptyState } from '../kit/EmptyState';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../kit/Select';
import { Skeleton } from '../kit/Skeleton';

type Outcome = 'W' | 'L' | 'D' | '—';

function outcome(result: string, color: Color | null): Outcome {
  if (!color) return '—';
  if (result === '1/2-1/2') return 'D';
  if (result === '1-0') return color === 'w' ? 'W' : 'L';
  if (result === '0-1') return color === 'b' ? 'W' : 'L';
  return '—';
}

const CHIP = {
  W: { variant: 'best', label: 'Win' },
  L: { variant: 'blunder', label: 'Loss' },
  D: { variant: 'neutral', label: 'Draw' },
  '—': { variant: 'neutral', label: 'Result unknown' },
} as const;

const SITE_LABEL = { 'chess.com': 'Chess.com', lichess: 'Lichess', other: 'Other' } as const;
const CLASS_LABEL: Record<TimeClass, string> = {
  bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', unlimited: 'Unlimited', unknown: 'Unknown',
};
const REASON_LABEL: Record<EndReason, string> = {
  checkmate: 'Checkmate', resignation: 'Resignation', timeout: 'On time', stalemate: 'Stalemate',
  repetition: 'Repetition', agreement: 'Agreement', insufficient: 'Insufficient material',
  'fifty-move': 'Fifty-move rule', abandoned: 'Abandoned', other: '',
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDate(d: string): string {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(d);
  return m && MONTHS[Number(m[2]) - 1] ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : d;
}

const SITE_FILTERS = [['all', 'All sites'], ['chess.com', 'Chess.com'], ['lichess', 'Lichess'], ['other', 'Other']] as const;
const RESULT_FILTERS = [['all', 'All results'], ['W', 'Wins'], ['L', 'Losses'], ['D', 'Draws']] as const;
const CLASS_FILTERS: [string, string][] = [
  ['all', 'All time classes'],
  ...(['bullet', 'blitz', 'rapid', 'classical', 'unlimited'] as const).map(c => [c, CLASS_LABEL[c]] as [string, string]),
];

function Filter({ label, value, onChange, options, className }: {
  label: string; value: string; onChange: (v: string) => void; options: readonly (readonly [string, string])[]; className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={className}><SelectValue /></SelectTrigger>
      <SelectContent>
        {options.map(([v, text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/** Opening names by game id, per opening index: a game's moves never change, so each is looked up once. */
const nameCache = new WeakMap<OpeningIndex, Map<string, string | null>>();
function cachedOpeningName(index: OpeningIndex, g: ImportedGame): string | null {
  let names = nameCache.get(index);
  if (!names) nameCache.set(index, names = new Map());
  let name = names.get(g.id);
  if (name === undefined) {
    name = openingFor(index, g.sanMoves)?.name ?? null;
    names.set(g.id, name);
  }
  return name;
}

/** The opening family, grouped as Account's openings report does: the name up to the first ':'. */
const familyOf = (name: string) => name.split(':')[0].trim();

export default function LibraryPage({
  navigate, opening, openingSide, includeComputer = true, analysisDone = 0, reloadThrottleMs = RELOAD_INTERVAL_MS,
}: {
  navigate: (p: Page) => void; opening?: string; openingSide?: Color;
  /** With an opening filter from Account: false leaves out games vs the computer, as Account did. */
  includeComputer?: boolean;
  /** The background analyzer's done count: the list reloads (throttled) when it changes. */
  analysisDone?: number;
  reloadThrottleMs?: number;
}) {
  const [settings] = useSettings();
  const [games, setGames] = useState<ImportedGame[]>([]);
  const [accuracy, setAccuracy] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [siteFilter, setSiteFilter] = useState('all');
  const [resultFilter, setResultFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  // the side the user played comes with the opening (Account's rows are per side); cleared together
  const [openingFilter, setOpeningFilter] = useState(opening);
  const sideFilter = openingFilter !== undefined ? openingSide : undefined;
  const hideComputer = openingFilter !== undefined && !includeComputer;
  const [openings, setOpenings] = useState<OpeningIndex | null>(null);
  const [openingsFailed, setOpeningsFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    loadOpenings().then(i => { if (alive) setOpenings(i); })
      .catch(() => { if (alive) setOpeningsFailed(true); /* rows just show no opening name */ });
    return () => { alive = false; };
  }, []);

  const openingNames = useMemo(() => {
    const names: Record<string, string> = {};
    if (!openings) return names;
    for (const g of games) {
      const name = cachedOpeningName(openings, g);
      if (name) names[g.id] = name;
    }
    return names;
  }, [openings, games]);

  const latest = useRef(0);
  const [reloadTick, setReloadTick] = useState(0);
  const lastLoad = useThrottledReload(analysisDone, reloadThrottleMs, setReloadTick);
  const refresh = useCallback(async () => {
    const req = ++latest.current;
    lastLoad.current = Date.now();
    // the best stored analysis at any depth, e.g. a background depth-12 one
    const [list, best] = await Promise.all([listGames(), getBestAnalyses()]);
    const acc: Record<string, number> = {};
    for (const g of list) {
      const c = userColor(g, settings.usernames);
      const a = best.get(g.id);
      if (a && c && a.complete) acc[g.id] = Math.round(a.accuracy[c]);
    }
    if (req !== latest.current) return; // superseded by a newer refresh, or unmounted
    setGames(list);
    setAccuracy(acc);
    setLoaded(true);
  }, [settings.usernames, lastLoad]);

  useEffect(() => {
    void refresh();
    return () => { latest.current++; };
  }, [refresh, reloadTick]);

  async function remove(g: ImportedGame) {
    if (!window.confirm('Delete this game?')) return;
    await deleteGame(g.id);
    await refresh();
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return games.filter(g => {
      const c = userColor(g, settings.usernames);
      if (siteFilter !== 'all' && g.site !== siteFilter) return false;
      if (resultFilter !== 'all' && outcome(g.result, c) !== resultFilter) return false;
      if (classFilter !== 'all' && timeClassOf(g.timeControl) !== classFilter) return false;
      if (openingFilter !== undefined && familyOf(openingNames[g.id] ?? '') !== openingFilter) return false;
      if (sideFilter !== undefined && c !== sideFilter) return false;
      if (hideComputer && isVsComputer(g, c)) return false;
      return !q || g.white.toLowerCase().includes(q) || g.black.toLowerCase().includes(q);
    });
  }, [games, settings.usernames, query, siteFilter, resultFilter, classFilter, openingFilter, sideFilter, hideComputer, openingNames]);

  // opening names load in their own chunk; until then an opening filter can't be applied
  const chipText = `${openingFilter}${sideFilter ? ` · as ${sideFilter === 'w' ? 'White' : 'Black'}` : ''}`
    + (hideComputer ? ' · games vs the computer left out' : '');
  const waitingForOpenings = openingFilter !== undefined && openings === null && !openingsFailed;
  const noNames = !settings.usernames.chesscom.length && !settings.usernames.lichess.length;
  const openImport = () => setImportOpen(true);
  const filtered = query.trim() !== '' || siteFilter !== 'all' || resultFilter !== 'all' || classFilter !== 'all'
    || openingFilter !== undefined;
  const clearFilters = () => {
    setQuery(''); setSiteFilter('all'); setResultFilter('all'); setClassFilter('all'); setOpeningFilter(undefined);
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6 md:px-6">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="m-0 text-xl font-bold tracking-tight">Library</h1>
          {loaded && games.length > 0 && (
            <span className="text-sm text-muted tabular-nums">
              {rows.length === games.length ? games.length : `${rows.length} of ${games.length}`}
            </span>
          )}
        </div>
        {games.length > 0 && <Button variant="primary" onClick={openImport}>Import games</Button>}
      </header>

      {noNames && (
        <div role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-sm text-muted">
          <span>Set your usernames so games show your colour and result.</span>
          <Button size="sm" onClick={() => navigate({ name: 'settings' })}>Set your usernames</Button>
        </div>
      )}

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Import games</DialogTitle>
            <DialogDescription>Fetch from Chess.com or Lichess, paste a PGN, or upload PGN files.</DialogDescription>
          </DialogHeader>
          <ImportPanel settings={settings} onImported={() => { void refresh(); }} />
        </DialogContent>
      </Dialog>

      {(!loaded || (waitingForOpenings && games.length > 0)) && (
        <div className="flex flex-col gap-2" aria-label="Loading games">
          {[0, 1, 2].map(i => <Skeleton key={i} className="h-16" />)}
        </div>
      )}

      {loaded && games.length === 0 && (
        <EmptyState title="No games yet"
          body={<p>Import your games from Chess.com or Lichess, or paste a PGN, then review them move by move.</p>}
          action={{ label: 'Import games', onClick: openImport }} />
      )}

      {games.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" aria-label="Search games" placeholder="Search by player" value={query}
            onChange={e => setQuery(e.target.value)}
            className="h-10 min-w-40 flex-1 rounded-md border border-line bg-raised px-3 text-sm text-fg placeholder:text-subtle hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" />
          <Filter label="Site" value={siteFilter} onChange={setSiteFilter} options={SITE_FILTERS} className="w-36" />
          <Filter label="Result" value={resultFilter} onChange={setResultFilter} options={RESULT_FILTERS} className="w-36" />
          <Filter label="Time class" value={classFilter} onChange={setClassFilter} options={CLASS_FILTERS} className="w-44" />
          {openingFilter !== undefined && (
            <button type="button" data-slot="filter-chip" aria-label={`Clear opening filter ${chipText}`}
              onClick={() => setOpeningFilter(undefined)}
              className="inline-flex h-10 max-w-full cursor-pointer items-center gap-2 rounded-md border border-accent/40 bg-accent/12 px-3 text-sm text-fg hover:border-accent/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <span className="truncate"><span className="text-muted">Opening:</span> {chipText}</span>
              <span aria-hidden="true" className="text-muted">✕</span>
            </button>
          )}
        </div>
      )}

      {games.length > 0 && rows.length === 0 && !waitingForOpenings && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
          <p className="m-0">No games match these filters</p>
          {filtered && <Button size="sm" onClick={clearFilters}>Clear filters</Button>}
        </div>
      )}

      <ul aria-label="Games" className="m-0 flex list-none flex-col gap-2 p-0">
        {!waitingForOpenings && rows.map(g => {
          const c = userColor(g, settings.usernames);
          const result = outcome(g.result, c);
          const chip = CHIP[result];
          const opponent = c ? (c === 'w' ? g.black : g.white) : `${g.white} vs ${g.black}`;
          const rating = c ? (c === 'w' ? g.blackElo : g.whiteElo) : undefined;
          const tc = timeClassOf(g.timeControl);
          const reason = REASON_LABEL[endReason(g)];
          const opening = openingNames[g.id];
          const siteAcc = c ? g.siteAccuracy?.[c === 'w' ? 'white' : 'black'] : undefined;
          const acc = accuracy[g.id] ?? (siteAcc !== undefined ? Math.round(siteAcc) : undefined);
          const accText = acc === undefined ? '' : `${accuracy[g.id] === undefined ? 'Chess.com accuracy' : 'Accuracy'} ${acc}%`;
          return (
            <li key={g.id}
              className="flex items-stretch rounded-lg border border-line bg-surface transition-colors hover:border-line-strong hover:bg-raised">
              <button type="button" data-slot="game-row-main" onClick={() => navigate({ name: 'review', gameId: g.id })}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent px-3 py-3 text-left text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:gap-4 md:px-4">
                <Badge variant={chip.variant} aria-label={chip.label} className="w-7 justify-center px-0">{result}</Badge>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold">
                    {opponent}{rating && <span className="ml-1.5 font-normal text-muted tabular-nums">({rating})</span>}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    <span>{c ? (c === 'w' ? 'White' : 'Black') : '—'}</span>
                    <span>{SITE_LABEL[g.site]}</span>
                    {reason && <span>{reason}</span>}
                    {opening && <span data-slot="opening" className="max-w-full truncate text-subtle">{opening}</span>}
                    {/* below 640 px the accuracy and date join this wrapping line instead of squeezing the name */}
                    {accText && <span className="tabular-nums sm:hidden">{accText}</span>}
                    <span className="tabular-nums sm:hidden">{formatDate(g.date)}</span>
                  </span>
                </span>
                {isTraining(g) && <Badge variant="accent">Training</Badge>}
                {tc !== 'unknown' && <Badge className="hidden sm:inline-flex">{CLASS_LABEL[tc]}</Badge>}
                {accText && <span className="hidden shrink-0 text-xs text-muted tabular-nums sm:inline">{accText}</span>}
                <span className="hidden shrink-0 text-xs text-muted tabular-nums sm:inline">{formatDate(g.date)}</span>
              </button>
              <div className="flex items-center pr-2">
                <Button variant="ghost" size="sm" aria-label={`Delete game ${g.white} vs ${g.black}`} onClick={() => void remove(g)}>
                  Delete
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
