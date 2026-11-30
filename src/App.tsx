import { useEffect, useState } from 'react';
import type { Engine } from './engine/engine';
import { getSharedEngine } from './engine/sharedEngine';
import LibraryPage from './ui/pages/LibraryPage';
import PlayPage from './ui/pages/PlayPage';
import ReviewPage from './ui/pages/ReviewPage';
import SettingsPage from './ui/pages/SettingsPage';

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
  const [engine, setEngine] = useState<Engine | null>(null);
  // The shared engine is created in an effect (never during render) the first time a page needs it.
  useEffect(() => {
    if (page.name === 'play' || page.name === 'review') setEngine(getSharedEngine());
  }, [page.name]);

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
        {page.name === 'play' && engine && <PlayPage engine={engine} navigate={setPage} />}
        {page.name === 'library' && <LibraryPage navigate={setPage} />}
        {page.name === 'review' && engine && (
          <ReviewPage key={page.gameId} gameId={page.gameId} engine={engine} navigate={setPage} />
        )}
        {page.name === 'settings' && <SettingsPage />}
      </main>
    </div>
  );
}
