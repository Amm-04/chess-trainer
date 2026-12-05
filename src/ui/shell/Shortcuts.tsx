import { useEffect } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../kit/Dialog';

const GROUPS: { title: string; keys: [string[], string][] }[] = [
  { title: 'Anywhere', keys: [[['?'], 'Show this list'], [['Esc'], 'Close a dialog']] },
  { title: 'Play and Review', keys: [[['F'], 'Flip the board']] },
  {
    title: 'Review',
    keys: [[['←', '→'], 'Previous / next move'], [['Home', 'End'], 'First / last move']],
  },
  {
    title: 'Account charts (once a chart has focus)',
    keys: [[['←', '→'], 'Previous / next game'], [['Enter'], 'Open the game in Review']],
  },
];

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement
  && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/** "?" opens the shortcuts list, except while typing. */
export function useShortcutsKey(open: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      e.preventDefault();
      open();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-sm border border-line-strong bg-raised px-1.5 font-mono text-xs text-fg">
      {children}
    </kbd>
  );
}

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Shortcuts are ignored while you type in a field.</DialogDescription>
        </DialogHeader>
        {GROUPS.map(g => (
          <section key={g.title} aria-label={g.title} className="flex flex-col gap-2">
            <h3 className="m-0 text-xs font-semibold tracking-wide text-muted uppercase">{g.title}</h3>
            <dl className="m-0 flex flex-col gap-1.5">
              {g.keys.map(([keys, what]) => (
                <div key={what} className="flex items-center justify-between gap-4 text-sm">
                  <dt className="text-fg">{what}</dt>
                  <dd className="m-0 flex gap-1">{keys.map(k => <Kbd key={k}>{k}</Kbd>)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
