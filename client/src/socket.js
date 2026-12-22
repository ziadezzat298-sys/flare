/**
 * Auto-reconnecting realtime client with a tiny event bus.
 * Tries WebSocket first; if the handshake cannot complete (some hosting
 * proxies downgrade or block upgrades), it falls back to a Server-Sent Events
 * stream on /api/events. Server pushes JSON events with a `type` field.
 */
export function createSocket({ onStatus } = {}) {
  const listeners = new Map();
  let ws = null;
  let es = null;
  let closed = false;
  let mode = 'ws';
  let retry = 0;
  let wsOpened = false;
  let reconnectTimer = null;
  let pingTimer = null;
  let wsFailTimer = null;

  function emit(type, payload) {
    const set = listeners.get(type);
    if (set) for (const fn of [...set]) fn(payload);
    const all = listeners.get('*');
    if (all) for (const fn of [...all]) fn(payload);
  }

  function connectSse() {
    if (closed || mode === 'sse') return;
    mode = 'sse';
    wsOpened = false;
    clearInterval(pingTimer);
    clearTimeout(wsFailTimer);
    try {
      es?.close();
    } catch {
      /* ignore */
    }
    es = new EventSource('/api/events');

    es.onopen = () => {
      retry = 0;
      onStatus?.('connected');
    };

    es.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg || !msg.type) return;
      emit(msg.type, msg);
    };

    es.onerror = () => {
      if (closed || mode !== 'sse') return;
      onStatus?.('disconnected');
      if (es && es.readyState === 2) {
        // The browser gave up on the stream; reopen it with backoff.
        retry += 1;
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(connectSse, Math.min(1000 * 2 ** Math.min(retry, 4), 8000));
      }
    };
  }

  function connectWs() {
    if (closed) return;
    mode = 'ws';
    wsOpened = false;
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    try {
      ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    } catch {
      connectSse();
      return;
    }

    // A blocked upgrade can hang rather than fail fast; switch to SSE after a short grace period.
    wsFailTimer = setTimeout(() => {
      if (!wsOpened) {
        try {
          ws?.close();
        } catch {
          /* ignore */
        }
        connectSse();
      }
    }, 2500);

    ws.onopen = () => {
      wsOpened = true;
      clearTimeout(wsFailTimer);
      retry = 0;
      onStatus?.('connected');
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping' }));
      }, 25000);
    };

    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg || !msg.type) return;
      emit(msg.type, msg);
    };

    ws.onclose = () => {
      clearInterval(pingTimer);
      clearTimeout(wsFailTimer);
      if (closed || mode !== 'ws') return;
      onStatus?.('disconnected');
      if (!wsOpened) {
        connectSse();
        return;
      }
      retry += 1;
      const delay = Math.min(1000 * 2 ** Math.min(retry, 4), 8000);
      reconnectTimer = setTimeout(connectWs, delay);
    };

    ws.onerror = () => {
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
    };
  }

  connectWs();

  return {
    on(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
      return () => listeners.get(type)?.delete(fn);
    },
    send(payload) {
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify(payload));
        return;
      }
      if (mode === 'sse' && payload && payload.type === 'typing' && payload.to != null) {
        fetch('/api/typing', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to: payload.to }),
        }).catch(() => {});
      }
    },
    close() {
      closed = true;
      clearTimeout(reconnectTimer);
      clearInterval(pingTimer);
      clearTimeout(wsFailTimer);
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
      try {
        es?.close();
      } catch {
        /* ignore */
      }
    },
  };
}
