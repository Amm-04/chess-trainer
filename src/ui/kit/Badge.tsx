import type { ComponentProps } from 'react';
import { cn } from './cn';

export type BadgeVariant =
  | 'neutral' | 'accent' | 'danger'
  | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'missed-win';

const VARIANTS: Record<BadgeVariant, string> = {
  neutral: 'text-muted border-line-strong bg-raised',
  accent: 'text-accent border-accent/40 bg-accent/12',
  danger: 'text-danger-fg border-danger/45 bg-danger/12',
  best: 'text-best border-best/45 bg-best/12',
  good: 'text-good border-good/40 bg-good/10',
  inaccuracy: 'text-inaccuracy border-inaccuracy/45 bg-inaccuracy/12',
  mistake: 'text-mistake border-mistake/45 bg-mistake/12',
  blunder: 'text-blunder border-blunder/45 bg-blunder/12',
  'missed-win': 'text-missed-win border-missed-win/45 bg-missed-win/12',
};

export function Badge({ variant = 'neutral', className, ...props }: ComponentProps<'span'> & { variant?: BadgeVariant }) {
  return (
    <span
      data-slot="badge"
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-sm border px-2 text-xs font-semibold whitespace-nowrap tabular-nums',
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
