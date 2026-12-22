import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Avatar, ConfirmButton, Spinner, StreakBadge } from '../components/ui.jsx';
import { AVATAR_COLORS, AVATAR_EMOJIS } from '../lib/format.js';

export default function Profile({ me, stats, onSaved, onOpenSettings, onOpenFriends, onOpenStreaks }) {
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(me.displayName || '');
  const [bio, setBio] = useState(me.bio || '');
  const [emoji, setEmoji] = useState(me.avatarEmoji);
  const [color, setColor] = useState(me.avatarColor);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setDisplayName(me.displayName || '');
    setBio(me.bio || '');
    setEmoji(me.avatarEmoji);
    setColor(me.avatarColor);
  }, [me]);

  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await api('/auth/me', {
        method: 'PATCH',
        body: { displayName: displayName.trim(), bio: bio.trim(), avatarEmoji: emoji, avatarColor: color },
      });
      onSaved?.(data.user);
      setEditing(false);
      setNotice('Profile saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>Profile</h1>
          <p className="page-sub">Your identity on Flare</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenSettings}>
          ⚙ Settings
        </button>
      </div>

      <div className="profile-card">
        <Avatar user={{ ...me, avatarEmoji: editing ? emoji : me.avatarEmoji, avatarColor: editing ? color : me.avatarColor }} size={92} ring />
        <h2 className="profile-name">{me.displayName || me.username}</h2>
        <span className="profile-username">@{me.username}</span>
        {!editing && me.bio ? <p className="profile-bio">{me.bio}</p> : null}
        {!editing ? (
          <p className="profile-since">Flaring since {new Date(me.createdAt).toLocaleDateString([], { month: 'long', year: 'numeric' })}</p>
        ) : null}
        {notice && !editing ? <div className="form-notice">{notice}</div> : null}
      </div>

      {stats ? (
        <div className="stats-grid">
          <button type="button" className="stat-card" onClick={onOpenFriends}>
            <strong>{stats.friends}</strong>
            <span>Friends</span>
          </button>
          <button type="button" className="stat-card" onClick={onOpenStreaks}>
            <strong>{stats.activeStreaks}</strong>
            <span>Active streaks</span>
          </button>
          <button type="button" className="stat-card" onClick={onOpenStreaks}>
            <strong>{stats.bestStreak}</strong>
            <span>Best streak</span>
          </button>
        </div>
      ) : null}

      {!editing ? (
        <button type="button" className="btn btn-soft btn-full" onClick={() => setEditing(true)}>
          Edit profile
        </button>
      ) : (
        <div className="card form-card">
          <h2 className="section-title">Edit profile</h2>
          <label className="field">
            <span>Display name</span>
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} placeholder={me.username} />
          </label>
          <label className="field">
            <span>Bio</span>
            <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={140} rows={2} placeholder="A line about you" />
          </label>
          <div className="field">
            <span>Avatar</span>
            <div className="emoji-row">
              {AVATAR_EMOJIS.map((em) => (
                <button type="button" key={em} className={`emoji-choice${emoji === em ? ' selected' : ''}`} onClick={() => setEmoji(em)}>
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
          {error ? <div className="form-error">{error}</div> : null}
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function UserProfile({ username, onBack, onOpenChat, onChanged, selfId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(() => {
    setError('');
    api(`/friends/${encodeURIComponent(username)}`)
      .then((d) => setData(d))
      .catch((err) => setError(err.message));
  }, [username]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(fn) {
    setBusy(true);
    setActionError('');
    try {
      await fn();
      onChanged?.();
      load();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const rel = data?.relationship;
  const streak = data?.streak;

  return (
    <div className="overlay-page">
      <header className="overlay-head">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
          ←
        </button>
        <h1>Profile</h1>
        <span className="spacer" />
      </header>

      {error ? <div className="form-error">{error}</div> : null}
      {!data && !error ? <Spinner label="Loading profile…" /> : null}

      {data ? (
        <div className="overlay-body">
          <div className="profile-card">
            <Avatar user={data.user} size={96} ring={streak?.current > 0} />
            <h2 className="profile-name">{data.user.displayName || data.user.username}</h2>
            <span className="profile-username">@{data.user.username}</span>
            {data.user.online ? <span className="status-line online">● Online now</span> : <span className="status-line">Offline</span>}
            {data.user.bio ? <p className="profile-bio">{data.user.bio}</p> : null}
            {streak && streak.current > 0 ? (
              <div className="profile-streak">
                <StreakBadge streak={streak.current} size="lg" />
              </div>
            ) : null}
            {streak ? <p className="profile-since">Best streak: {streak.best} days</p> : null}
          </div>

          {actionError ? <div className="form-error">{actionError}</div> : null}

          {rel?.state === 'friends' ? (
            <div className="action-stack">
              <button type="button" className="btn btn-primary btn-full" onClick={() => onOpenChat(data.user.username)}>
                Open chat
              </button>
              <ConfirmButton
                className="btn btn-ghost btn-full"
                confirmLabel="Tap again to remove friend"
                busy={busy}
                onConfirm={() => act(async () => {
                  await api(`/friends/${encodeURIComponent(data.user.username)}`, { method: 'DELETE' });
                  onBack?.();
                })}
              >
                Remove friend
              </ConfirmButton>
            </div>
          ) : null}

          {rel?.state === 'incoming' ? (
            <div className="action-stack">
              <p className="hint-text">@{data.user.username} sent you a friend request.</p>
              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={busy}
                onClick={() => act(() => api(`/friends/requests/${rel.requestId}/accept`, { method: 'POST' }))}
              >
                Accept request
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-full"
                disabled={busy}
                onClick={() => act(() => api(`/friends/requests/${rel.requestId}/reject`, { method: 'POST' }))}
              >
                Reject
              </button>
            </div>
          ) : null}

          {rel?.state === 'outgoing' ? (
            <div className="action-stack">
              <span className="pill pill-pending">Friend request pending</span>
            </div>
          ) : null}

          {rel?.state === 'none' ? (
            <div className="action-stack">
              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={busy}
                onClick={() => act(() => api('/friends/requests', { method: 'POST', body: { username: data.user.username } }))}
              >
                Add friend
              </button>
            </div>
          ) : null}

          {rel?.state === 'self' || data.user.id === selfId ? <p className="hint-text">This is you.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
