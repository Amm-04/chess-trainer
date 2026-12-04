import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';

/**
 * Chart colours (validated with the dataviz palette script against the surface #151920):
 * two categorical slots for line series, a diverging win/draw/loss set (draw is the neutral
 * midpoint) and a one-hue ordinal ramp for error severity.
 */
export const SERIES = { primary: '#7d92f5', secondary: '#e76624' } as const;
export const OUTCOME = { win: '#7d92f5', draw: '#5d6574', loss: '#e5484d' } as const;
export const SEVERITY = { inaccuracy: '#f9b48a', mistake: '#f0743e', blunder: '#c53d1c' } as const;
/** Text set inside a coloured fill. */
export const INK_ON_FILL = '#0b1024';
const SURFACE = 'var(--color-surface)';
const GRID = 'var(--color-line)';
const AXIS_TEXT = 'var(--color-muted)';

/** Width of an element, followed with ResizeObserver; `fallback` until measured (and under jsdom). */
export function useWidth(ref: RefObject<HTMLElement | null>, fallback: number): number {
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { const w = el.getBoundingClientRect().width; if (w > 0) setWidth(Math.round(w)); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/** About `count` round tick values covering [min, max]. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

export interface LinePoint { x: number; y: number; id?: string }
export interface LineSeries {
  name: string; color: string; points: LinePoint[];
  /** 'dot': one dot per point and no line (e.g. one per game). Default 'line'. */
  mark?: 'line' | 'dot';
  /** A line breaks where consecutive points are further apart than this, instead of bridging the gap. */
  breakGapMs?: number;
}

/** One point per x (e.g. per day): the mean of the points sharing it. Expects points sorted by x. */
export function mergeSameX(points: LinePoint[]): LinePoint[] {
  const out: LinePoint[] = [];
  let sum = 0, count = 0;
  points.forEach((p, i) => {
    sum += p.y; count++;
    if (i === points.length - 1 || points[i + 1].x !== p.x) {
      out.push({ x: p.x, y: sum / count });
      sum = 0; count = 0;
    }
  });
  return out;
}

/** Mean of each point and the n − 1 before it, from the n-th point on (fewer than n points: none). */
export function rollingAverage(points: LinePoint[], n: number): LinePoint[] {
  const out: LinePoint[] = [];
  for (let i = n - 1; i < points.length; i++) {
    let sum = 0;
    for (let j = i - n + 1; j <= i; j++) sum += points[j].y;
    out.push({ x: points[i].x, y: sum / n });
  }
  return out;
}

/** Runs of points with no gap wider than `gap` between neighbours. */
function runs(points: LinePoint[], gap = Infinity): LinePoint[][] {
  const out: LinePoint[][] = [];
  points.forEach((p, i) => {
    if (i === 0 || p.x - points[i - 1].x > gap) out.push([p]);
    else out[out.length - 1].push(p);
  });
  return out;
}

const TIP_W = 176; // w-44

function Key({ s, size }: { s: LineSeries; size: number }) {
  return s.mark === 'dot'
    ? <svg width="8" height="8" aria-hidden="true"><circle cx="4" cy="4" r="4" fill={s.color} /></svg>
    : <svg width={size} height="4" aria-hidden="true"><line x1="0" y1="2" x2={size} y2="2" stroke={s.color} strokeWidth="2" strokeLinecap="round" /></svg>;
}

interface Props {
  series: LineSeries[];
  /** Accessible name of the chart (and the table view's caption). */
  label: string;
  formatX: (x: number) => string;
  formatY: (y: number) => string;
  /** Fixed y range (e.g. 0–100 for accuracy); otherwise rounded out from the data. */
  yDomain?: [number, number];
  height?: number;
  /** Clicking (or Enter on) a position selects the first point there that has an id. */
  onSelect?: (p: LinePoint) => void;
  selectHint?: string;
}

const M = { top: 12, right: 14, bottom: 26, left: 44 };
const MAX_DOTS = 60;

/** Hand-rolled SVG line chart: 2px lines, crosshair + tooltip on hover/focus, legend for 2+ series, table view. */
export function LineChart({ series, label, formatX, formatY, yDomain, height = 220, onSelect, selectHint }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const W = useWidth(box, 600);
  const H = height;
  const [active, setActive] = useState<number | null>(null); // index into xs
  const [showTable, setShowTable] = useState(false);
  /** The press landed on the point that was already showing: the click that follows selects it. */
  const armed = useRef(false);

  const all = series.flatMap(s => s.points);
  const xs = useMemo(() => [...new Set(series.flatMap(s => s.points.map(p => p.x)))].sort((a, b) => a - b), [series]);
  if (all.length === 0) return null;

  let [x0, x1] = [xs[0], xs[xs.length - 1]];
  if (x0 === x1) { x0 -= 86_400_000; x1 += 86_400_000; }
  let [y0, y1] = yDomain ?? [Math.min(...all.map(p => p.y)), Math.max(...all.map(p => p.y))];
  if (!yDomain) {
    const pad = Math.max(10, (y1 - y0) * 0.08);
    const t = niceTicks(y0 - pad, y1 + pad);
    [y0, y1] = [Math.min(t[0], y0 - pad), Math.max(t[t.length - 1], y1 + pad)];
  }
  const yTicks = niceTicks(y0, y1).filter(v => v >= y0 && v <= y1);
  const iw = Math.max(10, W - M.left - M.right), ih = H - M.top - M.bottom;
  const sx = (x: number) => M.left + ((x - x0) / (x1 - x0)) * iw;
  const sy = (y: number) => M.top + (1 - (y - y0) / (y1 - y0)) * ih;
  const xTickCount = Math.max(2, Math.min(5, Math.floor(iw / 110)));
  const xTicks = Array.from({ length: xTickCount }, (_, i) => x0 + ((x1 - x0) * i) / (xTickCount - 1));
  // Line series get dots only when sparse and when no dot series is already marking the points.
  const showDots = all.length <= MAX_DOTS && !series.some(s => s.mark === 'dot');

  const activeX = active !== null ? xs[active] : null;
  const atActive = activeX === null ? [] : series.map(s => ({ s, pts: s.points.filter(p => p.x === activeX) })).filter(r => r.pts.length);

  const nearest = (px: number) => {
    const target = x0 + ((px - M.left) / iw) * (x1 - x0);
    let best = 0;
    xs.forEach((x, i) => { if (Math.abs(x - target) < Math.abs(xs[best] - target)) best = i; });
    return best;
  };
  const indexAt = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return nearest(((e.clientX - r.left) / (r.width || W)) * W);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => setActive(indexAt(e));
  // A mouse has already hovered the point it clicks; a first tap only shows the tooltip, a second tap selects.
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    const i = indexAt(e);
    armed.current = i === active;
    setActive(i);
  };
  const select = (i: number | null) => {
    if (i === null || !onSelect) return;
    const p = series.flatMap(s => s.points).find(q => q.x === xs[i] && q.id);
    if (p) onSelect(p);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const d = e.key === 'ArrowRight' ? 1 : -1;
      setActive(a => Math.min(xs.length - 1, Math.max(0, (a ?? (d > 0 ? -1 : xs.length)) + d)));
    } else if (e.key === 'Enter') select(active);
  };

  const path = (s: LineSeries) => runs(s.points, s.breakGapMs)
    .map(run => run.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(''))
    .join('');
  const tipLeft = activeX === null ? 0 : Math.max(0, Math.min(sx(activeX) + 10, W - TIP_W));

  return (
    <div className="flex flex-col gap-2">
      {series.length > 1 && (
        <ul aria-label="Legend" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted">
          {series.map(s => (
            <li key={s.name} className="flex items-center gap-1.5">
              <Key s={s} size={14} />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div ref={box} className="relative w-full">
        <svg
          viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" tabIndex={0}
          aria-label={`${label}.${selectHint ? ` ${selectHint}` : ''}`}
          className="block cursor-crosshair touch-pan-y focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onPointerMove={onMove} onPointerDown={onDown} onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)}
          onKeyDown={onKey} onClick={() => { if (armed.current) select(active); armed.current = false; }}
        >
          {yTicks.map(v => (
            <g key={v}>
              <line x1={M.left} x2={W - M.right} y1={sy(v)} y2={sy(v)} stroke={GRID} strokeWidth="1" />
              <text x={M.left - 8} y={sy(v)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatY(v)}
              </text>
            </g>
          ))}
          {xTicks.map((v, i) => (
            <text key={i} x={sx(v)} y={H - 8} fontSize="11" fill={AXIS_TEXT}
              textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}>
              {formatX(v)}
            </text>
          ))}
          {activeX !== null && (
            <line x1={sx(activeX)} x2={sx(activeX)} y1={M.top} y2={M.top + ih} stroke="var(--color-line-strong)" strokeWidth="1" />
          )}
          {series.map(s => (
            <g key={s.name}>
              {s.mark !== 'dot' && s.points.length > 1 && (
                <path d={path(s)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              )}
              {s.points.map((p, i) => {
                const on = p.x === activeX;
                if (s.mark !== 'dot' && !showDots && !on && s.points.length > 1) return null;
                return <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={on ? 5 : 4} fill={s.color} stroke={SURFACE} strokeWidth="2" />;
              })}
            </g>
          ))}
        </svg>
        {activeX !== null && (
          <div role="status" className="pointer-events-none absolute top-1 z-10 w-44 rounded-md border border-line-strong bg-raised px-3 py-2 text-xs shadow-lg"
            style={{ left: tipLeft }}>
            <div className="mb-1 text-muted">{formatX(activeX)}</div>
            {atActive.map(({ s, pts }) => (
              <div key={s.name} className="flex items-center gap-2">
                <Key s={s} size={10} />
                <span className="font-semibold text-fg tabular-nums">{pts.map(p => formatY(p.y)).join(', ')}</span>
                {series.length > 1 && <span className="truncate text-muted">{s.name}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
      <div>
        <button type="button" data-slot="table-toggle" onClick={() => setShowTable(v => !v)} aria-expanded={showTable}
          className="cursor-pointer border-0 bg-transparent p-0 text-xs text-muted underline-offset-2 hover:text-fg hover:underline">
          {showTable ? 'Hide table' : 'Show as table'}
        </button>
        {showTable && (
          <div className="mt-2 max-h-64 overflow-auto rounded-md border border-line">
            <table className="w-full border-collapse text-xs tabular-nums">
              <caption className="sr-only">{label}</caption>
              <thead className="sticky top-0 bg-raised text-muted">
                <tr><th className="px-3 py-1.5 text-left font-medium">Date</th>
                  {series.length > 1 && <th className="px-3 py-1.5 text-left font-medium">Series</th>}
                  <th className="px-3 py-1.5 text-right font-medium">Value</th></tr>
              </thead>
              <tbody>
                {series.flatMap(s => s.points.map((p, i) => (
                  <tr key={`${s.name}-${i}`} className="border-t border-line">
                    <td className="px-3 py-1">{formatX(p.x)}</td>
                    {series.length > 1 && <td className="px-3 py-1 text-muted">{s.name}</td>}
                    <td className="px-3 py-1 text-right">{formatY(p.y)}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
