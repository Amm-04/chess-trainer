import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { loadSettings, saveSettings, type Settings } from './settings';

type Ctx = [Settings, (patch: Partial<Settings>) => void];

const SettingsCtx = createContext<Ctx | null>(null);

function useSettingsState(): Ctx {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);
  return [settings, update];
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const value = useSettingsState();
  return <SettingsCtx.Provider value={value}>{children}</SettingsCtx.Provider>;
}

/** Outside a provider this falls back to its own loadSettings() state (persisted via saveSettings). */
export function useSettings(): Ctx {
  const ctx = useContext(SettingsCtx);
  const local = useSettingsState();
  return ctx ?? local;
}
