import { useEffect } from 'react';

/**
 * Foreground claim on the shared engine. Play, Review and the analysis board hold it while open;
 * background work watches it and yields the engine while anything holds it.
 */
let holds = 0;
const listeners = new Set<(held: boolean) => void>();

const notify = () => { for (const cb of [...listeners]) cb(holds > 0); };

/** Claim the engine. Ref-counted: the returned function releases this claim (once; extra calls are no-ops). */
export function holdEngine(): () => void {
  holds++;
  if (holds === 1) notify();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds--;
    if (holds === 0) notify();
  };
}

export function engineHeld(): boolean {
  return holds > 0;
}

/** Called with the new state each time the engine goes from free to held or back. */
export function onEngineHeldChange(cb: (held: boolean) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** Holds the engine while the calling component is mounted and `active` is true. */
export function useHoldEngine(active = true): void {
  useEffect(() => (active ? holdEngine() : undefined), [active]);
}
