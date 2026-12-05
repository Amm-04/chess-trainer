import type { ReactNode } from 'react';
import { Button } from './Button';
import { cn } from './cn';

export interface EmptyStateProps {
  title: string;
  body: ReactNode;
  action?: { label: string; onClick: () => void };
  className?: string;
}

/** A quiet 2x2 board corner: the app's mark, used wherever there is nothing to show yet. */
function BoardCorner() {
  return (
    <div aria-hidden="true" className="grid size-10 grid-cols-2 overflow-hidden rounded-sm border border-line-strong">
      <span className="bg-overlay" />
      <span className="bg-raised" />
      <span className="bg-raised" />
      <span className="bg-overlay" />
    </div>
  );
}

export function EmptyState({ title, body, action, className }: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        'flex flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong px-6 py-12 text-center',
        className,
      )}
    >
      <BoardCorner />
      <h2 className="m-0 text-base font-semibold text-fg">{title}</h2>
      <div className="max-w-sm text-sm text-muted [&_p]:m-0">{body}</div>
      {action && (
        <Button variant="primary" className="mt-2" onClick={action.onClick}>{action.label}</Button>
      )}
    </div>
  );
}
