import { pairKey } from './db.js';
import { nowIso, today } from './clock.js';
import { applyActivity, effectiveStreak, MILESTONE_INFO, emptyStreakRow, streakView } from './streaks.js';

/**
 * Domain layer: users, friendships, messages, streaks.
 * Everything is synchronous over the in-process SQLite handle; the HTTP/WS
 * layers in app.js only translate to/from JSON and push realtime events.
 */

export function publicUser(row, online = false) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio || '',
    avatarEmoji: row.avatar_emoji,
    avatarColor: row.avatar_color,
    createdAt: row.created_at,
    online: !!online,
  };
}

export function createStore(db, { isOnline = () => false } = {}) {
  const getUserById = (id) => db.get('SELECT * FROM users WHERE id = ?', [id]);
  const getUserByUsername = (username) => db.get('SELECT * FROM users WHERE username = ?', [username]);

  const areFriends = (a, b) =>
    !!db.get('SELECT 1 AS ok FROM friendships WHERE user_id = ? AND friend_id = ?', [a, b]);

  function getStreakRow(pair) {
    return db.get('SELECT * FROM streaks WHERE pair_key = ?', [pair]);
  }

  function slots(pair, myId, otherId) {
    const [a, b] = pair.split(':').map(Number);
    return { mySlot: myId === a ? 'a' : 'b', theirSlot: myId === a ? 'b' : 'a', userA: a, userB: b };
  }

  function getStreakView(pair, myId, otherId) {
    const row = getStreakRow(pair);
    const { mySlot } = slots(pair, myId, otherId);
    return streakView(row, pair, today(), mySlot);
  }

  /** Ensure a streak row exists for a pair (called when a friendship forms). */
  function ensureStreakRow(pair, userA, userB) {
    if (getStreakRow(pair)) return;
    const row = emptyStreakRow(pair, userA, userB, today());
    db.run(
      `INSERT INTO streaks (pair_key, user_a, user_b, current_streak, best_streak, last_counted_day, last_a_day, last_b_day, started_day, updated_at)
       VALUES (?, ?, ?, 0, 0, NULL, NULL, NULL, NULL, ?)`,
      [row.pair_key, row.user_a, row.user_b, row.updated_at],
    );
  }

  function removeFriendship(myId, otherId) {
    db.tx(() => {
      db.run('DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)', [
        myId, otherId, otherId, myId,
      ]);
      db.run('DELETE FROM friend_requests WHERE (from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?)', [
        myId, otherId, otherId, myId,
      ]);
    });
  }

  function addFriendship(a, b) {
    const created = nowIso();
    db.tx(() => {
      db.run('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)', [a, b, created]);
      db.run('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)', [b, a, created]);
      ensureStreakRow(pairKey(a, b), Math.min(a, b), Math.max(a, b));
    });
  }

  /**
   * Record that `senderId` wrote to `recipientId` on `day`, then advance the
   * shared streak if both friends have written on that same day.
   */
  function recordActivity(senderId, recipientId, day) {
    const pair = pairKey(senderId, recipientId);
    const [a, b] = pair.split(':').map(Number);
    const slot = senderId === a ? 'a' : 'b';
    const current = getStreakRow(pair) || emptyStreakRow(pair, a, b, day);
    if (!getStreakRow(pair)) {
      ensureStreakRow(pair, a, b);
    }
    const result = applyActivity(current, { slot, day });
    db.run(
      `UPDATE streaks SET current_streak = ?, best_streak = ?, last_counted_day = ?, last_a_day = ?, last_b_day = ?, started_day = ?, updated_at = ? WHERE pair_key = ?`,
      [
        result.row.current_streak,
        result.row.best_streak,
        result.row.last_counted_day,
        result.row.last_a_day,
        result.row.last_b_day,
        result.row.started_day,
        result.row.updated_at,
        pair,
      ],
    );

    let milestone = null;
    if (result.counted && result.milestone) {
      const created = nowIso();
      const ins = db.run(
        `INSERT INTO streak_events (pair_key, user_a, user_b, value, day, created_at, seen_a, seen_b) VALUES (?, ?, ?, ?, ?, ?, 0, 0)`,
        [pair, a, b, result.milestone, day, created],
      );
      milestone = {
        id: ins.lastInsertRowid,
        pairKey: pair,
        value: result.milestone,
        day,
        info: MILESTONE_INFO[result.milestone] || { name: `${result.milestone} days`, emoji: '🔥' },
        createdAt: created,
      };
    }
    return { counted: !!result.counted, milestone, pair };
  }

  function unreadCount(myId, otherId) {
    const row = db.get(
      `SELECT COUNT(*) AS n FROM messages WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL`,
      [otherId, myId],
    );
    return Number(row ? row.n : 0);
  }

  function lastMessageBetween(a, b) {
    return db.get(
      `SELECT * FROM messages WHERE pair_key = ? ORDER BY id DESC LIMIT 1`,
      [pairKey(a, b)],
    );
  }

  function messageView(row, myId) {
    return {
      id: row.id,
      senderId: row.sender_id,
      recipientId: row.recipient_id,
      body: row.body,
      createdAt: row.created_at,
      day: row.day,
      read: !!row.read_at,
      mine: row.sender_id === myId,
    };
  }

  function friendViews(myId) {
    const rows = db.all(
      `SELECT u.* FROM friendships f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? ORDER BY u.username COLLATE NOCASE`,
      [myId],
    );
    return rows.map((u) => {
      const pair = pairKey(myId, u.id);
      const last = lastMessageBetween(myId, u.id);
      return {
        ...publicUser(u, isOnline(u.id)),
        streak: getStreakView(pair, myId, u.id),
        unread: unreadCount(myId, u.id),
        lastMessage: last ? messageView(last, myId) : null,
      };
    });
  }

  function conversationViews(myId) {
    const friends = friendViews(myId);
    return friends
      .filter((f) => f.lastMessage || f.streak.current > 0)
      .sort((a, b) => {
        const ta = a.lastMessage ? a.lastMessage.createdAt : '';
        const tb = b.lastMessage ? b.lastMessage.createdAt : '';
        if (ta === tb) return a.username.localeCompare(b.username);
        return tb.localeCompare(ta);
      });
  }

  function relationship(myId, otherId) {
    if (myId === otherId) return { state: 'self' };
    if (areFriends(myId, otherId)) return { state: 'friends' };
    const incoming = db.get(
      `SELECT * FROM friend_requests WHERE from_user = ? AND to_user = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`,
      [otherId, myId],
    );
    if (incoming) return { state: 'incoming', requestId: incoming.id };
    const outgoing = db.get(
      `SELECT * FROM friend_requests WHERE from_user = ? AND to_user = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`,
      [myId, otherId],
    );
    if (outgoing) return { state: 'outgoing', requestId: outgoing.id };
    return { state: 'none' };
  }

  function requestViews(userId) {
    const incoming = db.all(
      `SELECT r.*, u.username, u.display_name, u.avatar_emoji, u.avatar_color
         FROM friend_requests r JOIN users u ON u.id = r.from_user
        WHERE r.to_user = ? AND r.status = 'pending' ORDER BY r.id DESC`,
      [userId],
    ).map((r) => ({
      id: r.id,
      user: publicUser({ ...r, id: r.from_user, username: r.username, display_name: r.display_name }, isOnline(r.from_user)),
      createdAt: r.created_at,
    }));
    const outgoing = db.all(
      `SELECT r.*, u.username, u.display_name, u.avatar_emoji, u.avatar_color
         FROM friend_requests r JOIN users u ON u.id = r.to_user
        WHERE r.from_user = ? AND r.status = 'pending' ORDER BY r.id DESC`,
      [userId],
    ).map((r) => ({
      id: r.id,
      user: publicUser({ ...r, id: r.to_user, display_name: r.display_name }, isOnline(r.to_user)),
      createdAt: r.created_at,
    }));
    return { incoming, outgoing };
  }

  function streakCollection(myId) {
    const rows = db.all(
      `SELECT s.*, u.username, u.display_name, u.avatar_emoji, u.avatar_color
         FROM streaks s
         JOIN friendships f ON f.user_id = ? AND f.friend_id = CASE WHEN s.user_a = ? THEN s.user_b ELSE s.user_a END
         JOIN users u ON u.id = f.friend_id
        ORDER BY s.current_streak DESC`,
      [myId, myId],
    ).map((r) => {
      const view = getStreakView(r.pair_key, myId, r.user_a === myId ? r.user_b : r.user_a);
      const other = getUserById(r.user_a === myId ? r.user_b : r.user_a);
      return {
        friend: publicUser(other, isOnline(other.id)),
        streak: view,
      };
    });
    return rows;
  }

  function pendingMilestoneEvents(myId) {
    const rows = db.all(
      `SELECT * FROM streak_events WHERE (user_a = ? AND seen_a = 0) OR (user_b = ? AND seen_b = 0) ORDER BY id ASC`,
      [myId, myId],
    );
    return rows.map((e) => {
      const peerId = e.user_a === myId ? e.user_b : e.user_a;
      const peer = getUserById(peerId);
      return {
        id: e.id,
        pairKey: e.pair_key,
        value: e.value,
        day: e.day,
        createdAt: e.created_at,
        info: MILESTONE_INFO[e.value] || { name: `${e.value} days`, emoji: '🔥' },
        peer: publicUser(peer, isOnline(peerId)),
      };
    });
  }

  function markEventsSeen(myId) {
    db.tx(() => {
      db.run('UPDATE streak_events SET seen_a = 1 WHERE user_a = ? AND seen_a = 0', [myId]);
      db.run('UPDATE streak_events SET seen_b = 1 WHERE user_b = ? AND seen_b = 0', [myId]);
    });
  }

  function markStreakSeenByMilestoneId(myId, eventId) {
    const row = db.get('SELECT * FROM streak_events WHERE id = ?', [eventId]);
    if (!row) return;
    if (row.user_a === myId) db.run('UPDATE streak_events SET seen_a = 1 WHERE id = ?', [eventId]);
    else if (row.user_b === myId) db.run('UPDATE streak_events SET seen_b = 1 WHERE id = ?', [eventId]);
  }

  function searchUsers(myId, q) {
    const query = String(q || '').trim().replace(/^@/, '').toLowerCase();
    if (!query) return [];
    const rows = db.all(
      `SELECT * FROM users WHERE username LIKE ? ESCAPE '\\' OR lower(display_name) LIKE ? ESCAPE '\\' ORDER BY username COLLATE NOCASE LIMIT 24`,
      [`${escapeLike(query)}%`, `%${escapeLike(query)}%`],
    );
    return rows
      .filter((u) => u.id !== myId)
      .map((u) => ({
        ...publicUser(u, isOnline(u.id)),
        relationship: relationship(myId, u.id),
      }));
  }

  return {
    db,
    getUserById,
    getUserByUsername,
    areFriends,
    getStreakRow,
    getStreakView,
    ensureStreakRow,
    addFriendship,
    removeFriendship,
    recordActivity,
    unreadCount,
    lastMessageBetween,
    messageView,
    friendViews,
    conversationViews,
    relationship,
    requestViews,
    streakCollection,
    pendingMilestoneEvents,
    markEventsSeen,
    markStreakSeenByMilestoneId,
    searchUsers,
    effectiveStreakToday: (pair) => effectiveStreak(getStreakRow(pair), today()),
  };
}

function escapeLike(str) {
  return str.replace(/[\\%_]/g, (c) => `\\${c}`);
}
