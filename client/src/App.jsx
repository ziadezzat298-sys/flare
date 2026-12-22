import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { createSocket } from './socket.js';
import Auth from './pages/Auth.jsx';
import Chats from './pages/Chats.jsx';
import Chat from './pages/Chat.jsx';
import Friends from './pages/Friends.jsx';
import AddFriends from './pages/AddFriends.jsx';
import Streaks from './pages/Streaks.jsx';
import Profile, { UserProfile } from './pages/Profile.jsx';
import Settings from './pages/Settings.jsx';
import { MilestoneCelebration, Spinner, ToastStack } from './components/ui.jsx';
import { milestoneInfo } from './lib/streaks.js';

const TABS = [
  { id: 'chats', label: 'Chats', icon: '💬' },
  { id: 'friends', label: 'Friends', icon: '🫂' },
  { id: 'add', label: 'Add', icon: '＋' },
  { id: 'streaks', label: 'Streaks', icon: '🔥' },
  { id: 'profile', label: 'Profile', icon: '👤' },
];

export default function App() {
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState('chats');
  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState({ incoming: [], outgoing: [] });
  const [streaks, setStreaks] = useState([]);
  const [openChatUser, setOpenChatUser] = useState(null);
  const [profileUser, setProfileUser] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [celebrate, setCelebrate] = useState(null);
  const [socketStatus, setSocketStatus] = useState('connecting');
  const [pulseId, setPulseId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const busRef = useRef(null);
  const openChatRef = useRef(null);
  const friendsRef = useRef([]);
  const celebrateQueue = useRef([]);
  const toastSeq = useRef(0);
  const pulseTimer = useRef(null);

  useEffect(() => {
    openChatRef.current = openChatUser;
  }, [openChatUser]);

  useEffect(() => {
    friendsRef.current = friends;
  }, [friends]);

  const toast = useCallback((text, kind = 'info', icon = '💬') => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev.slice(-3), { id, text, kind, icon }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4600);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pulseFriend = useCallback((friendId) => {
    setPulseId(friendId);
    clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setPulseId(null), 1700);
  }, []);

  const enqueueCelebration = useCallback((event) => {
    celebrateQueue.current.push(event);
    setCelebrate((current) => current || celebrateQueue.current.shift() || null);
  }, []);

  const closeCelebration = useCallback(() => {
    setCelebrate(celebrateQueue.current.shift() || null);
  }, []);

  const refreshFriends = useCallback(async () => {
    const data = await api('/friends');
    setFriends(data.friends);
    setRequests(data.requests);
    return data;
  }, []);

  const refreshStreaks = useCallback(async (showPending = false) => {
    const data = await api('/streaks');
    setStreaks(data.streaks);
    if (showPending && data.events?.length) {
      for (const ev of data.events) {
        api(`/streaks/events/${ev.id}/seen`, { method: 'POST' }).catch(() => {});
        enqueueCelebration({ value: ev.value, info: ev.info, peer: ev.peer });
      }
    }
    return data;
  }, [enqueueCelebration]);

  const refreshAll = useCallback(async (showPending = false) => {
    const [friendsData, streaksData] = await Promise.all([api('/friends'), api('/streaks')]);
    setFriends(friendsData.friends);
    setRequests(friendsData.requests);
    setStreaks(streaksData.streaks);
    if (showPending && streaksData.events?.length) {
      for (const ev of streaksData.events) {
        api(`/streaks/events/${ev.id}/seen`, { method: 'POST' }).catch(() => {});
        enqueueCelebration({ value: ev.value, info: ev.info, peer: ev.peer });
      }
    }
  }, [enqueueCelebration]);

  const resetSession = useCallback(() => {
    busRef.current?.close();
    busRef.current = null;
    setMe(null);
    setFriends([]);
    setRequests({ incoming: [], outgoing: [] });
    setStreaks([]);
    setOpenChatUser(null);
    setProfileUser(null);
    setCelebrate(null);
    celebrateQueue.current = [];
    setTab('chats');
  }, []);

  // Initial session check.
  useEffect(() => {
    let cancelled = false;
    api('/auth/me')
      .then(async (d) => {
        if (cancelled) return;
        setMe(d.user);
        try {
          await refreshAll(true);
        } catch {
          /* list load can retry on realtime ready */
        }
      })
      .catch(() => {
        /* not signed in */
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshAll]);

  // Realtime wiring for a signed-in session.
  useEffect(() => {
    if (!me) return undefined;
    const bus = createSocket({ onStatus: setSocketStatus });
    busRef.current = bus;
    const offs = [];

    offs.push(
      bus.on('ready', () => {
        refreshAll().catch((err) => {
          if (err.status === 401) resetSession();
        });
      }),
    );

    offs.push(
      bus.on('message:new', ({ message, peer }) => {
        const isIncoming = !message.mine;
        const active = openChatRef.current === peer.username;
        if (isIncoming && active) {
          api(`/messages/${encodeURIComponent(peer.username)}/read`, { method: 'POST' }).catch(() => {});
        }
        setFriends((prev) => {
          if (!prev.some((f) => f.id === peer.id)) {
            refreshFriends().catch(() => {});
            return prev;
          }
          return prev.map((f) => {
            if (f.id !== peer.id) return f;
            const prevAt = f.lastMessage?.createdAt || '';
            const newest = !prevAt || message.createdAt >= prevAt;
            return {
              ...f,
              unread: isIncoming && !active ? f.unread + 1 : f.unread,
              lastMessage: newest ? message : f.lastMessage,
            };
          });
        });
        if (isIncoming && !active) {
          const name = peer.displayName || peer.username;
          const body = message.body.length > 64 ? `${message.body.slice(0, 64)}…` : message.body;
          toast(`${name}: ${body}`, 'message', '💬');
        }
      }),
    );

    offs.push(
      bus.on('streak:update', ({ peer, streak, counted }) => {
        setFriends((prev) => prev.map((f) => (f.id === peer.id ? { ...f, streak } : f)));
        setStreaks((prev) => prev.map((s) => (s.friend.id === peer.id ? { ...s, streak } : s)));
        if (counted) {
          pulseFriend(peer.id);
          toast(`Streak with ${peer.displayName || peer.username} is now ${streak.current} day${streak.current === 1 ? '' : 's'} 🔥`, 'streak', '🔥');
        }
      }),
    );

    offs.push(
      bus.on('streak:milestone', ({ peer, milestone }) => {
        const info = milestoneInfo(milestone);
        enqueueCelebration({ value: milestone, info, peer });
        toast(`${milestone}-day milestone: ${info.name}!`, 'streak', info.emoji);
      }),
    );

    offs.push(
      bus.on('message:read', ({ by }) => {
        setFriends((prev) =>
          prev.map((f) =>
            f.id === by && f.lastMessage?.mine ? { ...f, lastMessage: { ...f.lastMessage, read: true } } : f,
          ),
        );
      }),
    );

    offs.push(
      bus.on('presence', ({ userId, online }) => {
        setFriends((prev) => prev.map((f) => (f.id === userId ? { ...f, online } : f)));
      }),
    );

    offs.push(
      bus.on('friend:request', ({ from }) => {
        refreshFriends().catch(() => {});
        toast(`${from.displayName || from.username} sent you a friend request`, 'friend', '🫂');
      }),
    );

    offs.push(
      bus.on('friend:accepted', ({ peer }) => {
        refreshAll().catch(() => {});
        toast(`You and ${peer.displayName || peer.username} are now friends — say hi!`, 'friend', '🎉');
      }),
    );

    offs.push(
      bus.on('friend:removed', ({ userId }) => {
        const known = friendsRef.current.find((f) => f.id === userId);
        if (known && openChatRef.current === known.username) setOpenChatUser(null);
        refreshAll().catch(() => {});
        toast('A friend was removed from your list', 'info', '👋');
      }),
    );

    const statusTimer = setInterval(() => {
      if (busRef.current && busRef.current.status?.() === 'disconnected' && openChatRef.current) {
        // Chat stays usable: REST still works if the socket is down.
      }
    }, 15000);

    return () => {
      clearInterval(statusTimer);
      offs.forEach((off) => off());
      bus.close();
      if (busRef.current === bus) busRef.current = null;
    };
  }, [me, refreshAll, refreshFriends, enqueueCelebration, pulseFriend, resetSession, toast]);

  const conversations = useMemo(() => {
    return friends
      .filter((f) => f.lastMessage || f.streak?.current > 0 || f.unread > 0)
      .sort((a, b) => {
        const ta = a.lastMessage?.createdAt || '';
        const tb = b.lastMessage?.createdAt || '';
        if (ta === tb) return a.username.localeCompare(b.username);
        return tb.localeCompare(ta);
      });
  }, [friends]);

  const stats = useMemo(() => ({
    friends: friends.length,
    activeStreaks: streaks.filter((s) => s.streak.current > 0).length,
    bestStreak: streaks.reduce((max, s) => Math.max(max, s.streak.best), 0),
  }), [friends, streaks]);

  const unreadTotal = useMemo(() => friends.reduce((sum, f) => sum + (f.unread || 0), 0), [friends]);
  const requestCount = requests.incoming.length;
  const badgeTotal = unreadTotal + requestCount;

  async function handleAuthed(user) {
    setMe(user);
    setBooting(false);
    try {
      await refreshAll(true);
    } catch {
      /* realtime ready will retry */
    }
  }

  async function handleLogout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      /* clear local session anyway */
    }
    resetSession();
  }

  const openChat = useCallback((username) => {
    setOpenChatUser(username);
    setProfileUser(null);
    setFriends((prev) => prev.map((f) => (f.username === username ? { ...f, unread: 0 } : f)));
  }, []);

  const openProfile = useCallback((username) => {
    setProfileUser(username);
  }, []);

  const updateFriendStreak = useCallback((friendId, nextStreak) => {
    setFriends((prev) => prev.map((f) => (f.id === friendId ? { ...f, streak: nextStreak } : f)));
    setStreaks((prev) => prev.map((s) => (s.friend.id === friendId ? { ...s, streak: nextStreak } : s)));
  }, []);

  async function acceptRequest(id) {
    setBusyId(id);
    try {
      await api(`/friends/requests/${id}/accept`, { method: 'POST' });
      toast('Friend added — you can start chatting now', 'friend', '🫂');
      await refreshAll();
    } catch (err) {
      toast(err.message, 'error', '⚠️');
    } finally {
      setBusyId(null);
    }
  }

  async function rejectRequest(id) {
    setBusyId(id);
    try {
      await api(`/friends/requests/${id}/reject`, { method: 'POST' });
      await refreshFriends();
    } catch (err) {
      toast(err.message, 'error', '⚠️');
    } finally {
      setBusyId(null);
    }
  }

  async function removeFriend(username) {
    const target = friendsRef.current.find((f) => f.username === username);
    setBusyId(target ? `remove-${target.id}` : null);
    try {
      await api(`/friends/${encodeURIComponent(username)}`, { method: 'DELETE' });
      if (openChatRef.current === username) setOpenChatUser(null);
      toast(`Removed @${username}`, 'info', '👋');
      await refreshAll();
    } catch (err) {
      toast(err.message, 'error', '⚠️');
    } finally {
      setBusyId(null);
    }
  }

  if (booting) {
    return (
      <div className="boot-splash">
        <span className="brand-flame">🔥</span>
        <span className="brand-name">Flare</span>
        <Spinner label="Warming up…" />
      </div>
    );
  }

  if (!me) {
    return (
      <div className="app-root">
        <Auth onAuthed={handleAuthed} />
      </div>
    );
  }

  const activeTab = tab === 'settings' ? 'profile' : tab;

  return (
    <div className="app-root">
      <div className="app-shell">
        <header className="app-header">
          <div className="app-brand">
            <span className="brand-flame">🔥</span>
            <span className="brand-name">Flare</span>
          </div>
          <div className="app-header-right">
            <span className={`connection-pill ${socketStatus}`} title="Realtime connection">
              <span className="connection-dot" />
              {socketStatus === 'connected' ? 'Live' : socketStatus === 'connecting' ? 'Connecting' : 'Offline'}
            </span>
            <button
              type="button"
              className={`icon-btn${tab === 'settings' ? ' active' : ''}`}
              onClick={() => setTab('settings')}
              aria-label="Settings"
            >
              ⚙️
            </button>
          </div>
        </header>

        <main className="app-main">
          {tab === 'chats' ? (
            <Chats conversations={conversations} onOpenChat={openChat} onGoAddFriends={() => setTab('add')} pulseId={pulseId} />
          ) : null}

          {tab === 'friends' ? (
            <Friends
              friends={friends}
              requests={requests}
              onAccept={acceptRequest}
              onReject={rejectRequest}
              onOpenChat={openChat}
              onOpenProfile={openProfile}
              onRemove={removeFriend}
              onGoAddFriends={() => setTab('add')}
              busyId={busyId}
            />
          ) : null}

          {tab === 'add' ? (
            <AddFriends
              me={me}
              onRequestSent={() => refreshFriends().catch(() => {})}
              onOpenProfile={openProfile}
            />
          ) : null}

          {tab === 'streaks' ? (
            <Streaks streaks={streaks} onOpenChat={openChat} onGoAddFriends={() => setTab('add')} />
          ) : null}

          {tab === 'profile' ? (
            <Profile
              me={me}
              stats={stats}
              onSaved={(user) => setMe(user)}
              onOpenSettings={() => setTab('settings')}
              onOpenFriends={() => setTab('friends')}
              onOpenStreaks={() => setTab('streaks')}
            />
          ) : null}

          {tab === 'settings' ? (
            <Settings
              me={me}
              onSaved={(user) => setMe(user)}
              onLogout={handleLogout}
            />
          ) : null}
        </main>

        <nav className="tabbar" aria-label="Main navigation">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`tab-btn${activeTab === item.id ? ' active' : ''}`}
              onClick={() => setTab(item.id)}
              aria-current={activeTab === item.id ? 'page' : undefined}
            >
              <span className="tab-icon" aria-hidden="true">
                {item.icon}
                {item.id === 'chats' && unreadTotal > 0 ? <span className="tab-badge">{unreadTotal > 99 ? '99+' : unreadTotal}</span> : null}
                {item.id === 'friends' && requestCount > 0 ? <span className="tab-badge">{requestCount}</span> : null}
              </span>
              <span className="tab-label">{item.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {openChatUser ? (
        <Chat
          key={openChatUser}
          username={openChatUser}
          me={me}
          bus={busRef.current}
          onBack={() => setOpenChatUser(null)}
          onOpenProfile={openProfile}
          onFriendStreak={updateFriendStreak}
        />
      ) : null}

      {profileUser ? (
        <UserProfile
          key={profileUser}
          username={profileUser}
          selfId={me.id}
          onBack={() => setProfileUser(null)}
          onOpenChat={openChat}
          onChanged={() => {
            refreshFriends().catch(() => {});
            refreshStreaks().catch(() => {});
          }}
        />
      ) : null}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      <MilestoneCelebration event={celebrate} onClose={closeCelebration} />
    </div>
  );
}
