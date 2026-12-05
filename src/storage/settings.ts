export type BoardThemeId = 'green' | 'brown' | 'blue' | 'slate' | 'purple';
export type PieceSetId = 'cburnett' | 'merida' | 'chessnut' | 'spatial';
export type SoundSetId = 'wood' | 'click' | 'lichess';
/** [0] is the primary name. */
export interface UsernameLists { chesscom: string[]; lichess: string[] }

/** The analysis depths Settings offers. */
export const DEPTH_OPTIONS = [12, 16, 20] as const;

export interface Settings {
  usernames: UsernameLists;
  depth: (typeof DEPTH_OPTIONS)[number];
  showBothSides: boolean;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  showLegalMoves: boolean;
  volume: number;
  muted: boolean;
  soundSet: SoundSetId;
  chesscomFetch: { months: number; maxGames: number };
  backgroundAnalysis: boolean;
  onboarded: boolean;
}

const KEY = 'chess-trainer:settings';
const THEMES: BoardThemeId[] = ['green', 'brown', 'blue', 'slate', 'purple'];
const PIECE_SETS: PieceSetId[] = ['cburnett', 'merida', 'chessnut', 'spatial'];
const SOUND_SETS: SoundSetId[] = ['wood', 'click', 'lichess'];

export function defaultSettings(): Settings {
  return {
    usernames: { chesscom: [], lichess: [] },
    depth: 16,
    showBothSides: false,
    boardTheme: 'green',
    pieceSet: 'cburnett',
    showLegalMoves: true,
    volume: 0.7,
    muted: false,
    soundSet: 'wood',
    chesscomFetch: { months: 3, maxGames: 200 },
    backgroundAnalysis: true,
    onboarded: false,
  };
}

export function primaryName(s: Settings, site: 'chesscom' | 'lichess'): string | undefined {
  return s.usernames[site][0];
}

/** Accepts a v1 string or a v2 list; trims, drops empties, dedupes case-insensitively. */
function cleanNames(v: unknown): string[] {
  const raw = typeof v === 'string' ? [v] : Array.isArray(v) ? v : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== 'string') continue;
    const t = x.trim();
    const k = t.toLowerCase();
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

const inRange = (n: unknown, lo: number, hi: number): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;
const int = (n: unknown, lo: number, hi: number, fallback: number): number =>
  inRange(n, lo, hi) ? Math.round(n) : fallback;

export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const p = JSON.parse(raw) as Record<string, unknown> | null;
    if (!p || typeof p !== 'object') return d;
    const u = (p.usernames && typeof p.usernames === 'object' ? p.usernames : {}) as Record<string, unknown>;
    const f = (p.chesscomFetch && typeof p.chesscomFetch === 'object' ? p.chesscomFetch : {}) as Record<string, unknown>;
    const bool = (v: unknown, fb: boolean) => (typeof v === 'boolean' ? v : fb);
    return {
      usernames: { chesscom: cleanNames(u.chesscom), lichess: cleanNames(u.lichess) },
      depth: p.depth === 12 || p.depth === 16 || p.depth === 20 ? p.depth : d.depth,
      showBothSides: bool(p.showBothSides, d.showBothSides),
      boardTheme: THEMES.includes(p.boardTheme as BoardThemeId) ? (p.boardTheme as BoardThemeId) : d.boardTheme,
      pieceSet: PIECE_SETS.includes(p.pieceSet as PieceSetId) ? (p.pieceSet as PieceSetId) : d.pieceSet,
      showLegalMoves: bool(p.showLegalMoves, d.showLegalMoves),
      volume: inRange(p.volume, 0, 1) ? p.volume : d.volume,
      muted: bool(p.muted, d.muted),
      soundSet: SOUND_SETS.includes(p.soundSet as SoundSetId) ? (p.soundSet as SoundSetId) : d.soundSet,
      chesscomFetch: {
        months: int(f.months, 1, 12, d.chesscomFetch.months),
        maxGames: int(f.maxGames, 10, 500, d.chesscomFetch.maxGames),
      },
      backgroundAnalysis: bool(p.backgroundAnalysis, d.backgroundAnalysis),
      // settings saved before the welcome existed count as onboarded once they have a username
      onboarded: bool(p.onboarded, cleanNames(u.chesscom).length + cleanNames(u.lichess).length > 0),
    };
  } catch {
    return d;
  }
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
