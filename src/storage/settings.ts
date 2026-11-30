export interface Settings {
  usernames: { chesscom?: string; lichess?: string };
  depth: 12 | 16 | 20;
  showBothSides: boolean;
}

const KEY = 'chess-trainer:settings';

export function defaultSettings(): Settings {
  return { usernames: {}, depth: 16, showBothSides: false };
}

export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const p = JSON.parse(raw) as Partial<Settings> | null;
    if (!p || typeof p !== 'object') return d;
    const u = p.usernames && typeof p.usernames === 'object' ? p.usernames : {};
    const usernames: Settings['usernames'] = {};
    if (typeof u.chesscom === 'string') usernames.chesscom = u.chesscom;
    if (typeof u.lichess === 'string') usernames.lichess = u.lichess;
    return {
      usernames,
      depth: p.depth === 12 || p.depth === 16 || p.depth === 20 ? p.depth : d.depth,
      showBothSides: typeof p.showBothSides === 'boolean' ? p.showBothSides : d.showBothSides,
    };
  } catch {
    return d;
  }
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
