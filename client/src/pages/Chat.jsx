import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { Avatar, EmojiPicker, Spinner, StreakBadge } from '../components/ui.jsx';
import { formatClock, formatDayLabel } from '../lib/format.js';
import { milestoneInfo, progressToNext, tierFor } from '../lib/streaks.js';

function streakHint(streak) {
  if (!streak) return '';
  if (streak.activeToday) return 'Streak secured for today — see you tomorrow!';
  if (streak.iSentToday && !streak.theySentToday) return 'You showed up. Now they need to send a message.';
  if (!streak.iSentToday && streak.theySentToday) return 'They showed up! Send a message to secure the streak.';
  if (streak.current > 0) return 'Both send a message today to extend the streak.';
  return 'Both send a message today to light a streak.';
}

export default function Chat({ username, me, bus, onBack, onOpenProfile, onFriendStreak }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [friend, setFriend] = useState(null);
  const [streak, setStreak] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [flash, setFlash] = useState(false);

  const listRef = useRef(null);
  const inputRef = useRef(null);
  const peerIdRef = useRef(null);
  const typingHideTimer = useRef(null);
  const lastTypingSent = useRef(0);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api(`/messages/${encodeURIComponent(username)}`)
      .then((d) => {
        if (cancelled) return;
        peerIdRef.current = d.friend.id;
        setFriend(d.friend);
        setStreak(d.streak);
        setMessages(d.messages || []);
        onFriendStreak?.(d.friend.id, d.streak);
        if ((d.messages || []).some((m) => !m.mine && !m.read)) {
          api(`/messages/${encodeURIComponent(username)}/read`, { method: 'POST' }).catch(() => {});
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  useEffect(() => {
    setMessages([]);
    setFriend(null);
    setStreak(null);
    setPeerTyping(false);
    setShowEmoji(false);
    return load();
  }, [load]);

  // Realtime subscriptions for this conversation.
  useEffect(() => {
    if (!bus) return undefined;
    const offMessage = bus.on('message:new', ({ message, peer }) => {
      if (!peer || peer.id !== peerIdRef.current) return;
      setMessages((prev) => {
        const exists = prev.some((m) => m.id === message.id);
        return exists ? prev.map((m) => (m.id === message.id ? { ...m, ...message } : m)) : [...prev, message];
      });
      if (!message.mine) {
        setPeerTyping(false);
        api(`/messages/${encodeURIComponent(username)}/read`, { method: 'POST' }).catch(() => {});
      }
    });
    const offStreak = bus.on('streak:update', ({ peer, streak: nextStreak, counted }) => {
      if (!peer || peer.id !== peerIdRef.current) return;
      setStreak(nextStreak);
      if (counted) {
        setFlash(true);
        setTimeout(() => setFlash(false), 1800);
      }
    });
    const offRead = bus.on('message:read', ({ by }) => {
      if (by !== peerIdRef.current) return;
      setMessages((prev) => prev.map((m) => (m.mine && !m.read ? { ...m, read: true } : m)));
    });
    const offTyping = bus.on('typing', ({ from }) => {
      if (from !== peerIdRef.current) return;
      setPeerTyping(true);
      clearTimeout(typingHideTimer.current);
      typingHideTimer.current = setTimeout(() => setPeerTyping(false), 2800);
    });
    const offRemoved = bus.on('friend:removed', ({ userId }) => {
      if (userId === peerIdRef.current) {
        setError('This person is no longer in your friends list.');
        setFriend(null);
      }
    });
    return () => {
      offMessage();
      offStreak();
      offRead();
      offTyping();
      offRemoved();
      clearTimeout(typingHideTimer.current);
    };
  }, [bus, username]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, peerTyping, loading]);

  const feed = useMemo(() => {
    const out = [];
    let lastDay = null;
    for (const m of messages) {
      if (m.day !== lastDay) {
        out.push({ kind: 'day', key: `day-${m.day}`, label: formatDayLabel(m.createdAt) });
        lastDay = m.day;
      }
      out.push({ kind: 'msg', key: `m-${m.id}`, message: m });
    }
    return out;
  }, [messages]);

  function notifyTyping() {
    if (!bus || !friend || Date.now() - lastTypingSent.current < 1500) return;
    lastTypingSent.current = Date.now();
    bus.send({ type: 'typing', to: friend.id });
  }

  async function send(e) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending || !friend) return;
    setSending(true);
    setSendError('');
    try {
      const d = await api(`/messages/${encodeURIComponent(username)}`, { method: 'POST', body: { body } });
      setMessages((prev) => (prev.some((m) => m.id === d.message.id) ? prev.map((m) => (m.id === d.message.id ? { ...m, ...d.message } : m)) : [...prev, d.message]));
      setText('');
      setStreak(d.streak);
      onFriendStreak?.(friend.id, d.streak);
      if (d.counted) {
        setFlash(true);
        setTimeout(() => setFlash(false), 1800);
      }
      if (inputRef.current) {
        inputRef.current.style.height = 'auto';
        inputRef.current.focus();
      }
    } catch (err) {
      setSendError(err.message);
    } finally {
      setSending(false);
    }
  }

  function onInputChange(e) {
    setText(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    if (e.target.value.trim()) notifyTyping();
  }

  function pickEmoji(emoji) {
    setText((prev) => prev + emoji);
    inputRef.current?.focus();
  }

  const tier = tierFor(streak?.current || 0);
  const progress = progressToNext(streak?.current || 0);
  const nextInfo = progress.next ? milestoneInfo(progress.next) : null;

  return (
    <div className="chat-screen" role="dialog" aria-label="Chat">
      <header className="chat-header">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to chats">
          ←
        </button>
        {friend ? (
          <button type="button" className="chat-peer" onClick={() => onOpenProfile(friend.username)}>
            <Avatar user={friend} size={40} />
            <span className="chat-peer-text">
              <span className="chat-peer-name">{friend.displayName || friend.username}</span>
              <span className="chat-peer-status">
                {peerTyping ? 'typing…' : friend.online ? 'Online' : `@${friend.username}`}
              </span>
            </span>
          </button>
        ) : (
          <span className="chat-peer-name">@{username}</span>
        )}
        {streak && streak.current > 0 ? <StreakBadge streak={streak.current} size="md" label={false} pulse={flash} /> : null}
      </header>

      {streak ? (
        <div
          className={`streak-strip${streak.activeToday ? ' secured' : ''} effect-${tier.effect}`}
          style={{
            '--tier-a': tier.colors[0],
            '--tier-b': tier.colors[1],
            '--tier-glow': tier.glow,
            '--tier-text': tier.text,
          }}
        >
          <span className="streak-strip-main">
            <span
              className="tier-chip"
              style={{ background: `linear-gradient(135deg, ${tier.colors[0]}, ${tier.colors[1]})`, color: tier.text }}
            >
              {tier.name}
            </span>
            <span className="streak-strip-hint">{streakHint(streak)}</span>
          </span>
          <span className="streak-strip-meta">
            {nextInfo ? `Next: ${progress.next} · ${nextInfo.name}` : `Best: ${streak.best}`}
          </span>
          <span className="progress-track slim" aria-hidden="true">
            <span
              className="progress-fill"
              style={{
                width: `${Math.round(progress.ratio * 100)}%`,
                background: `linear-gradient(90deg, ${tier.colors[0]}, ${tier.colors[1]})`,
              }}
            />
          </span>
        </div>
      ) : null}

      <div className="chat-messages" ref={listRef}>
        {loading ? <Spinner label="Loading conversation…" /> : null}
        {error ? (
          <div className="chat-error">
            <span>{error}</span>
            {!friend ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={load}>
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {!loading && !error && messages.length === 0 ? (
          <div className="chat-empty">
            <Avatar user={friend} size={72} />
            <h3>Say hi to {friend?.displayName || friend?.username}</h3>
            <p>When you both send a message today, a new streak ignites 🔥</p>
          </div>
        ) : null}

        {feed.map((item) =>
          item.kind === 'day' ? (
            <div key={item.key} className="day-divider">
              <span>{item.label}</span>
            </div>
          ) : (
            <div key={item.key} className={`bubble-row ${item.message.mine ? 'mine' : 'theirs'}`}>
              {!item.message.mine && friend ? <Avatar user={friend} size={26} /> : null}
              <div className={`bubble${item.message.mine ? ' bubble-mine' : ''}`}>
                <span className="bubble-text">{item.message.body}</span>
                <span className="bubble-meta">
                  {formatClock(item.message.createdAt)}
                  {item.message.mine ? <span className="bubble-receipt">{item.message.read ? ' ✓✓' : ' ✓'}</span> : null}
                </span>
              </div>
            </div>
          ),
        )}

        {peerTyping ? (
          <div className="bubble-row theirs">
            <div className="bubble bubble-typing" aria-label="Friend is typing">
              <span />
              <span />
              <span />
            </div>
          </div>
        ) : null}
      </div>

      {sendError ? <div className="form-error chat-send-error">{sendError}</div> : null}

      {friend ? (
        <form className="chat-composer" onSubmit={send}>
          <button
            type="button"
            className="icon-btn emoji-toggle"
            onClick={() => setShowEmoji((v) => !v)}
            aria-label="Emojis"
          >
            😊
          </button>
          <textarea
            ref={inputRef}
            className="chat-input"
            value={text}
            onChange={onInputChange}
            placeholder={`Message ${friend.displayName || friend.username}…`}
            rows={1}
            maxLength={2000}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(e);
              }
            }}
          />
          <button type="submit" className="send-btn" disabled={sending || !text.trim()} aria-label="Send message">
            {sending ? '…' : '➤'}
          </button>
          {showEmoji ? <EmojiPicker onPick={pickEmoji} onClose={() => setShowEmoji(false)} /> : null}
        </form>
      ) : null}
    </div>
  );
}
