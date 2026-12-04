import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SettingsProvider, useSettings } from '../../src/storage/SettingsContext';
import { loadSettings } from '../../src/storage/settings';

afterEach(cleanup);
beforeEach(() => localStorage.clear());

describe('useSettings', () => {
  it('works without a provider and persists updates', () => {
    const { result } = renderHook(() => useSettings());
    expect(result.current[0].depth).toBe(16);
    act(() => result.current[1]({ depth: 20 }));
    expect(result.current[0].depth).toBe(20);
    expect(loadSettings().depth).toBe(20);
  });
  it('shares state through the provider and persists updates', () => {
    const { result } = renderHook(() => useSettings(), { wrapper: SettingsProvider });
    act(() => result.current[1]({ muted: true }));
    expect(result.current[0].muted).toBe(true);
    expect(loadSettings().muted).toBe(true);
  });
});
