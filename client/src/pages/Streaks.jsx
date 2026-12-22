import React from 'react';
import { Avatar, EmptyState, StreakBadge } from '../components/ui.jsx';
import { MAJOR_MILESTONES, milestoneInfo, progressToNext, tierFor } from '../lib/streaks.js';

function streakStatus(streak) {
  if (!streak) return '';
  if (streak.activeToday) return 'Secured for today ✔ Come back tomorrow.';
  if (streak.iSentToday && !streak.theySentToday) return 'You sent today. Waiting for them to reply.';
  if (!streak.iSentToday && streak.theySentToday) return 'They sent today. Send a message to secure it!';
  if (streak.current > 0) return 'Send a message today to keep the streak alive.';
  return 'Both of you send a message today to light a new streak.';
}

export default function Streaks({ streaks, onOpenChat, onGoAddFriends }) {
  const active = streaks.filter((s) => s.streak.current > 0);
  const totalDays = streaks.reduce((sum, s) => sum + s.streak.current, 0);
  const bestAll = streaks.reduce((max, s) => Math.max(max, s.streak.best), 0);

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>Streaks</h1>
          <p className="page-sub">Keep the flame alive every day</p>
        </div>
      </div>

      <div className="streak-hero-card">
        <div className="streak-hero-stats">
          <div>
            <span className="hero-label">Active streaks</span>
            <strong>{active.length}</strong>
          </div>
          <div>
            <span className="hero-label">Days burning</span>
            <strong>{totalDays}</strong>
          </div>
          <div>
            <span className="hero-label">Longest ever</span>
            <strong>{bestAll}</strong>
          </div>
        </div>
        <p className="hero-note">
          A streak grows by one day each day you and a friend both send at least one message. Miss a full day and it
          resets — your best streak is saved forever.
        </p>
      </div>

      {streaks.length === 0 ? (
        <EmptyState
          icon="🔥"
          title="No streaks yet"
          text="Become friends and both send a message on the same day to spark your first streak."
          action={
            <button type="button" className="btn btn-primary" onClick={onGoAddFriends}>
              Find friends
            </button>
          }
        />
      ) : (
        <ul className="streak-collection">
          {streaks.map(({ friend, streak }) => {
            const { next, ratio } = progressToNext(streak.current);
            const tier = tierFor(streak.current);
            return (
              <li key={friend.id} className="streak-card">
                <div className="streak-card-top">
                  <Avatar user={friend} size={52} ring={streak.current > 0} />
                  <div className="row-main">
                    <span className="row-name">{friend.displayName || friend.username}</span>
                    <span className="row-preview">@{friend.username} · best {streak.best}</span>
                  </div>
                  <StreakBadge streak={streak.current} size="md" showZero label={false} />
                </div>

                <div className="streak-tier-line">
                  <span
                    className="tier-chip"
                    style={{
                      background: `linear-gradient(135deg, ${tier.colors[0]}, ${tier.colors[1]})`,
                      color: tier.text,
                    }}
                  >
                    {tier.name}
                  </span>
                  {next ? (
                    <span className="next-milestone">
                      Next milestone: {next} · {milestoneInfo(next).name}
                    </span>
                  ) : (
                    <span className="next-milestone">Legendary — every milestone unlocked</span>
                  )}
                </div>

                <div className="progress-track" aria-hidden="true">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.round(ratio * 100)}%`,
                      background: `linear-gradient(90deg, ${tier.colors[0]}, ${tier.colors[1]})`,
                    }}
                  />
                </div>

                <div className="streak-card-foot">
                  <span className="streak-status">{streakStatus(streak)}</span>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenChat(friend.username)}>
                    Open chat
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="card section-card milestone-legend">
        <h2 className="section-title">Colour journey</h2>
        <ul className="legend-list">
          {MAJOR_MILESTONES.map((m) => {
            const info = milestoneInfo(m);
            const tier = tierFor(m);
            return (
              <li key={m} className="legend-row">
                <span
                  className="legend-swatch"
                  style={{
                    background: `linear-gradient(135deg, ${tier.colors[0]}, ${tier.colors[1]})`,
                  }}
                />
                <span className="legend-days">{m} days</span>
                <span className="legend-name">
                  {info.emoji} {info.name} · {tier.name}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="legend-note">
          Colours shift continuously as your streak climbs: orange → golden yellow at 10 → reddish orange at 50 →
          purple at 100 → blue at 200 → glowing gold at 365 → pure obsidian black at 500.
        </p>
      </div>
    </section>
  );
}
