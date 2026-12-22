import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { openDatabase, pairKey } from './db.js';
import { nowIso, today } from './clock.js';
import {
  SESSION_COOKIE,
  SESSION_TTL_DAYS,
  createSessionToken,
  hashPassword,
  parseCookies,
  validatePassword,
  validateUsername,
  verifyPassword,
} from './auth.js';
import { createStore, publicUser } from './chat.js';
import { createRealtime } from './realtime.js';

const ALLOWED_EMOJIS = ['🦊', '🐼', '🐸', '🐙', '🦄', '🐯', '🦁', '🐨', '🐧', '🦋', '🌙', '⭐', '🔥', '💜', '💙', '🌵', '🍀', '🎧', '🚀', '🍕'];
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clean(text, max) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Simple in-memory rate limiter for authentication endpoints. */
function createRateLimiter({ windowMs, max }) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}

export async function createApp({ dbPath, distDir }) {
  const db = await openDatabase(dbPath);
  let realtime = null;
  const store = createStore(db, { isOnline: (id) => (realtime ? realtime.isOnline(id) : false) });
  const server = http.createServer();
  realtime = createRealtime({ server, db, store, nowIso });

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ws: wss:; font-src 'self' data:; base-uri 'self'; form-action 'self'",
    );
    next();
  });

  // ---------- sessions ----------
  const authLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 40 });

  function setSessionCookie(req, res, token) {
    const parts = [
      `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
      'HttpOnly',
      'Path=/',
      'SameSite=Lax',
      `Max-Age=${SESSION_TTL_DAYS * 24 * 60 * 60}`,
    ];
    if (req.secure) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  function clearSessionCookie(req, res) {
    const parts = [`${SESSION_COOKIE}=`, 'HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=0'];
    if (req.secure) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  function startSession(req, res, userId) {
    const token = createSessionToken();
    const created = nowIso();
    const expires = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
    db.run('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [token, userId, created, expires]);
    setSessionCookie(req, res, token);
  }

  app.use((req, _res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (token) {
      const session = db.get('SELECT * FROM sessions WHERE token = ? AND expires_at > ?', [token, nowIso()]);
      if (session) {
        const user = store.getUserById(session.user_id);
        if (user) {
          req.user = user;
          req.sessionToken = token;
        }
      }
    }
    next();
  });

  const requireAuth = (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: 'You need to sign in to continue.' });
      return;
    }
    next();
  };

  const api = express.Router();
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // ---------- auth ----------
  api.post('/auth/register', (req, res) => {
    if (!authLimiter(`register:${req.ip}`)) {
      res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
      return;
    }
    const usernameCheck = validateUsername(req.body?.username);
    if (!usernameCheck.ok) {
      res.status(400).json({ error: usernameCheck.error });
      return;
    }
    const passwordCheck = validatePassword(req.body?.password);
    if (!passwordCheck.ok) {
      res.status(400).json({ error: passwordCheck.error });
      return;
    }
    if (store.getUserByUsername(usernameCheck.username)) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }
    const displayName = clean(req.body?.displayName, 40) || usernameCheck.username;
    const avatarEmoji = ALLOWED_EMOJIS.includes(req.body?.avatarEmoji) ? req.body.avatarEmoji : ALLOWED_EMOJIS[Math.floor(Math.random() * 6)];
    const avatarColor = COLOR_RE.test(req.body?.avatarColor || '') ? req.body.avatarColor : '#ff8a3d';
    const created = nowIso();
    let userId;
    try {
      const result = db.run(
        `INSERT INTO users (username, password_hash, display_name, bio, avatar_emoji, avatar_color, created_at) VALUES (?, ?, ?, '', ?, ?, ?)`,
        [usernameCheck.username, hashPassword(passwordCheck.password), displayName, avatarEmoji, avatarColor, created],
      );
      userId = result.lastInsertRowid;
    } catch (err) {
      if (String(err?.message || '').includes('UNIQUE')) {
        res.status(409).json({ error: 'That username is already taken.' });
        return;
      }
      throw err;
    }
    startSession(req, res, userId);
    res.status(201).json({ user: publicUser(store.getUserById(userId), true) });
  });

  api.post('/auth/login', (req, res) => {
    if (!authLimiter(`login:${req.ip}`)) {
      res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
      return;
    }
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const user = username ? store.getUserByUsername(username) : null;
    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Wrong username or password.' });
      return;
    }
    startSession(req, res, user.id);
    res.json({ user: publicUser(user, true) });
  });

  api.post('/auth/logout', (req, res) => {
    if (req.sessionToken) db.run('DELETE FROM sessions WHERE token = ?', [req.sessionToken]);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  api.get('/auth/me', requireAuth, (req, res) => {
    res.json({
      user: publicUser(req.user, true),
      today: today(),
      serverTime: nowIso(),
    });
  });

  api.patch('/auth/me', requireAuth, (req, res) => {
    const displayName = clean(req.body?.displayName, 40) || req.user.display_name;
    const bio = clean(req.body?.bio, 140);
    const avatarEmoji = ALLOWED_EMOJIS.includes(req.body?.avatarEmoji) ? req.body.avatarEmoji : req.user.avatar_emoji;
    const avatarColor = COLOR_RE.test(req.body?.avatarColor || '') ? req.body.avatarColor : req.user.avatar_color;
    db.run('UPDATE users SET display_name = ?, bio = ?, avatar_emoji = ?, avatar_color = ? WHERE id = ?', [
      displayName, bio, avatarEmoji, avatarColor, req.user.id,
    ]);
    res.json({ user: publicUser(store.getUserById(req.user.id), true) });
  });

  api.post('/auth/password', requireAuth, (req, res) => {
    const current = String(req.body?.currentPassword || '');
    if (!verifyPassword(current, req.user.password_hash)) {
      res.status(403).json({ error: 'Your current password is incorrect.' });
      return;
    }
    const next = validatePassword(req.body?.newPassword);
    if (!next.ok) {
      res.status(400).json({ error: next.error });
      return;
    }
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword(next.password), req.user.id]);
    db.run('DELETE FROM sessions WHERE user_id = ? AND token != ?', [req.user.id, req.sessionToken]);
    res.json({ ok: true });
  });

  // ---------- users & friends ----------
  api.get('/users/search', requireAuth, (req, res) => {
    res.json({ users: store.searchUsers(req.user.id, req.query.q) });
  });

  api.get('/friends', requireAuth, (req, res) => {
    res.json({
      friends: store.friendViews(req.user.id),
      requests: store.requestViews(req.user.id),
    });
  });

  api.get('/friends/:username', requireAuth, (req, res) => {
    const other = store.getUserByUsername(req.params.username);
    if (!other) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const pair = pairKey(req.user.id, other.id);
    const rel = store.relationship(req.user.id, other.id);
    res.json({
      user: publicUser(other, realtime.isOnline(other.id)),
      relationship: rel,
      streak: rel.state === 'friends' ? store.getStreakView(pair, req.user.id, other.id) : null,
      unread: rel.state === 'friends' ? store.unreadCount(req.user.id, other.id) : 0,
    });
  });

  api.post('/friends/requests', requireAuth, (req, res) => {
    const username = String(req.body?.username || '').trim().replace(/^@/, '');
    const target = username ? store.getUserByUsername(username) : null;
    if (!target) {
      res.status(404).json({ error: 'No account with that username.' });
      return;
    }
    if (target.id === req.user.id) {
      res.status(400).json({ error: 'You cannot add yourself.' });
      return;
    }
    const rel = store.relationship(req.user.id, target.id);
    if (rel.state === 'friends') {
      res.status(409).json({ error: 'You are already friends.' });
      return;
    }
    if (rel.state === 'outgoing') {
      res.status(409).json({ error: 'Request already sent.' });
      return;
    }
    if (rel.state === 'incoming') {
      // They already asked us: accept their request immediately.
      const created = nowIso();
      db.tx(() => {
        db.run(`UPDATE friend_requests SET status = 'accepted', responded_at = ? WHERE id = ?`, [created, rel.requestId]);
        store.addFriendship(req.user.id, target.id);
      });
      const pair = pairKey(req.user.id, target.id);
      realtime.sendTo(target.id, { type: 'friend:accepted', peer: publicUser(req.user, true), streak: store.getStreakView(pair, target.id, req.user.id) });
      realtime.sendTo(req.user.id, { type: 'friend:accepted', peer: publicUser(target, true), streak: store.getStreakView(pair, req.user.id, target.id) });
      res.json({ status: 'accepted' });
      return;
    }
    const ins = db.run(`INSERT INTO friend_requests (from_user, to_user, status, created_at) VALUES (?, ?, 'pending', ?)`, [
      req.user.id, target.id, nowIso(),
    ]);
    realtime.sendTo(target.id, { type: 'friend:request', from: publicUser(req.user, true), requestId: ins.lastInsertRowid });
    res.status(201).json({ status: 'pending', requestId: ins.lastInsertRowid });
  });

  function respondToRequest(req, res, accept) {
    const request = db.get('SELECT * FROM friend_requests WHERE id = ?', [Number(req.params.id)]);
    if (!request || request.status !== 'pending') {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }
    if (request.to_user !== req.user.id) {
      res.status(403).json({ error: 'That request is not yours to answer.' });
      return;
    }
    const from = store.getUserById(request.from_user);
    const responded = nowIso();
    if (accept) {
      db.tx(() => {
        db.run(`UPDATE friend_requests SET status = 'accepted', responded_at = ? WHERE id = ?`, [responded, request.id]);
        store.addFriendship(req.user.id, from.id);
      });
      const pair = pairKey(req.user.id, from.id);
      realtime.sendTo(from.id, { type: 'friend:accepted', peer: publicUser(req.user, true), streak: store.getStreakView(pair, from.id, req.user.id) });
      realtime.sendTo(req.user.id, { type: 'friend:accepted', peer: publicUser(from, realtime.isOnline(from.id)), streak: store.getStreakView(pair, req.user.id, from.id) });
      res.json({ status: 'accepted' });
      return;
    }
    db.run(`UPDATE friend_requests SET status = 'rejected', responded_at = ? WHERE id = ?`, [responded, request.id]);
    res.json({ status: 'rejected' });
  }

  api.post('/friends/requests/:id/accept', requireAuth, (req, res) => respondToRequest(req, res, true));
  api.post('/friends/requests/:id/reject', requireAuth, (req, res) => respondToRequest(req, res, false));

  api.delete('/friends/:username', requireAuth, (req, res) => {
    const other = store.getUserByUsername(req.params.username);
    if (!other || !store.areFriends(req.user.id, other.id)) {
      res.status(404).json({ error: 'Friend not found.' });
      return;
    }
    store.removeFriendship(req.user.id, other.id);
    realtime.sendTo(other.id, { type: 'friend:removed', userId: req.user.id });
    realtime.sendTo(req.user.id, { type: 'friend:removed', userId: other.id });
    res.json({ ok: true });
  });

  // ---------- conversations & messages ----------
  api.get('/conversations', requireAuth, (req, res) => {
    res.json({ conversations: store.conversationViews(req.user.id), today: today() });
  });

  function requireFriend(req, res) {
    const other = store.getUserByUsername(req.params.username);
    if (!other) {
      res.status(404).json({ error: 'User not found.' });
      return null;
    }
    if (!store.areFriends(req.user.id, other.id)) {
      res.status(403).json({ error: 'You can only chat with friends.' });
      return null;
    }
    return other;
  }

  api.get('/messages/:username', requireAuth, (req, res) => {
    const other = requireFriend(req, res);
    if (!other) return;
    const pair = pairKey(req.user.id, other.id);
    const rows = db.all('SELECT * FROM messages WHERE pair_key = ? ORDER BY id ASC LIMIT 500', [pair]);
    res.json({
      friend: publicUser(other, realtime.isOnline(other.id)),
      streak: store.getStreakView(pair, req.user.id, other.id),
      messages: rows.map((r) => store.messageView(r, req.user.id)),
      today: today(),
    });
  });

  function deliverMessage(sender, recipient, body, res) {
    const trimmed = String(body ?? '').trim();
    if (!trimmed) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }
    if (trimmed.length > 2000) {
      res.status(400).json({ error: 'Message is too long (max 2000 characters).' });
      return;
    }
    const pair = pairKey(sender.id, recipient.id);
    const day = today();
    const created = nowIso();
    const ins = db.run(
      `INSERT INTO messages (pair_key, sender_id, recipient_id, body, created_at, day, read_at) VALUES (?, ?, ?, ?, ?, ?, NULL)`,
      [pair, sender.id, recipient.id, trimmed, created, day],
    );
    const row = db.get('SELECT * FROM messages WHERE id = ?', [ins.lastInsertRowid]);

    const activity = store.recordActivity(sender.id, recipient.id, day);

    const senderView = store.messageView(row, sender.id);
    const recipientView = store.messageView(row, recipient.id);

    realtime.sendTo(recipient.id, {
      type: 'message:new',
      message: recipientView,
      peer: publicUser(sender, true),
    });
    // Sender gets the message too, for multi-device sync (WebSocket and SSE tabs).
    realtime.sendTo(sender.id, {
      type: 'message:new',
      message: senderView,
      peer: publicUser(recipient, realtime.isOnline(recipient.id)),
      self: true,
    });

    const streakSender = store.getStreakView(pair, sender.id, recipient.id);
    const streakRecipient = store.getStreakView(pair, recipient.id, sender.id);
    realtime.sendTo(sender.id, {
      type: 'streak:update',
      pairKey: pair,
      peer: publicUser(recipient, realtime.isOnline(recipient.id)),
      streak: streakSender,
      counted: activity.counted,
    });
    realtime.sendTo(recipient.id, {
      type: 'streak:update',
      pairKey: pair,
      peer: publicUser(sender, true),
      streak: streakRecipient,
      counted: activity.counted,
    });
    if (activity.milestone) {
      realtime.sendTo(sender.id, {
        type: 'streak:milestone',
        peer: publicUser(recipient, realtime.isOnline(recipient.id)),
        milestone: activity.milestone,
        streak: { current: streakSender.current, best: streakSender.best },
      });
      realtime.sendTo(recipient.id, {
        type: 'streak:milestone',
        peer: publicUser(sender, true),
        milestone: activity.milestone,
        streak: { current: streakRecipient.current, best: streakRecipient.best },
      });
    }

    res.status(201).json({
      message: senderView,
      streak: streakSender,
      counted: activity.counted,
      milestone: activity.milestone,
    });
  }

  api.post('/messages/:username', requireAuth, (req, res) => {
    const other = requireFriend(req, res);
    if (!other) return;
    deliverMessage(req.user, other, req.body?.body, res);
  });

  api.post('/messages/:username/read', requireAuth, (req, res) => {
    const other = requireFriend(req, res);
    if (!other) return;
    const readAt = nowIso();
    const result = db.run(
      'UPDATE messages SET read_at = ? WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL',
      [readAt, other.id, req.user.id],
    );
    if (result.changes > 0) {
      realtime.sendTo(other.id, { type: 'message:read', by: req.user.id, at: readAt });
    }
    res.json({ ok: true, marked: result.changes });
  });

  // ---------- streaks ----------
  api.get('/streaks', requireAuth, (req, res) => {
    res.json({
      streaks: store.streakCollection(req.user.id),
      events: store.pendingMilestoneEvents(req.user.id),
      today: today(),
    });
  });

  api.post('/streaks/events/:id/seen', requireAuth, (req, res) => {
    store.markStreakSeenByMilestoneId(req.user.id, Number(req.params.id));
    res.json({ ok: true });
  });

  api.post('/streaks/events/seen-all', requireAuth, (req, res) => {
    store.markEventsSeen(req.user.id);
    res.json({ ok: true });
  });

  // ---------- realtime transports ----------
  // Server-Sent Events fallback for proxies that do not forward WebSocket upgrades.
  api.get('/events', requireAuth, (req, res) => {
    realtime.addStream(req.user.id, req, res);
  });

  // Typing indicator relay used by clients connected over SSE.
  api.post('/typing', requireAuth, (req, res) => {
    const target = Number(req.body?.to);
    if (Number.isInteger(target) && store.areFriends(req.user.id, target)) {
      realtime.sendTo(target, { type: 'typing', from: req.user.id });
    }
    res.json({ ok: true });
  });

  app.use('/api', api);

  api.use((req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    console.error('[flare] request failed:', err?.message || err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Something went wrong on our side.' });
  });

  // Serve the built client (SPA fallback to index.html).
  const clientDir = distDir || path.resolve(process.cwd(), 'dist');
  const indexFile = path.join(clientDir, 'index.html');
  if (fs.existsSync(clientDir)) {
    app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
  }
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path === '/ws') return next();
    if (!fs.existsSync(indexFile)) {
      res
        .status(503)
        .type('text/plain')
        .send('Flare client bundle is not built yet. Run "npm run build" first.');
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });

  server.on('request', app);

  return {
    app,
    server,
    db,
    store,
    realtime,
    close: () => {
      realtime.close();
      server.closeAllConnections?.();
      server.close();
      db.close();
    },
  };
}
