import React, { useEffect, useMemo, useRef, useState } from 'react';
import { avatarStyle } from '../lib/format.js';
import { streakCss, milestoneInfo, milestoneClass, tierFor } from '../lib/streaks.js';

export function Avatar({ user, size = 48, ring = false }) {
  const style = {
    ...avatarStyle(user?.avatarColor),
    width: size,
    height: size,
    fontSize: Math.round(size * 0.46),
  };
  return (
    <span className={`avatar${ring ? ' avatar-ring' : ''}`} style={style} aria-hidden="true">
      <span className="avatar-emoji">{user?.avatarEmoji || '🙂'}</span>
      {user?.online ? <span className="presence-dot" title="Online" /> : null}
    </span>
  );
}

export function StreakBadge({ streak = 0, size = 'md', showZero = false, pulse = false, label = true }) {
  const value = Number(streak) || 0;
  if (!value && !showZero) return null;
  const { style, tier } = streakCss(value);
  return (
    <span
      className={`streak-badge streak-${size} effect-${tier.effect}${pulse ? ' streak-pulse' : ''}`}
      style={style}
      title={`${value} day streak — ${tier.name}`}
    >
      <span className="streak-flame" aria-hidden="true">
        {value > 0 ? '🔥' : '○'}
      </span>
      <span className="streak-number">{value}</span>
      {label && size === 'lg' ? <span className="streak-tier-name">{tier.name}</span> : null}
    </span>
  );
}

export function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <button key={t.id} className={`toast toast-${t.kind || 'info'}`} onClick={() => onDismiss(t.id)}>
          <span className="toast-icon">{t.icon || '💬'}</span>
          <span className="toast-text">{t.text}</span>
        </button>
      ))}
    </div>
  );
}

export function MilestoneCelebration({ event, onClose }) {
  const value = event?.milestone?.value ?? event?.value ?? 50;
  const info = event?.milestone?.info ?? milestoneInfo(value);
  const peer = event?.peer;
  const { style, tier } = streakCss(value);
  const particles = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        '--angle': `${(i * 360) / 28 + (i % 3) * 8}deg`,
        '--dist': `${110 + (i % 5) * 34}px`,
        '--delay': `${(i % 7) * 70}ms`,
        '--size': `${5 + (i % 4) * 3}px`,
      })),
    [value],
  );

  useEffect(() => {
    if (!event) return undefined;
    const timer = setTimeout(() => onClose?.(), 12000);
    return () => clearTimeout(timer);
  }, [event, onClose]);

  if (!event) return null;

  return (
    <div
      className={`celebrate ${milestoneClass(value)} effect-${tier.effect}`}
      style={style}
      role="dialog"
      aria-modal="true"
      aria-label={`${value} day streak milestone`}
    >
      <div className="celebrate-backdrop" />
      <div className="celebrate-rays" />
      <div className="celebrate-rings" />
      <div className="celebrate-particles">
        {particles.map((p, i) => (
          <span key={i} className="celebrate-particle" style={p} />
        ))}
      </div>
      <div className="celebrate-card">
        <div className="celebrate-eyebrow">Streak milestone</div>
        <div className="celebrate-emoji">{info.emoji}</div>
        <div className="celebrate-number">{value}</div>
        <h2 className="celebrate-name">{info.name}</h2>
        <p className="celebrate-blurb">{info.blurb}</p>
        {peer ? <p className="celebrate-peer">with {peer.displayName || peer.username}</p> : null}
        {value >= 500 ? <p className="celebrate-rare">Rarest flame on Flare</p> : null}
        <button type="button" className="btn btn-celebrate" onClick={onClose}>
          Keep the flame alive
        </button>
      </div>
    </div>
  );
}

const EMOJI_SET = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '🥰', '😘', '😎', '🤩', '🥳', '😇',
  '🙃', '😜', '🤪', '🤗', '🤔', '🤨', '😴', '😭', '😤', '😡', '🥺', '😱',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '✨', '🔥', '💯', '🎉', '🎊',
  '👍', '👎', '👏', '🙌', '🤝', '💪', '👀', '🙏', '☝️', '✌️', '🤞', '🫶',
];

export function EmojiPicker({ onPick, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose?.();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  return (
    <div className="emoji-picker" ref={ref} role="dialog" aria-label="Pick an emoji">
      <div className="emoji-grid">
        {EMOJI_SET.map((emoji) => (
          <button type="button" key={emoji} className="emoji-btn" onClick={() => onPick(emoji)}>
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Spinner({ label }) {
  return (
    <div className="spinner-wrap">
      <div className="spinner" />
      {label ? <span>{label}</span> : null}
    </div>
  );
}

export function EmptyState({ icon, title, text, action }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  );
}

export function StreakTierChip({ value }) {
  const tier = tierFor(value);
  return (
    <span className="tier-chip" style={{ background: `linear-gradient(135deg, ${tier.colors[0]}, ${tier.colors[1]})`, color: tier.text }}>
      {tier.name}
    </span>
  );
}

export function useDebounced(value, delay = 280) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export function ConfirmButton({ children, confirmLabel = 'Confirm?', onConfirm, className = 'btn btn-ghost', busy = false }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={armed ? 'btn btn-danger' : className}
      disabled={busy}
      onClick={() => {
        if (armed) onConfirm();
        else setArmed(true);
      }}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}
