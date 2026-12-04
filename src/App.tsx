import { lazy, Suspense, useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { useBackgroundAnalyzer } from './analysis/backgroundAnalyzer';
import type { Engine } from './engine/engine';
import { getSharedEngine } from './engine/sharedEngine';
import { useSoundSettings } from './sound/sounds';
import { useSettings } from './storage/SettingsContext';
import LibraryPage from './ui/pages/LibraryPage';
import PlayPage from './ui/pages/PlayPage';
import ReviewPage from './ui/pages/ReviewPage';
import SettingsPage from './ui/pages/SettingsPage';
import AnalysisStatus, { hasAnalysisStatus } from './ui/shell/AnalysisStatus';
import AppShell from './ui/shell/AppShell';
import { Skeleton } from './ui/kit/Skeleton';

// Account (charts, analytics) loads on first visit, in its own chunk.
const AccountPage = lazy(() => import('./ui/pages/AccountPage'));

function AccountFallback() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 md:px-8 md:py-10" aria-label="Loading account">
      <Skeleton className="h-8 w-40" />
      <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
      <Skeleton className="h-64" />
    </div>
  );
}

export type Page =
  | { name: 'play' }
  /**
   * `opening`: show only games of this opening family (as Account's openings report groups them);
   * `openingSide`: and only those where the user played this colour.
   */
  | { name: 'library'; opening?: string; openingSide?: 'w' | 'b' }
  /** `ply`: open at this position instead of the start. */
  | { name: 'review'; gameId: string; ply?: number }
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
        {page.name === 'library' && (
          <LibraryPage key={`${page.opening ?? ''}:${page.openingSide ?? ''}`} navigate={navigate}
            opening={page.opening} openingSide={page.openingSide} />
        )}
        {page.name === 'review' && engine && (
          <ReviewPage key={`${page.gameId}:${page.ply ?? 0}`} gameId={page.gameId} ply={page.ply} engine={engine} navigate={navigate} />
        )}
        {page.name === 'account' && (
          <Suspense fallback={<AccountFallback />}>
            <AccountPage navigate={navigate} analysis={analysis} />
          </Suspense>
        )}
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
