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
        <label htmlFor="set-chesscom">Chess.com username</label>
        <input id="set-chesscom" type="text" autoComplete="off" value={s.usernames.chesscom ?? ''}
          onChange={e => update({ ...s, usernames: { ...s.usernames, chesscom: e.target.value } })} />
        <label htmlFor="set-lichess">Lichess username</label>
        <input id="set-lichess" type="text" autoComplete="off" value={s.usernames.lichess ?? ''}
          onChange={e => update({ ...s, usernames: { ...s.usernames, lichess: e.target.value } })} />
      </fieldset>
      <fieldset className="controls">
        <legend>Analysis depth</legend>
        {DEPTHS.map(d => (
          <div key={d.value} className="inline-field">
            <input id={`set-depth-${d.value}`} type="radio" name="depth" checked={s.depth === d.value}
              onChange={() => update({ ...s, depth: d.value })} />
            <label htmlFor={`set-depth-${d.value}`}>{d.label}</label>
          </div>
        ))}
      </fieldset>
      <fieldset className="controls">
        <legend>Review</legend>
        <div className="inline-field">
          <input id="set-both" type="checkbox" checked={s.showBothSides}
            onChange={e => update({ ...s, showBothSides: e.target.checked })} />
          <label htmlFor="set-both">Show both sides</label>
        </div>
      </fieldset>
    </div>
  );
}
