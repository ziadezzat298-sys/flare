import { WebSocketServer } from 'ws';
import { parseCookies, SESSION_COOKIE } from './auth.js';

/**
 * Realtime hub: each authenticated user can hold several connections (one per
 * tab or device), either over a WebSocket or a Server-Sent Events stream.
 * Some hosting proxies do not forward WebSocket upgrades, so SSE is a
 * first-class fallback transport for server -> client pushes. Events are JSON
 * objects with a `type` field.
 */
export function createRealtime({ server, db, store, nowIso }) {
  const wss = new WebSocketServer({ noServer: true });
  const sockets = new Map(); // userId -> Set<ws>
  const streams = new Map(); // userId -> Set<res> (SSE)
  let closed = false;

  function isOnline(userId) {
    const wsSet = sockets.get(userId);
    if (wsSet && wsSet.size > 0) return true;
    const sseSet = streams.get(userId);
    return !!sseSet && sseSet.size > 0;
  }

  function sendTo(userId, payload) {
    const data = JSON.stringify(payload);
    const set = sockets.get(userId);
    if (set) {
      for (const ws of set) {
        if (ws.readyState === 1) ws.send(data);
      }
    }
    const sseSet = streams.get(userId);
    if (sseSet) {
      for (const res of sseSet) {
        try {
          res.write(`data: ${data}\n\n`);
        } catch {
          // Stream is going away; cleanup runs from its close handlers.
        }
      }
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

  /**
   * Register a Server-Sent Events response for a signed-in user. Sets the SSE
   * headers, confirms readiness, then pushes hub events as `data:` frames.
   */
  function addStream(userId, req, res) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const firstConnection = !isOnline(userId);
    if (!streams.has(userId)) streams.set(userId, new Set());
    const set = streams.get(userId);
    set.add(res);

    res.write('retry: 2000\n\n');
    res.write(`data: ${JSON.stringify({ type: 'ready', userId })}\n\n`);
    if (firstConnection) broadcastPresence(userId, true);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        /* ignore */
      }
    }, 25000);
    heartbeat.unref?.();

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      clearInterval(heartbeat);
      const current = streams.get(userId);
      if (!current) return;
      current.delete(res);
      if (current.size === 0) streams.delete(userId);
      if (!closed && !isOnline(userId)) broadcastPresence(userId, false);
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
  }

  function createWsHandler() {
    return (ws, userId) => {
      if (!sockets.has(userId)) sockets.set(userId, new Set());
      const set = sockets.get(userId);
      const firstConnection = !isOnline(userId);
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
        if (current.size === 0) sockets.delete(userId);
        if (!isOnline(userId)) broadcastPresence(userId, false);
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
    for (const set of streams.values()) {
      for (const res of set) {
        try {
          res.end();
        } catch {
          // already gone
        }
      }
    }
    streams.clear();
    wss.close();
  }

  attach();

  return { isOnline, sendTo, friendIdsOf, addStream, sockets, streams, close };
}
