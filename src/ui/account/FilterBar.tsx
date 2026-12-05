import { useId } from 'react';
import type { Filter } from '../../analytics/summaries';
import type { TimeClass } from '../../chess/timeControl';
import { cn } from '../kit/cn';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../kit/Select';
import { Switch } from '../kit/Switch';

export type Range = '30d' | '90d' | '1y' | 'all';
export interface FilterState {
  site: 'all' | 'lichess' | 'chess.com';
  timeClass: 'all' | TimeClass;
  range: Range;
  includeComputer: boolean;
}
export const DEFAULT_FILTER: FilterState = { site: 'all', timeClass: 'all', range: 'all', includeComputer: false };

const RANGE_DAYS: Record<Exclude<Range, 'all'>, number> = { '30d': 30, '90d': 90, '1y': 365 };
const RANGES: [Range, string][] = [['30d', '30 days'], ['90d', '90 days'], ['1y', '1 year'], ['all', 'All time']];
const SITES: [FilterState['site'], string][] = [['all', 'All sites'], ['lichess', 'Lichess'], ['chess.com', 'Chess.com']];
const CLASSES: [FilterState['timeClass'], string][] = [
  ['all', 'All time classes'], ['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Rapid'],
  ['classical', 'Classical'], ['unlimited', 'Unlimited'], ['unknown', 'Unknown'],
];

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The analytics filter for this state; a range runs from that many days before `today` (local) onwards. */
export function toFilter(s: FilterState, today = new Date()): Filter {
  const f: Filter = { includeComputer: s.includeComputer };
  if (s.site !== 'all') f.site = s.site;
  if (s.timeClass !== 'all') f.timeClass = s.timeClass;
  if (s.range !== 'all') {
    const from = new Date(today);
    from.setDate(from.getDate() - RANGE_DAYS[s.range]);
    f.from = isoDay(from);
  }
  return f;
}

function Pick<T extends string>({ label, value, onChange, options, className }: {
  label: string; value: T; onChange: (v: T) => void; options: [T, string][]; className?: string;
}) {
  return (
    <Select value={value} onValueChange={v => onChange(v as T)}>
      <SelectTrigger aria-label={label} className={className}><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([v, t]) => <SelectItem key={v} value={v}>{t}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/** One row of filters scoping every section below it. */
export function FilterBar({ value, onChange }: { value: FilterState; onChange: (v: FilterState) => void }) {
  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });
  const switchId = useId();
  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Date range" className="inline-flex items-center gap-1 rounded-md border border-line bg-surface p-1">
        {RANGES.map(([r, text]) => (
          <button key={r} type="button" aria-pressed={value.range === r} data-slot="range"
            onClick={() => set({ range: r })}
            className={cn(
              'h-8 cursor-pointer rounded-sm border border-transparent bg-transparent px-2.5 text-sm whitespace-nowrap text-muted hover:text-fg',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              value.range === r && 'border-line-strong bg-raised text-fg',
            )}>
            {text}
          </button>
        ))}
      </div>
      <Pick label="Site" value={value.site} onChange={site => set({ site })} options={SITES} className="w-36" />
      <Pick label="Time class" value={value.timeClass} onChange={timeClass => set({ timeClass })} options={CLASSES} className="w-44" />
      <label htmlFor={switchId} className="flex h-10 cursor-pointer items-center gap-2 px-1 text-sm text-muted">
        <Switch id={switchId} checked={value.includeComputer} onCheckedChange={includeComputer => set({ includeComputer })} />
        Include games vs computer
      </label>
    </div>
  );
}
