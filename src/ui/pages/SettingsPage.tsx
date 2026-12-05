import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { configureSound, playSound, SOUND_SETS, type SoundName } from '../../sound/sounds';
import type { BoardThemeId, PieceSetId, Settings, SoundSetId } from '../../storage/settings';
import { useSettings } from '../../storage/SettingsContext';
import Board from '../components/Board';
import { Button } from '../kit/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../kit/Card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../kit/Select';
import { Slider } from '../kit/Slider';
import { Switch } from '../kit/Switch';
import { cn } from '../kit/cn';
import { BOARD_THEMES, PIECE_SETS, pieceUrl } from '../theme/boardThemes';

type Site = 'chesscom' | 'lichess';

const DEPTHS: { value: Settings['depth']; label: string }[] = [
  { value: 12, label: 'Fast (12)' },
  { value: 16, label: 'Normal (16)' },
  { value: 20, label: 'Deep (20)' },
];
const SITES: { site: Site; label: string }[] = [
  { site: 'chesscom', label: 'Chess.com' },
  { site: 'lichess', label: 'Lichess' },
];
const PREVIEW_FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const SAVE_TOAST_MS = 600;
const INPUT = 'h-10 w-full rounded-md border border-line bg-raised px-3 text-sm text-fg placeholder:text-subtle hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** Trims, drops empties and dedupes case-insensitively, keeping first-seen order and casing. */
function cleanNames(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of raw) {
    const t = x.trim();
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
  }
  return out;
}

