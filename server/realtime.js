import { WebSocketServer } from 'ws';
import { parseCookies, SESSION_COOKIE } from './auth.js';

/**
 * Realtime hub: each authenticated user can hold several sockets (one per tab
 * or device). Events are JSON objects with a `type` field.
 */
export function createRealtime({ server, db, store, nowIso }) {
  const wss = new WebSocketServer({ noServer: true });
  const sockets = new Map(); // userId -> Set<ws>
  let closed = false;

  function isOnline(userId) {
    const set = sockets.get(userId);
    return !!set && set.size > 0;
  }

  function sendTo(userId, payload) {
    const set = sockets.get(userId);
    if (!set) return;
    const data = JSON.stringify(payload);
    for (const ws of set) {
      if (ws.readyState === 1) ws.send(data);
    }
  }

  function friendIdsOf(userId) {
    return db.all('SELECT friend_id FROM friendships WHERE user_id = ?', [userId]).map((r) => r.friend_id);
  }

  function broadcastPresence(userId, online) {
    for (const friendId of friendIdsOf(userId)) {
      sendTo(friendId, { type: 'presence', userId, online });
    }
  }

  function createWsHandler() {
    return (ws, userId) => {
      if (!sockets.has(userId)) sockets.set(userId, new Set());
      const set = sockets.get(userId);
      const firstConnection = set.size === 0;
      set.add(ws);

      ws.send(JSON.stringify({ type: 'ready', userId }));
      if (firstConnection) broadcastPresence(userId, true);

      ws.on('message', (raw) => {
        let msg;
        try {
          msg = JSON.parse(String(raw));
        } catch {
          return;
        }
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', t: Date.now() }));
        } else if (msg.type === 'typing') {
          const target = Number(msg.to);
          if (Number.isInteger(target) && store.areFriends(userId, target)) {
            sendTo(target, { type: 'typing', from: userId });
          }
        }
      });

      ws.on('close', () => {
        if (closed) return;
        const current = sockets.get(userId);
        if (!current) return;
        current.delete(ws);
        if (current.size === 0) {
          sockets.delete(userId);
          broadcastPresence(userId, false);
        }
      });
      ws.on('error', () => {});
    };
  }

  function attach() {
    server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[SESSION_COOKIE];
      const session = token
        ? db.get('SELECT * FROM sessions WHERE token = ? AND expires_at > ?', [token, nowIso()])
        : null;
      if (!session) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => createWsHandler()(ws, Number(session.user_id)));
    });
  }

  function close() {
    closed = true;
    for (const set of sockets.values()) {
      for (const ws of set) {
        try {
          ws.terminate();
        } catch {
          // already gone
        }
      }
    }
    sockets.clear();
    wss.close();
  }

  attach();

  return { isOnline, sendTo, friendIdsOf, sockets, close };
}
