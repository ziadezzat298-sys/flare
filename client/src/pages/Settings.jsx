import React, { useState } from 'react';
import { api } from '../api.js';
import { AVATAR_COLORS, AVATAR_EMOJIS } from '../lib/format.js';

export default function Settings({ me, onSaved, onLogout }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwNotice, setPwNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [emoji, setEmoji] = useState(me.avatarEmoji);
  const [color, setColor] = useState(me.avatarColor);
  const [savedLook, setSavedLook] = useState(false);

  async function changePassword(e) {
    e.preventDefault();
    setPwError('');
    setPwNotice('');
    if (next !== confirm) {
      setPwError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await api('/auth/password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
      setPwNotice('Password updated. Other devices were signed out.');
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (err) {
      setPwError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveAvatar(nextEmoji, nextColor) {
    setEmoji(nextEmoji);
    setColor(nextColor);
    try {
      const data = await api('/auth/me', { method: 'PATCH', body: { avatarEmoji: nextEmoji, avatarColor: nextColor } });
      onSaved?.(data.user);
      setSavedLook(true);
      setTimeout(() => setSavedLook(false), 1500);
    } catch {
      /* avatar change failure is non-critical */
    }
  }

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="page-sub">Account, security and streak rules</p>
        </div>
      </div>

      <div className="card form-card">
        <h2 className="section-title">Account</h2>
        <div className="kv-row">
          <span>Username</span>
          <strong>@{me.username}</strong>
        </div>
        <div className="kv-row">
          <span>Display name</span>
          <strong>{me.displayName || me.username}</strong>
        </div>
        <div className="kv-row">
          <span>Member since</span>
          <strong>{new Date(me.createdAt).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</strong>
        </div>
        <p className="hint-text">Usernames are permanent and unique, so friends can always find you.</p>
      </div>

      <div className="card form-card">
        <h2 className="section-title">Avatar</h2>
        <div className="emoji-row">
          {AVATAR_EMOJIS.map((em) => (
            <button type="button" key={em} className={`emoji-choice${emoji === em ? ' selected' : ''}`} onClick={() => saveAvatar(em, color)}>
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
              onClick={() => saveAvatar(emoji, c)}
            />
          ))}
        </div>
        {savedLook ? <div className="form-notice">Avatar updated ✓</div> : null}
      </div>

      <form className="card form-card" onSubmit={changePassword}>
        <h2 className="section-title">Change password</h2>
        <label className="field">
          <span>Current password</span>
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        </label>
        <label className="field">
          <span>New password</span>
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required minLength={6} />
        </label>
        <label className="field">
          <span>Confirm new password</span>
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required minLength={6} />
        </label>
        {pwError ? <div className="form-error">{pwError}</div> : null}
        {pwNotice ? <div className="form-notice">{pwNotice}</div> : null}
        <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
          {busy ? 'Updating…' : 'Update password'}
        </button>
      </form>

      <div className="card form-card">
        <h2 className="section-title">How streaks work</h2>
        <ul className="rules-list">
          <li>Both friends need to send at least one message on the same day (UTC) to earn a streak day.</li>
          <li>Each day you both show up, the streak grows by one.</li>
          <li>Miss a full day and the streak resets to zero — your best streak is kept.</li>
          <li>Colours evolve as the streak climbs, all the way to obsidian black at day 500.</li>
        </ul>
      </div>

      <div className="card form-card">
        <h2 className="section-title">About</h2>
        <p className="hint-text">Flare v1.0 — chats, friends and streaks. Everything is stored on the server, so your account, friends and history come back whenever you log in.</p>
      </div>

      <button type="button" className="btn btn-danger btn-full" onClick={onLogout}>
        Log out
      </button>
    </section>
  );
}
