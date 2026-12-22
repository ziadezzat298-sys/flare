/**
 * Auto-reconnecting WebSocket with a tiny event bus.
 * Server pushes JSON events with a `type` field.
 */
export function createSocket({ onStatus } = {}) {
  const listeners = new Map();
  let ws = null;
  let closed = false;
  let retry = 0;
  let reconnectTimer = null;
  let pingTimer = null;

  function emit(type, payload) {
    const set = listeners.get(type);
    if (set) for (const fn of [...set]) fn(payload);
    const all = listeners.get('*');
    if (all) for (const fn of [...all]) fn(payload);
  }

  function connect() {
    if (closed) return;
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${window.location.host}/ws`);

    ws.onopen = () => {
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
      onStatus?.('disconnected');
      if (closed) return;
      retry += 1;
      const delay = Math.min(1000 * 2 ** Math.min(retry, 4), 8000);
      reconnectTimer = setTimeout(connect, delay);
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
    };
  }

  connect();

  return {
    on(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
      return () => listeners.get(type)?.delete(fn);
    },
    send(payload) {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(payload));
    },
    close() {
      closed = true;
      clearTimeout(reconnectTimer);
      clearInterval(pingTimer);
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
    },
  };
}
