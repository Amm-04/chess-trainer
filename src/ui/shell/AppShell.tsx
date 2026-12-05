import { useEffect, type ReactNode } from 'react';
import type { Page } from '../../App';
import NavBar from './NavBar';

interface Props {
  page: Page;
  navigate: (page: Page) => void;
  /** Shown in the sidebar footer (top bar on small screens), e.g. background-analysis progress. */
  status?: ReactNode;
  /** Opens the keyboard shortcuts list (a sidebar button, from 768 px up). */
  onShortcuts?: () => void;
  children: ReactNode;
}

const TITLES: Record<Page['name'], string> = {
  play: 'Play', library: 'Library', review: 'Review', account: 'Account', settings: 'Settings',
};

/** The browser tab title for a page, e.g. "Play · Chess Trainer". */
export function documentTitle(page: Page): string {
  return `${TITLES[page.name]} · Chess Trainer`;
}

function Wordmark() {
  return (
    <span className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-fg">
      <span aria-hidden="true" className="grid size-6 grid-cols-2 overflow-hidden rounded-[5px]">
        <span className="bg-accent" />
        <span className="bg-overlay" />
        <span className="bg-overlay" />
        <span className="bg-accent" />
      </span>
      Chess Trainer
    </span>
  );
}

function pageKey(page: Page): string {
  return page.name === 'review' ? `review:${page.gameId}` : page.name;
}

export default function AppShell({ page, navigate, status, onShortcuts, children }: Props) {
  useEffect(() => { document.title = documentTitle(page); }, [page]);
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside
        className={
          'flex h-14 items-center justify-between gap-4 border-b border-line bg-surface px-4 ' +
          'md:sticky md:top-0 md:h-dvh md:flex-col md:items-stretch md:justify-start md:gap-6 md:border-r md:border-b-0 md:px-0 md:py-5'
        }
      >
        <div className="md:px-6">
          <Wordmark />
        </div>
        <NavBar page={page} navigate={navigate} />
        <div className="min-w-0 md:mt-auto md:flex md:flex-col md:gap-3">
          {onShortcuts && (
            <button type="button" data-slot="shortcuts" onClick={onShortcuts}
              className={
                'mx-3 hidden h-9 cursor-pointer items-center justify-between rounded-md border-0 bg-transparent px-3 text-xs text-muted ' +
                'transition-colors hover:bg-raised hover:text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent md:flex'
              }>
              Keyboard shortcuts
              <kbd className="rounded-sm border border-line-strong px-1.5 font-mono text-[11px]">?</kbd>
            </button>
          )}
          {status != null && (
            <div className="min-w-0 truncate text-xs text-muted md:border-t md:border-line md:px-6 md:pt-4 md:whitespace-normal">
              {status}
            </div>
          )}
        </div>
      </aside>
      {/* below 768 px the fixed bottom nav (about 4rem plus the safe-area inset) must not cover the page's last controls */}
      <main className="min-w-0 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
        <div key={pageKey(page)} className="animate-page-in motion-reduce:animate-none">
          {children}
        </div>
      </main>
    </div>
  );
}
