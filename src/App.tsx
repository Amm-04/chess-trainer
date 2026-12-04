import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { useBackgroundAnalyzer } from './analysis/backgroundAnalyzer';
import type { Engine } from './engine/engine';
import { getSharedEngine } from './engine/sharedEngine';
import { useSoundSettings } from './sound/sounds';
import { useSettings } from './storage/SettingsContext';
import AccountPage from './ui/pages/AccountPage';
import LibraryPage from './ui/pages/LibraryPage';
import PlayPage from './ui/pages/PlayPage';
import ReviewPage from './ui/pages/ReviewPage';
import SettingsPage from './ui/pages/SettingsPage';
import AnalysisStatus, { hasAnalysisStatus } from './ui/shell/AnalysisStatus';
import AppShell from './ui/shell/AppShell';

export type Page =
  | { name: 'play' }
  | { name: 'library' }
  | { name: 'review'; gameId: string }
  | { name: 'account' }
  | { name: 'settings' };

export default function App() {
  useSoundSettings();
  const [settings] = useSettings();
  const analysis = useBackgroundAnalyzer();
  const [page, setPage] = useState<Page>({ name: 'play' });
  const [engine, setEngine] = useState<Engine | null>(null);
  const needsEngine = (p: Page) => p.name === 'play' || p.name === 'review';
  // The shared engine is created in an effect or handler (never during render) when a page needs it.
  // Re-read on every navigation, so a page opened after the worker failed gets a fresh engine.
  useEffect(() => {
    if (needsEngine(page)) setEngine(getSharedEngine());
  }, []); // first page only; navigate() handles the rest
  const navigate = (p: Page) => {
    if (needsEngine(p)) setEngine(getSharedEngine());
    setPage(p);
  };

  return (
    <>
      <AppShell
        page={page}
        navigate={navigate}
        status={hasAnalysisStatus(analysis, settings.backgroundAnalysis)
          ? <AnalysisStatus status={analysis} pause={analysis.pause} resume={analysis.resume} />
          : undefined}
      >
        {page.name === 'play' && engine && <PlayPage engine={engine} navigate={navigate} />}
        {page.name === 'library' && <LibraryPage navigate={navigate} />}
        {page.name === 'review' && engine && (
          <ReviewPage key={page.gameId} gameId={page.gameId} engine={engine} navigate={navigate} />
        )}
        {page.name === 'account' && <AccountPage />}
        {page.name === 'settings' && <SettingsPage />}
      </AppShell>
      <Toaster
        theme="dark"
        position="bottom-right"
        mobileOffset={{ bottom: 88 }}
        toastOptions={{
          style: {
            background: 'var(--color-raised)',
            border: '1px solid var(--color-line-strong)',
            color: 'var(--color-fg)',
            borderRadius: 'var(--radius-md)',
            fontFamily: 'var(--font-sans)',
          },
        }}
      />
    </>
  );
}
