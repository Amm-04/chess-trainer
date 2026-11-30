import { useState } from 'react';
import { loadSettings, saveSettings, type Settings } from '../../storage/settings';

const DEPTHS: { value: Settings['depth']; label: string }[] = [
  { value: 12, label: 'Fast (12)' },
  { value: 16, label: 'Normal (16)' },
  { value: 20, label: 'Deep (20)' },
];

export default function SettingsPage() {
  const [s, setS] = useState<Settings>(loadSettings);
  const [saved, setSaved] = useState(false);

  function update(next: Settings) {
    const clean: Settings = {
      ...next,
      usernames: { chesscom: next.usernames.chesscom?.trim(), lichess: next.usernames.lichess?.trim() },
    };
    setS(next);
    saveSettings(clean);
    setSaved(true);
  }

  return (
    <div className="panel solo">
      <h1>Settings</h1>
      <p className="muted" role="status">{saved ? 'Saved' : ''}</p>
      <fieldset className="controls">
        <legend>Your usernames</legend>
        <label>Chess.com username
          <input type="text" autoComplete="off" value={s.usernames.chesscom ?? ''}
            onChange={e => update({ ...s, usernames: { ...s.usernames, chesscom: e.target.value } })} />
        </label>
        <label>Lichess username
          <input type="text" autoComplete="off" value={s.usernames.lichess ?? ''}
            onChange={e => update({ ...s, usernames: { ...s.usernames, lichess: e.target.value } })} />
        </label>
      </fieldset>
      <fieldset className="controls">
        <legend>Analysis depth</legend>
        {DEPTHS.map(d => (
          <label key={d.value} className="inline">
            <input type="radio" name="depth" checked={s.depth === d.value}
              onChange={() => update({ ...s, depth: d.value })} />
            {d.label}
          </label>
        ))}
      </fieldset>
      <fieldset className="controls">
        <legend>Review</legend>
        <label className="inline">
          <input type="checkbox" checked={s.showBothSides}
            onChange={e => update({ ...s, showBothSides: e.target.checked })} />
          Show both sides
        </label>
      </fieldset>
    </div>
  );
}
