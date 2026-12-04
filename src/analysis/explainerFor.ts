import { explain } from '../explain/ruleExplainer';
import type { AnalyzeOptions } from './analyzeGame';
import type { Color } from './types';

/** The rule explainer, voiced for `userColor` ("you") against the other side ("your opponent"). */
export function explainerFor(userColor: Color | null): NonNullable<AnalyzeOptions['explainer']> {
  return (m, all) => explain(m, {
    perspective: m.color === userColor ? 'you' : 'opponent',
    previous: all.find(x => x.ply === m.ply - 1),
  });
}