function Row({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <label htmlFor={htmlFor} className="text-sm font-medium text-fg">{label}</label>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

/**
 * The primary name and the aliases are edited independently, so the text boxes keep their own
 * state. Storage holds one list ([0] = primary); an emptied primary with aliases is stored as
 * just the aliases (the first one acts as primary elsewhere) while the box stays empty here.
 */
function UsernameFields({ site, label, initial, onChange }: {
  site: Site; label: string; initial: string[]; onChange: (names: string[]) => void;
}) {
  const [primary, setPrimary] = useState(initial[0] ?? '');
  const [aliases, setAliases] = useState(initial.slice(1).join(', '));
  function commit(p: string, a: string) {
    onChange(cleanNames([p, ...a.split(',')]));
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`set-${site}`} className="text-sm font-medium text-fg">{label} username</label>
        <input id={`set-${site}`} type="text" autoComplete="off" className={INPUT} value={primary}
          onChange={e => { setPrimary(e.target.value); commit(e.target.value, aliases); }} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`set-${site}-aliases`} className="text-sm text-muted">{label} also played as</label>
        <input id={`set-${site}-aliases`} type="text" autoComplete="off" placeholder="Comma-separated old names" className={INPUT}
          value={aliases} onChange={e => { setAliases(e.target.value); commit(primary, e.target.value); }} />
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const [s, patch] = useSettings();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const soundTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clearSoundTimers = () => { soundTimers.current.forEach(clearTimeout); soundTimers.current = []; };
  useEffect(() => () => { clearTimeout(timer.current); clearSoundTimers(); }, []);

  function update(next: Partial<Settings>) {
    patch(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => toast.success('Saved', { id: 'settings-saved' }), SAVE_TOAST_MS);
  }

  /** Plays a move, a capture and a check in `set` (switching to it first, so it is heard at once). */
  function testSound(set: SoundSetId = s.soundSet) {
    configureSound({ volume: s.volume, muted: s.muted, soundSet: set });
    clearSoundTimers();
    const cues: [SoundName, number][] = [['move', 0], ['capture', 450], ['check', 900]];
    for (const [cue, at] of cues) soundTimers.current.push(setTimeout(() => playSound(cue), at));
  }

  const months = String(s.chesscomFetch.months);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 md:px-6">
      <h1 className="m-0 text-xl font-bold tracking-tight">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Accounts</CardTitle>
          <CardDescription>Used to find your games and work out which side you played.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          {SITES.map(({ site, label }) => (
            <UsernameFields key={site} site={site} label={label} initial={s.usernames[site]}
              onChange={names => update({ usernames: { ...s.usernames, [site]: names } })} />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Board</CardTitle>
          <CardDescription>Colours and pieces apply everywhere, instantly.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-[1fr_200px]">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <span id="set-theme-label" className="text-sm font-medium text-fg">Board theme</span>
              <div role="radiogroup" aria-labelledby="set-theme-label" className="flex flex-wrap gap-2">
                {(Object.keys(BOARD_THEMES) as BoardThemeId[]).map(id => {
                  const t = BOARD_THEMES[id];
                  return (
                    <button key={id} type="button" role="radio" aria-checked={s.boardTheme === id} aria-label={t.name} title={t.name}
                      onClick={() => update({ boardTheme: id })}
                      className={cn('grid size-12 cursor-pointer grid-cols-2 overflow-hidden rounded-md border-2 p-0',
                        s.boardTheme === id ? 'border-accent' : 'border-line hover:border-line-strong', FOCUS)}>
                      <span style={{ background: t.light }} /><span style={{ background: t.dark }} />
                      <span style={{ background: t.dark }} /><span style={{ background: t.light }} />
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <span id="set-pieces-label" className="text-sm font-medium text-fg">Piece set</span>
              <div role="radiogroup" aria-labelledby="set-pieces-label" className="flex flex-wrap gap-2">
                {(Object.keys(PIECE_SETS) as PieceSetId[]).map(id => (
                  <button key={id} type="button" role="radio" aria-checked={s.pieceSet === id} aria-label={PIECE_SETS[id].name}
                    onClick={() => update({ pieceSet: id })}
                    className={cn('flex cursor-pointer flex-col items-center gap-1 rounded-md border-2 bg-raised px-2 py-1.5 text-xs text-muted',
                      s.pieceSet === id ? 'border-accent text-fg' : 'border-line hover:border-line-strong', FOCUS)}>
                    <span className="flex">
                      {['wN', 'bQ', 'wK'].map(code => <img key={code} src={pieceUrl(id, code)} alt="" className="size-8" draggable={false} />)}
                    </span>
                    {PIECE_SETS[id].name}
                  </button>
                ))}
              </div>
            </div>
            <Row label="Show legal moves" htmlFor="set-legal" hint="Dots on squares the selected piece can reach.">
              <Switch id="set-legal" checked={s.showLegalMoves} onCheckedChange={v => update({ showLegalMoves: v })} />
            </Row>
          </div>
          <div className="w-full max-w-52 self-start justify-self-center overflow-hidden rounded-md" aria-hidden="true">
            <Board fen={PREVIEW_FEN} orientation="white" draggable={false} userMarks={false} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Sound</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Row label="Volume" htmlFor="set-volume">
            <Slider id="set-volume" aria-label="Volume" className="w-48" min={0} max={100} step={5}
              value={[Math.round(s.volume * 100)]} aria-valuetext={`${Math.round(s.volume * 100)}%`}
              onValueChange={([v]) => update({ volume: v / 100 })} />
          </Row>
          <Row label="Mute" htmlFor="set-mute">
            <Switch id="set-mute" checked={s.muted} onCheckedChange={v => update({ muted: v })} />
          </Row>
          <div className="flex flex-col gap-2">
            <span id="set-sounds-label" className="text-sm font-medium text-fg">Sound set</span>
            <div role="radiogroup" aria-labelledby="set-sounds-label" className="flex flex-wrap gap-2">
              {(Object.keys(SOUND_SETS) as SoundSetId[]).map(id => (
                <button key={id} type="button" role="radio" aria-checked={s.soundSet === id} aria-label={SOUND_SETS[id].name}
                  onClick={() => { update({ soundSet: id }); testSound(id); }}
                  className={cn('flex min-w-28 cursor-pointer flex-col items-start gap-0.5 rounded-md border-2 bg-raised px-3 py-2 text-left',
                    s.soundSet === id ? 'border-accent' : 'border-line hover:border-line-strong', FOCUS)}>
                  <span className="text-sm font-semibold text-fg">{SOUND_SETS[id].name}</span>
                  <span className="text-xs text-muted">{SOUND_SETS[id].hint}</span>
                </button>
              ))}
            </div>
            <span className="text-xs text-muted">Choosing a set plays a move, a capture and a check.</span>
          </div>
          <div><Button size="sm" onClick={() => testSound()}>Test</Button></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Analysis</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 p-0 text-sm font-medium text-fg">Analysis depth</legend>
            <div className="flex flex-wrap gap-4">
              {DEPTHS.map(d => (
                <div key={d.value} className="flex items-center gap-2">
                  <input id={`set-depth-${d.value}`} type="radio" name="depth" className="accent-accent" checked={s.depth === d.value}
                    onChange={() => update({ depth: d.value })} />
                  <label htmlFor={`set-depth-${d.value}`} className="text-sm text-fg">{d.label}</label>
                </div>
              ))}
            </div>
          </fieldset>
          <Row label="Show both sides" htmlFor="set-both" hint="Review both players' moves, not just yours.">
            <Switch id="set-both" checked={s.showBothSides} onCheckedChange={v => update({ showBothSides: v })} />
          </Row>
          <Row label="Background analysis" htmlFor="set-bg" hint="Analyse imported games while you use the app.">
            <Switch id="set-bg" checked={s.backgroundAnalysis} onCheckedChange={v => update({ backgroundAnalysis: v })} />
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Imports</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Row label="Chess.com months" hint="How far back to fetch.">
            <Select value={months} onValueChange={v => update({ chesscomFetch: { ...s.chesscomFetch, months: Number(v) } })}>
              <SelectTrigger aria-label="Chess.com months" className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <SelectItem key={m} value={String(m)}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
          </Row>
          <Row label={`Max games (${s.chesscomFetch.maxGames})`} htmlFor="set-maxgames">
            <Slider id="set-maxgames" aria-label="Max games" className="w-48" min={10} max={500} step={10}
              value={[s.chesscomFetch.maxGames]} aria-valuetext={`${s.chesscomFetch.maxGames} games`}
              onValueChange={([v]) => update({ chesscomFetch: { ...s.chesscomFetch, maxGames: v } })} />
          </Row>
        </CardContent>
      </Card>
    </div>
  );
}
