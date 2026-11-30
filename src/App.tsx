import { useRef, useState } from 'react';
import { StockfishEngine, type Engine } from './engine/engine';
import ComingSoon from './ui/pages/ComingSoon';
import PlayPage from './ui/pages/PlayPage';

export type Page =
  | { name: 'play' }
  | { name: 'library' }
  | { name: 'review'; gameId: string }
  | { name: 'settings' };

const NAV: { page: Page; label: string }[] = [
  { page: { name: 'play' }, label: 'Play' },
  { page: { name: 'library' }, label: 'Library' },
  { page: { name: 'settings' }, label: 'Settings' },
];

export default function App() {
  const [page, setPage] = useState<Page>({ name: 'play' });
  const engineRef = useRef<Engine | null>(null);
  // Created the first time a page needs it, then shared by every page.
  const getEngine = (): Engine => (engineRef.current ??= new StockfishEngine());

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">Chess Trainer</span>
        <nav aria-label="Main">
          {NAV.map(n => (
            <button key={n.page.name} type="button" className="navlink"
              aria-current={page.name === n.page.name ? 'page' : undefined}
              onClick={() => setPage(n.page)}>
              {n.label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {page.name === 'play' && <PlayPage engine={getEngine()} navigate={setPage} />}
        {page.name === 'library' && <ComingSoon title="Library" />}
        {page.name === 'review' && <ComingSoon title="Review" />}
        {page.name === 'settings' && <ComingSoon title="Settings" />}
      </main>
    </div>
  );
}
