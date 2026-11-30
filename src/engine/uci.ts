import type { Color, EngineLine, Eval } from '../analysis/types';

/** Parse a UCI `info ... pv ...` line into an EngineLine (eval from White's POV). */
export function parseInfo(line: string, sideToMove: Color): EngineLine | null {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'info') return null;
  const pvIdx = t.indexOf('pv');
  if (pvIdx < 0) return null;
  if (t.includes('lowerbound') || t.includes('upperbound')) return null;

  let depth: number | undefined;
  let multipv = 1;
  let score: { kind: 'cp' | 'mate'; value: number } | undefined;
  for (let i = 1; i < pvIdx; i++) {
    const k = t[i];
    if (k === 'depth') depth = Number(t[++i]);
    else if (k === 'multipv') multipv = Number(t[++i]);
    else if (k === 'score') {
      const kind = t[++i];
      const value = Number(t[++i]);
      if ((kind === 'cp' || kind === 'mate') && Number.isFinite(value)) score = { kind, value };
    }
  }
  const pv = t.slice(pvIdx + 1);
  if (depth === undefined || !Number.isFinite(depth) || !Number.isFinite(multipv) || !score || pv.length === 0) return null;

  const v = sideToMove === 'w' ? score.value : 0 - score.value;
  const evalW: Eval = score.kind === 'cp' ? { cp: v } : { mate: v };
  return { depth, multipv, eval: evalW, pv };
}

/** UCI move, null for `bestmove (none)`, undefined if not a bestmove line. */
export function parseBestMove(line: string): string | null | undefined {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'bestmove') return undefined;
  const m = t[1];
  if (!m || m === '(none)' || m === '0000') return null;
  return m;
}
