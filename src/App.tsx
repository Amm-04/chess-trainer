import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { useBackgroundAnalyzer } from './analysis/backgroundAnalyzer';
import type { Engine } from './engine/engine';
import { getSharedEngine } from './engine/sharedEngine';
import { useSoundSettings } from './sound/sounds';
import { useSettings } from './storage/SettingsContext';
import PlayPage from './ui/pages/PlayPage';
import AnalysisStatus, { hasAnalysisStatus } from './ui/shell/AnalysisStatus';
import AppShell from './ui/shell/AppShell';
import { AccountSkeleton, LibrarySkeleton, ReviewSkeleton, SettingsSkeleton } from './ui/shell/PageSkeletons';
import { ShortcutsDialog, useShortcutsKey } from './ui/shell/Shortcuts';
import Welcome from './ui/shell/Welcome';

// Play is the landing page and loads with the app; every other page loads on first visit, in its own chunk.
const LibraryPage = lazy(() => import('./ui/pages/LibraryPage'));
const ReviewPage = lazy(() => import('./ui/pages/ReviewPage'));
const AccountPage = lazy(() => import('./ui/pages/AccountPage'));
const SettingsPage = lazy(() => import('./ui/pages/SettingsPage'));

export type Page =
  | { name: 'play' }
  /**
   * `opening`: show only games of this opening family (as Account's openings report groups them);
   * `openingSide`: and only those where the user played this colour;
   * `includeComputer`: false leaves out games vs the computer (as Account's filter does).
   */
  | { name: 'library'; opening?: string; openingSide?: 'w' | 'b'; includeComputer?: boolean }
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
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
  useShortcutsKey(openShortcuts);

  return (
    <>
      <AppShell
        page={page}
        navigate={navigate}
        status={hasAnalysisStatus(analysis, settings.backgroundAnalysis)
          ? <AnalysisStatus status={analysis} pause={analysis.pause} resume={analysis.resume} />
          : undefined}
        onShortcuts={openShortcuts}
      >
        {page.name === 'play' && engine && <PlayPage engine={engine} navigate={navigate} />}
        {page.name === 'library' && (
          <Suspense fallback={<LibrarySkeleton />}>
            <LibraryPage key={`${page.opening ?? ''}:${page.openingSide ?? ''}:${page.includeComputer ?? ''}`} navigate={navigate}
              opening={page.opening} openingSide={page.openingSide} includeComputer={page.includeComputer}
              analysisDone={analysis.done} />
          </Suspense>
        )}
        {page.name === 'review' && engine && (
          <Suspense fallback={<ReviewSkeleton />}>
            <ReviewPage key={`${page.gameId}:${page.ply ?? 0}`} gameId={page.gameId} ply={page.ply} engine={engine} navigate={navigate} />
          </Suspense>
        )}
        {page.name === 'account' && (
          <Suspense fallback={<AccountSkeleton />}>
            <AccountPage navigate={navigate} analysis={analysis} />
          </Suspense>
        )}
        {page.name === 'settings' && (
          <Suspense fallback={<SettingsSkeleton />}>
            <SettingsPage />
          </Suspense>
        )}
      </AppShell>
      <Welcome refresh={analysis.refresh} navigate={navigate} />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <Toaster
        theme="dark"
        position="bottom-right"
        mobileOffset={{ bottom: 'calc(88px + env(safe-area-inset-bottom))' }}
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
