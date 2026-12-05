import { useRef, useState } from 'react';
import { INK_ON_FILL, useWidth } from './LineChart';

export interface Part { key: string; name: string; value: number; color: string }

const GAP = 2;
const CHAR_W = 7; // rough width of a 12px digit, for "does the label fit" checks

/** Each part's [x, width] across `width`, with a 2px gap between drawn parts; zero parts draw nothing. */
function layout(parts: Part[], width: number, total: number): { p: Part; x: number; w: number }[] {
  const shown = parts.filter(p => p.value > 0);
  const usable = width - GAP * Math.max(0, shown.length - 1);
  let x = 0;
  return shown.map(p => {
    const w = total > 0 ? (p.value / total) * usable : 0;
    const out = { p, x, w };
    x += w + GAP;
    return out;
  });
}

const describe = (parts: Part[]) => parts.map(p => `${p.name} ${p.value}`).join(', ');

/**
 * One whole split into parts. Tall (28px): each block prints its value when it fits, with a legend
 * naming the parts. Thin (8px): no text; the caller labels the row.
 */
export function SegmentedBar({ parts, label, tall = false, legend = tall }: { parts: Part[]; label: string; tall?: boolean; legend?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const W = useWidth(box, 400);
  const H = tall ? 28 : 8;
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div ref={box} className="w-full">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`${label}: ${describe(parts)}`} className="block">
          {total === 0 && <rect x="0" y="0" width={W} height={H} rx={H / 2 > 4 ? 4 : H / 2} fill="var(--color-overlay)" />}
          {layout(parts, W, total).map(({ p, x, w }) => {
            const text = String(p.value);
            const fits = tall && w >= text.length * CHAR_W + 12;
            return (
              <g key={p.key}>
                <rect x={x} y="0" width={Math.max(w, 1)} height={H} rx={tall ? 4 : H / 2} fill={p.color}>
                  <title>{`${p.name}: ${p.value} (${Math.round((p.value / total) * 100)}%)`}</title>
                </rect>
                {fits && (
                  <text x={x + 6} y={H / 2} dy="0.35em" fontSize="12" fontWeight="600" fill={INK_ON_FILL}
                    style={{ fontVariantNumeric: 'tabular-nums' }} aria-hidden="true">{text}</text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      {legend && <Legend items={parts} />}
    </div>
  );
}

export function Legend({ items }: { items: { key: string; name: string; color: string }[] }) {
  return (
    <ul aria-label="Legend" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted">
      {items.map(i => (
        <li key={i.key} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.name}
        </li>
      ))}
    </ul>
  );
}

export interface BarRow { key: string; label: string; parts: Part[]; /** Printed at the row's end, e.g. "12 games · 58% won". */ note: string }

/**
 * Horizontal rows of stacked bars. `normalize`: every row spans the full width (shares);
 * otherwise rows share one zero-based scale up to the largest row total.
 */
export function BarChart({ rows, label, keys, normalize = false, formatValue = String }: {
  rows: BarRow[]; label: string; keys: { key: string; name: string; color: string }[]; normalize?: boolean;
  formatValue?: (v: number) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const W = useWidth(box, 300);
  const [showTable, setShowTable] = useState(false);
  const max = Math.max(0, ...rows.map(r => r.parts.reduce((s, p) => s + p.value, 0)));
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={label}>
      <Legend items={keys} />
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {rows.map((r, i) => {
          const total = r.parts.reduce((s, p) => s + p.value, 0);
          const width = normalize ? W : max > 0 ? (total / max) * W : 0;
          return (
            <li key={r.key} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="truncate text-fg">{r.label}</span>
                <span className="shrink-0 text-muted tabular-nums">{r.note}</span>
              </div>
              <div ref={i === 0 ? box : undefined} className="w-full">
                <svg viewBox={`0 0 ${W} 8`} width="100%" height="8" role="img" className="block"
                  aria-label={`${r.label}: ${r.parts.map(p => `${p.name} ${formatValue(p.value)}`).join(', ')}`}>
                  <rect x="0" y="0" width={W} height="8" rx="4" fill="var(--color-raised)" />
                  {layout(r.parts, width, total).map(({ p, x, w }) => (
                    <rect key={p.key} x={x} y="0" width={Math.max(w, 1)} height="8" rx="4" fill={p.color}>
                      <title>{`${r.label} · ${p.name}: ${formatValue(p.value)}`}</title>
                    </rect>
                  ))}
                </svg>
              </div>
            </li>
          );
        })}
      </ul>
      <div>
        <button type="button" data-slot="table-toggle" onClick={() => setShowTable(v => !v)} aria-expanded={showTable}
          className="cursor-pointer border-0 bg-transparent p-0 text-xs text-muted underline-offset-2 hover:text-fg hover:underline">
          {showTable ? 'Hide table' : 'Show as table'}
        </button>
        {showTable && (
          <div className="mt-2 overflow-x-auto rounded-md border border-line">
            <table className="w-full border-collapse text-xs tabular-nums">
              <caption className="sr-only">{label}</caption>
              <thead className="bg-raised text-muted">
                <tr>
                  <th className="px-3 py-1.5 text-left font-medium" />
                  {keys.map(k => <th key={k.key} className="px-3 py-1.5 text-right font-medium">{k.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.key} className="border-t border-line">
                    <th scope="row" className="px-3 py-1 text-left font-normal">{r.label}</th>
                    {keys.map(k => (
                      <td key={k.key} className="px-3 py-1 text-right">{formatValue(r.parts.find(p => p.key === k.key)?.value ?? 0)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
