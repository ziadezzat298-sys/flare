import React, { useState } from 'react';
import { Avatar, ConfirmButton, EmptyState, StreakBadge } from '../components/ui.jsx';
import { timeAgo } from '../lib/format.js';

export default function Friends({
  friends,
  requests,
  onAccept,
  onReject,
  onOpenChat,
  onOpenProfile,
  onRemove,
  onGoAddFriends,
  busyId,
}) {
  const [showOutgoing, setShowOutgoing] = useState(false);
  const incoming = requests?.incoming || [];
  const outgoing = requests?.outgoing || [];

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>Friends</h1>
          <p className="page-sub">{friends.length ? `${friends.length} friend${friends.length > 1 ? 's' : ''} in your circle` : 'Your circle is waiting'}</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onGoAddFriends}>
          + Add
        </button>
      </div>

      {incoming.length > 0 ? (
        <div className="card section-card">
          <h2 className="section-title">
            Requests <span className="count-badge">{incoming.length}</span>
          </h2>
          <ul className="list">
            {incoming.map((r) => (
              <li key={r.id} className="list-row static">
                <button type="button" className="row-identity" onClick={() => onOpenProfile(r.user.username)}>
                  <Avatar user={r.user} size={44} />
                  <div className="row-main">
                    <span className="row-name">{r.user.displayName || r.user.username}</span>
                    <span className="row-preview">@{r.user.username} · {timeAgo(r.createdAt)}</span>
                  </div>
                </button>
                <div className="row-actions">
                  <button type="button" className="btn btn-primary btn-sm" disabled={busyId === r.id} onClick={() => onAccept(r.id)}>
                    Accept
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === r.id} onClick={() => onReject(r.id)}>
                    Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {outgoing.length > 0 ? (
        <div className="card section-card">
          <button type="button" className="section-toggle" onClick={() => setShowOutgoing((v) => !v)}>
            <h2 className="section-title">Sent requests</h2>
            <span className="count-badge">{outgoing.length}</span>
            <span className="chevron">{showOutgoing ? '▾' : '▸'}</span>
          </button>
          {showOutgoing ? (
            <ul className="list">
              {outgoing.map((r) => (
                <li key={r.id} className="list-row static">
                  <button type="button" className="row-identity" onClick={() => onOpenProfile(r.user.username)}>
                    <Avatar user={r.user} size={44} />
                    <div className="row-main">
                      <span className="row-name">{r.user.displayName || r.user.username}</span>
                      <span className="row-preview">@{r.user.username} · waiting for reply</span>
                    </div>
                  </button>
                  <span className="pill pill-pending">Pending</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="card section-card">
        <h2 className="section-title">Your friends</h2>
        {friends.length === 0 ? (
          <EmptyState
            icon="🫂"
            title="No friends yet"
            text="Search for someone by username and send a friend request."
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={onGoAddFriends}>
                Add friends
              </button>
            }
          />
        ) : (
          <ul className="list">
            {friends.map((f) => (
              <li key={f.id} className="list-row static friend-row">
                <button type="button" className="row-identity" onClick={() => onOpenProfile(f.username)}>
                  <Avatar user={f} size={48} ring={f.streak.current > 0} />
                  <div className="row-main">
                    <div className="row-top">
                      <span className="row-name">{f.displayName || f.username}</span>
                      <StreakBadge streak={f.streak.current} size="sm" showZero={false} label={false} />
                    </div>
                    <span className="row-preview">
                      @{f.username}
                      {f.streak.current > 0 ? ` · best ${f.streak.best}` : ' · no streak yet'}
                    </span>
                  </div>
                </button>
                <div className="row-actions">
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenChat(f.username)}>
                    Chat
                  </button>
                  <ConfirmButton
                    className="btn btn-ghost btn-sm"
                    confirmLabel="Remove?"
                    busy={busyId === `remove-${f.id}`}
                    onConfirm={() => onRemove(f.username)}
                  >
                    Remove
                  </ConfirmButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
