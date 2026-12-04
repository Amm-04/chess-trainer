import { useState } from 'react';
import { primaryName, type Settings } from '../../storage/settings';
import { useSettings } from '../../storage/SettingsContext';

const DEPTHS: { value: Settings['depth']; label: string }[] = [
  { value: 12, label: 'Fast (12)' },
  { value: 16, label: 'Normal (16)' },
  { value: 20, label: 'Deep (20)' },
];

export default function SettingsPage() {
  const [s, patch] = useSettings();
  const [saved, setSaved] = useState(false);

  function update(next: Partial<Settings>) {
    patch(next);
    setSaved(true);
  }

  // Only the primary name is edited here for now; aliases (indices 1+) are kept.
  function setPrimary(site: 'chesscom' | 'lichess', value: string) {
    const rest = s.usernames[site].slice(1);
    const t = value.trim();
    update({ usernames: { ...s.usernames, [site]: t ? [t, ...rest] : rest } });
  }

  return (
    <div className="panel solo">
      <h1>Settings</h1>
      <p className="muted" role="status">{saved ? 'Saved' : ''}</p>
      <fieldset className="controls">
        <legend>Your usernames</legend>
        <label htmlFor="set-chesscom">Chess.com username</label>
        <input id="set-chesscom" type="text" autoComplete="off" value={primaryName(s, 'chesscom') ?? ''}
          onChange={e => setPrimary('chesscom', e.target.value)} />
        <label htmlFor="set-lichess">Lichess username</label>
        <input id="set-lichess" type="text" autoComplete="off" value={primaryName(s, 'lichess') ?? ''}
          onChange={e => setPrimary('lichess', e.target.value)} />
      </fieldset>
      <fieldset className="controls">
        <legend>Analysis depth</legend>
        {DEPTHS.map(d => (
          <div key={d.value} className="inline-field">
            <input id={`set-depth-${d.value}`} type="radio" name="depth" checked={s.depth === d.value}
              onChange={() => update({ depth: d.value })} />
            <label htmlFor={`set-depth-${d.value}`}>{d.label}</label>
          </div>
        ))}
      </fieldset>
      <fieldset className="controls">
        <legend>Review</legend>
        <div className="inline-field">
          <input id="set-both" type="checkbox" checked={s.showBothSides}
            onChange={e => update({ showBothSides: e.target.checked })} />
          <label htmlFor="set-both">Show both sides</label>
        </div>
      </fieldset>
    </div>
  );
}
