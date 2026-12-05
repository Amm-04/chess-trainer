import { describe, expect, test, vi } from 'vitest';
import { EngineError } from '../../src/engine/engine';

vi.mock('../../src/engine/engine', async orig => {
  const actual = await orig<typeof import('../../src/engine/engine')>();
  class FakeStockfish {
    error: InstanceType<typeof actual.EngineError> | null = null;
    dispose = vi.fn();
  }
  return { ...actual, StockfishEngine: FakeStockfish };
});

const { getSharedEngine } = await import('../../src/engine/sharedEngine');

describe('getSharedEngine', () => {
  test('returns the same engine until it fails, then a fresh one (disposing the dead one)', () => {
    const first = getSharedEngine() as unknown as { error: EngineError | null; dispose: () => void };
    expect(getSharedEngine()).toBe(first);
    first.error = new EngineError('The chess engine stopped unexpectedly.');
    const second = getSharedEngine();
    expect(second).not.toBe(first);
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(getSharedEngine()).toBe(second);
  });
});
