import { StockfishEngine } from './engine';

let shared: StockfishEngine | null = null;

/**
 * Module-level lazy singleton: the worker starts on first call. Once the worker has failed it is
 * disposed and the next call starts a fresh one. Call from effects or handlers, never during render.
 */
export function getSharedEngine(): StockfishEngine {
  if (shared?.error) {
    shared.dispose();
    shared = null;
  }
  return (shared ??= new StockfishEngine());
}
