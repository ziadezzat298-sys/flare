import React from 'react';
import { Avatar, EmptyState, StreakBadge } from '../components/ui.jsx';
import { timeAgo } from '../lib/format.js';

export default function Chats({ conversations, onOpenChat, onGoAddFriends }) {
  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>Chats</h1>
          <p className="page-sub">
            {conversations.length ? `${conversations.length} active conversation${conversations.length > 1 ? 's' : ''}` : 'Your conversations live here'}
          </p>
        </div>
      </div>

      {conversations.length === 0 ? (
        <EmptyState
          icon="💬"
          title="No chats yet"
          text="Add a friend and send the first message to spark a streak."
          action={
            <button type="button" className="btn btn-primary" onClick={onGoAddFriends}>
              Find friends
            </button>
          }
        />
      ) : (
        <ul className="list">
          {conversations.map((f) => (
            <li key={f.id}>
              <button type="button" className={`list-row chat-row${f.unread ? ' unread' : ''}`} onClick={() => onOpenChat(f.username)}>
                <Avatar user={f} size={52} ring={f.streak.current > 0} />
                <div className="row-main">
                  <div className="row-top">
                    <span className="row-name">{f.displayName || f.username}</span>
                    {f.streak.current > 0 ? <StreakBadge streak={f.streak.current} size="sm" label={false} /> : null}
                  </div>
                  <div className="row-preview">
                    {f.lastMessage
                      ? `${f.lastMessage.mine ? 'You: ' : ''}${f.lastMessage.body}`
                      : 'Say hi to start a streak'}
                  </div>
                </div>
                <div className="row-meta">
                  <span className="row-time">{f.lastMessage ? timeAgo(f.lastMessage.createdAt) : ''}</span>
                  {f.unread > 0 ? <span className="unread-pill">{f.unread > 99 ? '99+' : f.unread}</span> : null}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
