import type { ComponentProps, ReactNode } from 'react';
import type { Page } from '../../App';
import { cn } from '../kit/cn';

type Section = 'play' | 'library' | 'account' | 'settings';

function NavIcon({ children }: { children: ComponentProps<'svg'>['children'] }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {children}
    </svg>
  );
}

const ITEMS: { section: Section; label: string; icon: ReactNode }[] = [
  {
    section: 'play', label: 'Play',
    icon: <NavIcon><circle cx="12" cy="6.5" r="2.75" /><path d="M9.75 10.5h4.5l1.75 7.5H8z" /><path d="M6 20.5h12" /></NavIcon>,
  },
  {
    section: 'library', label: 'Library',
    icon: <NavIcon><rect x="4" y="4" width="4.5" height="16" rx="1" /><rect x="10.5" y="4" width="4.5" height="16" rx="1" /><path d="M17 5.2l3-.7 2 15.3-3 .7z" /></NavIcon>,
  },
  {
    section: 'account', label: 'Account',
    icon: <NavIcon><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1.2-3.6 3.9-5.5 7-5.5s5.8 1.9 7 5.5" /></NavIcon>,
  },
  {
    section: 'settings', label: 'Settings',
    icon: <NavIcon><path d="M4 7h9M19 7h1M4 17h3M13 17h7" /><circle cx="16" cy="7" r="2.25" /><circle cx="10" cy="17" r="2.25" /></NavIcon>,
  },
];

/** Which nav entry a page belongs to: a game review lives under Library. */
function sectionOf(page: Page): Section {
  return page.name === 'review' ? 'library' : page.name;
}

interface Props {
  page: Page;
  navigate: (page: Page) => void;
  className?: string;
}

/**
 * One nav element for every viewport: a fixed bottom tab bar below 768 px,
 * a vertical list inside the sidebar from 768 px up.
 */
export default function NavBar({ page, navigate, className }: Props) {
  const current = sectionOf(page);
  return (
    <nav
      aria-label="Main"
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-surface/95 backdrop-blur',
        'pb-[env(safe-area-inset-bottom)] md:static md:flex md:flex-col md:gap-0.5 md:border-0 md:bg-transparent md:px-3 md:pb-0 md:backdrop-blur-none',
        className,
      )}
    >
      {ITEMS.map(item => {
        const active = item.section === current;
        return (
          <button
            key={item.section}
            type="button"
            data-slot="nav-item"
            aria-current={active ? 'page' : undefined}
            onClick={() => navigate({ name: item.section })}
            className={cn(
              'group relative flex cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent py-2',
              'text-[11px] font-medium text-muted transition-colors duration-100 hover:text-fg',
              'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
              'md:h-10 md:flex-row md:justify-start md:gap-3 md:rounded-md md:px-3 md:py-0 md:text-sm',
              'md:hover:bg-raised',
              active && 'text-fg md:bg-raised',
            )}
          >
            {/* active marker: a small accent square, a nod to a highlighted board square */}
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded-full bg-accent opacity-0',
                'md:top-1/2 md:left-0 md:h-4 md:w-0.75 md:-translate-x-0 md:-translate-y-1/2',
                active && 'opacity-100',
              )}
            />
            <span className={cn('transition-colors', active ? 'text-accent' : 'text-subtle group-hover:text-muted')}>
              {item.icon}
            </span>
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}
