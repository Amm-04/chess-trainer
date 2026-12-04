import type { ReactNode } from 'react';
import type { Page } from '../../App';
import NavBar from './NavBar';

interface Props {
  page: Page;
  navigate: (page: Page) => void;
  /** Shown in the sidebar footer (top bar on small screens), e.g. background-analysis progress. */
  status?: ReactNode;
  children: ReactNode;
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

export default function AppShell({ page, navigate, status, children }: Props) {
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
        {status != null && (
          <div className="min-w-0 truncate text-xs text-muted md:mt-auto md:border-t md:border-line md:px-6 md:pt-4 md:whitespace-normal">
            {status}
          </div>
        )}
      </aside>
      <main className="min-w-0 pb-20 md:pb-0">
        <div key={pageKey(page)} className="animate-page-in motion-reduce:animate-none">
          {children}
        </div>
      </main>
    </div>
  );
}
