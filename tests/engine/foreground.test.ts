import { renderHook } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { engineHeld, holdEngine, onEngineHeldChange, useHoldEngine } from '../../src/engine/foreground';

describe('engine foreground hold', () => {
  test('holds are ref-counted and listeners hear each transition', () => {
    const seen: boolean[] = [];
    const off = onEngineHeldChange(h => seen.push(h));
    expect(engineHeld()).toBe(false);
    const a = holdEngine();
    const b = holdEngine();
    expect(engineHeld()).toBe(true);
    a();
    expect(engineHeld()).toBe(true);
    a(); // releasing twice is a no-op
    expect(engineHeld()).toBe(true);
    b();
    expect(engineHeld()).toBe(false);
    expect(seen).toEqual([true, false]);
    off();
    holdEngine()();
    expect(seen).toEqual([true, false]);
  });

  test('useHoldEngine holds while mounted and active', () => {
    const cb = vi.fn();
    const off = onEngineHeldChange(cb);
    const { rerender, unmount } = renderHook(({ active }) => useHoldEngine(active), { initialProps: { active: true } });
    expect(engineHeld()).toBe(true);
    rerender({ active: false });
    expect(engineHeld()).toBe(false);
    rerender({ active: true });
    expect(engineHeld()).toBe(true);
    unmount();
    expect(engineHeld()).toBe(false);
    expect(cb.mock.calls.map(c => c[0])).toEqual([true, false, true, false]);
    off();
  });
});
