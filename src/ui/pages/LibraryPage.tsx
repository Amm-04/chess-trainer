import { useCallback, useEffect, useRef, useState } from 'react';
import type { Page } from '../../App';
import type { Color } from '../../analysis/types';
import { userColor, type ImportedGame } from '../../import/pgn';
import { deleteGame, getAnalysis, listGames } from '../../storage/db';
import { loadSettings } from '../../storage/settings';
import ImportPanel from '../components/ImportPanel';

const SITE_LABEL = { 'chess.com': 'Chess.com', lichess: 'Lichess', other: 'Other' } as const;

function outcome(result: string, color: Color | null): 'W' | 'L' | 'D' | '—' {
  if (!color) return '—';
  if (result === '1/2-1/2') return 'D';
  if (result === '1-0') return color === 'w' ? 'W' : 'L';
  if (result === '0-1') return color === 'b' ? 'W' : 'L';
  return '—';
}

export default function LibraryPage({ navigate }: { navigate: (p: Page) => void }) {
  const [settings] = useState(loadSettings);
  const [games, setGames] = useState<ImportedGame[]>([]);
  const [accuracy, setAccuracy] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);

  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const req = ++latest.current;
    const list = await listGames();
    const acc: Record<string, number> = {};
    await Promise.all(list.map(async g => {
      const c = userColor(g, settings.usernames);
      const a = c ? await getAnalysis(g.id, settings.depth) : undefined;
      if (a && c && a.complete) acc[g.id] = Math.round(a.accuracy[c]);
    }));
    if (req !== latest.current) return; // superseded by a newer refresh, or unmounted
    setGames(list);
    setAccuracy(acc);
    setLoaded(true);
  }, [settings]);

  useEffect(() => {
    void refresh();
    return () => { latest.current++; };
  }, [refresh]);

  async function remove(g: ImportedGame) {
    if (!window.confirm('Delete this game?')) return;
    await deleteGame(g.id);
    await refresh();
  }

  const noNames = !settings.usernames.chesscom?.trim() && !settings.usernames.lichess?.trim();

  return (
    <div className="library">
      <h1>Library</h1>
      {noNames && (
        <div className="banner" role="status">
          <span>Set your usernames so games show your colour and result.</span>
          <button type="button" className="primary" onClick={() => navigate({ name: 'settings' })}>
            Set your usernames
          </button>
        </div>
      )}
      <ImportPanel settings={settings} onImported={() => { void refresh(); }} />
      <h2>Your games</h2>
      {loaded && games.length === 0 && (
        <p className="muted">No games yet. Use the import panel above to paste a PGN, upload a file, or fetch by username.</p>
      )}
      <ul className="game-list" aria-label="Games">
        {games.map(g => {
          const c = userColor(g, settings.usernames);
          const opponent = c ? (c === 'w' ? g.black : g.white) : `${g.white} vs ${g.black}`;
          return (
            <li key={g.id} className="game-row">
              <button type="button" className="game-main" onClick={() => navigate({ name: 'review', gameId: g.id })}>
                <span className="game-date">{g.date}</span>
                <span className="game-opp">{opponent}</span>
                <span>{c ? (c === 'w' ? 'White' : 'Black') : '—'}</span>
                <span className="game-result">{outcome(g.result, c)}</span>
                <span>{SITE_LABEL[g.site]}</span>
                {accuracy[g.id] !== undefined && <span>Accuracy {accuracy[g.id]}%</span>}
              </button>
              <button type="button" aria-label={`Delete game ${g.white} vs ${g.black}`} onClick={() => void remove(g)}>
                Delete
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
