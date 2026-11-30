import { StockfishEngine, type Engine } from './engine';

let shared: Engine | null = null;

/** Module-level lazy singleton: the worker starts on first call. Call from effects or handlers, never during render. */
export function getSharedEngine(): Engine {
  return (shared ??= new StockfishEngine());
}
