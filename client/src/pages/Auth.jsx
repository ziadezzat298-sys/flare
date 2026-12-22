import React, { useState } from 'react';
import { api } from '../api.js';
import { AVATAR_COLORS, AVATAR_EMOJIS } from '../lib/format.js';

export default function Auth({ onAuthed }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [emoji, setEmoji] = useState('🦊');
  const [color, setColor] = useState(AVATAR_COLORS[0]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const payload =
        mode === 'register'
          ? { username: username.trim(), password, displayName: displayName.trim(), avatarEmoji: emoji, avatarColor: color }
          : { username: username.trim(), password };
      const data = await api(`/auth/${mode}`, { method: 'POST', body: payload });
      onAuthed(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-glow" aria-hidden="true" />
      <div className="auth-card">
        <div className="brand">
          <span className="brand-flame">🔥</span>
          <span className="brand-name">Flare</span>
        </div>
        <p className="auth-tagline">Chat with friends. Keep the flame alive.</p>

        <div className="auth-toggle" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Create account
          </button>
        </div>

        <form onSubmit={submit} className="auth-form">
          <label className="field">
            <span>Username</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="yourname"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={20}
              required
            />
          </label>

          {mode === 'register' ? (
            <>
              <label className="field">
                <span>Display name</span>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How friends see you"
                  maxLength={40}
                />
              </label>
              <div className="field">
                <span>Pick your avatar</span>
                <div className="emoji-row">
                  {AVATAR_EMOJIS.slice(0, 10).map((em) => (
                    <button
                      type="button"
                      key={em}
                      className={`emoji-choice${emoji === em ? ' selected' : ''}`}
                      onClick={() => setEmoji(em)}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="color-row">
                  {AVATAR_COLORS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      aria-label={`Colour ${c}`}
                      className={`color-choice${color === c ? ' selected' : ''}`}
                      style={{ background: c }}
                      onClick={() => setColor(c)}
                    />
                  ))}
                </div>
              </div>
            </>
          ) : null}

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              required
            />
          </label>

          {error ? <div className="form-error">{error}</div> : null}

          <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
            {busy ? 'Just a moment…' : mode === 'register' ? 'Create my account' : 'Log in'}
          </button>
        </form>

        <p className="auth-footnote">
          {mode === 'login' ? 'New here? Tap “Create account” to claim a username.' : 'Usernames are unique — pick one you love.'}
        </p>
      </div>
    </div>
  );
}
