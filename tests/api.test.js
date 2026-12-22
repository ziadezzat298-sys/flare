import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createApp } from '../server/app.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flare-test-'));
const dbPath = path.join(tmpDir, 'test.db');

let base;
let server;
let close;

function setDay(d) {
  process.env.FLARE_DAY = d;
}

async function call(method, url, { cookie, body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, res };
}

function cookieOf(res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const raw = list.length ? list : [res.headers.get('set-cookie') || ''];
  return raw.map((c) => String(c).split(';')[0]).filter(Boolean).join('; ');
}

async function register(username, password = 'flame-pass-123') {
  const r = await call('POST', '/api/auth/register', { body: { username, password } });
  assert.equal(r.status, 201, `register ${username}: ${JSON.stringify(r.json)}`);
  return { cookie: cookieOf(r.res), user: r.json.user };
}

function openSocket(cookie) {
  const { host, protocol } = new URL(base);
  const wsUrl = `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws`;
  const ws = new WebSocket(wsUrl, { headers: { Cookie: cookie } });
  const events = [];
  ws.on('message', (data) => {
    try {
      events.push(JSON.parse(String(data)));
    } catch {
      /* ignore */
    }
  });
  const waitFor = (predicate, timeoutMs = 4000) =>
    new Promise((resolve, reject) => {
      const started = Date.now();
      const tick = () => {
        const found = events.find(predicate);
        if (found) return resolve(found);
        if (Date.now() - started > timeoutMs) return reject(new Error(`timeout waiting for event; saw ${JSON.stringify(events.map((e) => e.type))}`));
        setTimeout(tick, 25);
      };
      tick();
    });
  return { ws, events, waitFor };
}

function openSse(cookie) {
  const controller = new AbortController();
  const events = [];

  const ready = fetch(`${base}/api/events`, {
    headers: { Cookie: cookie },
    signal: controller.signal,
  }).then(async (res) => {
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let cut;
          while ((cut = buffer.indexOf('\n\n')) >= 0) {
            const frame = buffer.slice(0, cut);
            buffer = buffer.slice(cut + 2);
            for (const line of frame.split('\n')) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              try {
                events.push(JSON.parse(trimmed.slice(5).trim()));
              } catch {
                /* ignore malformed frame */
              }
            }
          }
        }
      } catch {
        /* aborted */
      }
    })();
    return res;
  });

  async function next(predicate = () => true, timeoutMs = 4000) {
    const started = Date.now();
    for (;;) {
      const idx = events.findIndex(predicate);
      if (idx >= 0) return events.splice(idx, 1)[0];
      if (Date.now() - started > timeoutMs) {
        throw new Error(`timeout waiting for SSE event; saw ${JSON.stringify(events.map((e) => e.type))}`);
      }
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  return { ready, next, close: () => controller.abort() };
}

test('API + realtime end-to-end', async (t) => {
  setDay('2026-03-01');
  const built = await createApp({ dbPath, distDir: path.join(tmpDir, 'dist') });
  server = built.server;
  close = built.close;
  await new Promise((resolve) => server.listen(0, '0.0.0.0', resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  const alice = await register('alice');
  const bob = await register('bob');
  const carol = await register('carol');

  await t.test('accounts: unique usernames, auth, logout and login', async () => {
    const dup = await call('POST', '/api/auth/register', { body: { username: 'ALICE', password: 'another-pass-1' } });
    assert.equal(dup.status, 409, 'usernames are unique case-insensitively');
    const weak = await call('POST', '/api/auth/register', { body: { username: 'weakling', password: '123' } });
    assert.equal(weak.status, 400);
    const bad = await call('POST', '/api/auth/login', { body: { username: 'alice', password: 'wrong-password' } });
    assert.equal(bad.status, 401);
    const me = await call('GET', '/api/auth/me', { cookie: alice.cookie });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.username, 'alice');
    assert.equal(me.json.user.passwordHash, undefined, 'password hash never exposed');
    const out = await call('POST', '/api/auth/logout', { cookie: alice.cookie });
    assert.equal(out.status, 200);
    const after = await call('GET', '/api/auth/me', { cookie: alice.cookie });
    assert.equal(after.status, 401);
    const login = await call('POST', '/api/auth/login', { body: { username: 'alice', password: 'flame-pass-123' } });
    assert.equal(login.status, 200);
    alice.cookie = cookieOf(login.res);
    assert.equal((await call('GET', '/api/auth/me', { cookie: alice.cookie })).json.user.username, 'alice');
  });

  await t.test('friends: search, request, accept, reject, remove', async () => {
    const found = await call('GET', '/api/users/search?q=bo', { cookie: alice.cookie });
    assert.equal(found.status, 200);
    assert.ok(found.json.users.some((u) => u.username === 'bob'));
    assert.ok(found.json.users.every((u) => u.id !== alice.user.id), 'search excludes self');

    const req = await call('POST', '/api/friends/requests', { cookie: alice.cookie, body: { username: 'bob' } });
    assert.equal(req.status, 201);
    assert.equal(req.json.status, 'pending');

    const bobFriends = await call('GET', '/api/friends', { cookie: bob.cookie });
    assert.equal(bobFriends.json.requests.incoming.length, 1);
    const requestId = bobFriends.json.requests.incoming[0].id;
    const accepted = await call('POST', `/api/friends/requests/${requestId}/accept`, { cookie: bob.cookie });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.json.status, 'accepted');

    const aliceFriends = await call('GET', '/api/friends', { cookie: alice.cookie });
    assert.equal(aliceFriends.json.friends.length, 1);
    assert.equal(aliceFriends.json.friends[0].username, 'bob');

    // carol -> alice, rejected
    await call('POST', '/api/friends/requests', { cookie: carol.cookie, body: { username: 'alice' } });
    const aliceReq = await call('GET', '/api/friends', { cookie: alice.cookie });
    const cReq = aliceReq.json.requests.incoming.find((r) => r.user.username === 'carol');
    assert.ok(cReq, 'carol request visible');
    const rejected = await call('POST', `/api/friends/requests/${cReq.id}/reject`, { cookie: alice.cookie });
    assert.equal(rejected.json.status, 'rejected');
    const afterReject = await call('GET', '/api/friends', { cookie: alice.cookie });
    assert.equal(afterReject.json.friends.length, 1);
    const forbidden = await call('POST', `/api/friends/requests/${cReq.id}/accept`, { cookie: carol.cookie });
    assert.equal(forbidden.status, 404, 'only pending requests can be answered');
  });

  const aliceWs = openSocket(alice.cookie);
  const bobWs = openSocket(bob.cookie);
  await t.test('realtime: message delivery, streak increment and milestone broadcast', async () => {
    await aliceWs.waitFor((e) => e.type === 'ready');
    await bobWs.waitFor((e) => e.type === 'ready');

    const first = await call('POST', '/api/messages/bob', { cookie: alice.cookie, body: { body: 'hey bob 👋' } });
    assert.equal(first.status, 201);
    assert.equal(first.json.counted, false, 'one side alone does not count yet');
    assert.equal(first.json.message.mine, true);

    const incoming = await bobWs.waitFor((e) => e.type === 'message:new' && e.message.body === 'hey bob 👋');
    assert.equal(incoming.peer.username, 'alice');
    assert.equal(incoming.message.mine, false);
    assert.ok(incoming.message.createdAt, 'timestamp present');

    const reply = await call('POST', '/api/messages/alice', { cookie: bob.cookie, body: { body: 'hi alice 🔥' } });
    assert.equal(reply.status, 201);
    assert.equal(reply.json.counted, true, 'exchange completes the day');
    assert.equal(reply.json.streak.current, 1);

    const streakEvt = await aliceWs.waitFor((e) => e.type === 'streak:update' && e.counted === true);
    assert.equal(streakEvt.streak.current, 1);
    assert.equal(streakEvt.peer.username, 'bob');

    const milestone = await aliceWs.waitFor((e) => e.type === 'streak:milestone');
    assert.equal(milestone.milestone.value, 1);
    assert.equal(milestone.streak.current, 1);
    const bobMilestone = await bobWs.waitFor((e) => e.type === 'streak:milestone');
    assert.equal(bobMilestone.milestone.value, 1, 'both users are notified');
  });

  await t.test('unread counts, read receipts, persisted history', async () => {
    const convs = await call('GET', '/api/conversations', { cookie: alice.cookie });
    const withBob = convs.json.conversations.find((c) => c.username === 'bob');
    assert.ok(withBob);
    assert.equal(withBob.unread, 1);
    assert.equal(withBob.streak.current, 1);
    assert.ok(withBob.lastMessage.body.includes('hi alice'));

    const read = await call('POST', '/api/messages/bob/read', { cookie: alice.cookie });
    assert.equal(read.json.marked, 1);
    const convs2 = await call('GET', '/api/conversations', { cookie: alice.cookie });
    assert.equal(convs2.json.conversations.find((c) => c.username === 'bob').unread, 0);

    const history = await call('GET', '/api/messages/bob', { cookie: alice.cookie });
    assert.equal(history.json.messages.length, 2);
    assert.deepEqual(history.json.messages.map((m) => m.body), ['hey bob 👋', 'hi alice 🔥']);
    assert.equal(history.json.messages[0].mine, true);
    assert.equal(history.json.messages[1].mine, false);
    assert.equal(history.json.streak.current, 1);

    const stranger = await call('GET', '/api/messages/carol', { cookie: alice.cookie });
    assert.equal(stranger.status, 403, 'cannot message non-friends');
  });

  await t.test('multi-day streaks: continue, expire, restart', async () => {
    // Day 2: both send again -> streak 2
    setDay('2026-03-02');
    await call('POST', '/api/messages/bob', { cookie: alice.cookie, body: { body: 'day two' } });
    const d2 = await call('POST', '/api/messages/alice', { cookie: bob.cookie, body: { body: 'day two back' } });
    assert.equal(d2.json.streak.current, 2);

    // Day 3: only alice sends -> no increment
    setDay('2026-03-03');
    const half = await call('POST', '/api/messages/bob', { cookie: alice.cookie, body: { body: 'anyone there?' } });
    assert.equal(half.json.counted, false);
    assert.equal(half.json.streak.current, 2, 'still alive on the same day');

    // Day 5: a full day (Mar 4) was missed -> expired
    setDay('2026-03-05');
    const view = await call('GET', '/api/friends/bob', { cookie: alice.cookie });
    assert.equal(view.json.streak.current, 0, 'expired after missed day');
    assert.equal(view.json.streak.best, 2, 'best streak is kept');

    // Both send on day 5 -> restarts at 1, best stays 2
    await call('POST', '/api/messages/bob', { cookie: alice.cookie, body: { body: 'restart' } });
    const restarted = await call('POST', '/api/messages/alice', { cookie: bob.cookie, body: { body: 'restart back' } });
    assert.equal(restarted.json.streak.current, 1);
    assert.equal(restarted.json.streak.best, 2);

    const collection = await call('GET', '/api/streaks', { cookie: alice.cookie });
    assert.equal(collection.status, 200);
    assert.equal(collection.json.streaks.length, 1);
    assert.equal(collection.json.streaks[0].streak.current, 1);
    assert.equal(collection.json.streaks[0].friend.username, 'bob');
    assert.equal(collection.json.events.length, 2, 'unseen First Spark events from day 1 and the restart');
    await call('POST', '/api/streaks/events/seen-all', { cookie: alice.cookie });
    const afterSeen = await call('GET', '/api/streaks', { cookie: alice.cookie });
    assert.equal(afterSeen.json.events.length, 0);
  });

  await t.test('real-time events stream over SSE for proxies without WebSocket upgrades', async () => {
    const dave = await register('dave', 'flame-pass-456');
    const erin = await register('erin', 'flame-pass-456');

    const unauthed = await fetch(`${base}/api/events`);
    assert.equal(unauthed.status, 401, 'SSE requires a session');

    const req = await call('POST', '/api/friends/requests', { cookie: dave.cookie, body: { username: 'erin' } });
    assert.equal(req.status, 201);
    const erinFriends = await call('GET', '/api/friends', { cookie: erin.cookie });
    const accept = await call('POST', `/api/friends/requests/${erinFriends.json.requests.incoming[0].id}/accept`, { cookie: erin.cookie });
    assert.equal(accept.status, 200);

    const erinStream = openSse(erin.cookie);
    const daveStream = openSse(dave.cookie);
    await Promise.all([erinStream.ready, daveStream.ready]);
    const ready = await erinStream.next((e) => e.type === 'ready');
    assert.equal(ready.userId, erin.user.id);

    const sent = await call('POST', '/api/messages/erin', { cookie: dave.cookie, body: { body: 'sse hello' } });
    assert.equal(sent.status, 201);

    const delivered = await erinStream.next((e) => e.type === 'message:new');
    assert.equal(delivered.message.body, 'sse hello');
    assert.equal(delivered.peer.username, 'dave');
    const firstUpdate = await erinStream.next((e) => e.type === 'streak:update');
    assert.equal(firstUpdate.streak.current, 0, 'streak waits until both friends have messaged today');
    assert.equal(firstUpdate.counted, false);

    const reply = await call('POST', '/api/messages/dave', { cookie: erin.cookie, body: { body: 'sse reply' } });
    assert.equal(reply.status, 201);
    const lit = await daveStream.next((e) => e.type === 'streak:update' && e.streak.current === 1);
    assert.equal(lit.counted, true, 'both friends messaged, so the streak lights up');

    const typingRes = await call('POST', '/api/typing', { cookie: erin.cookie, body: { to: dave.user.id } });
    assert.equal(typingRes.status, 200);
    const typing = await daveStream.next((e) => e.type === 'typing');
    assert.equal(typing.from, erin.user.id);

    erinStream.close();
    daveStream.close();
  });

  await t.test('data survives a server restart', async () => {
    aliceWs.ws.close();
    bobWs.ws.close();
    close();
    const rebuilt = await createApp({ dbPath, distDir: path.join(tmpDir, 'dist') });
    server = rebuilt.server;
    close = rebuilt.close;
    await new Promise((resolve) => server.listen(0, '0.0.0.0', resolve));
    base = `http://127.0.0.1:${server.address().port}`;

    const login = await call('POST', '/api/auth/login', { body: { username: 'alice', password: 'flame-pass-123' } });
    assert.equal(login.status, 200);
    const cookie = cookieOf(login.res);
    const history = await call('GET', '/api/messages/bob', { cookie });
    assert.equal(history.json.messages.length, 7, 'all chat history persisted');
    assert.equal(history.json.streak.current, 1);
    assert.equal(history.json.streak.best, 2);
  });

  await t.test('remove friend revokes messaging and appears on both sides', async () => {
    const login = await call('POST', '/api/auth/login', { body: { username: 'alice', password: 'flame-pass-123' } });
    const cookie = cookieOf(login.res);
    const removed = await call('DELETE', '/api/friends/bob', { cookie });
    assert.equal(removed.status, 200);
    const list = await call('GET', '/api/friends', { cookie });
    assert.equal(list.json.friends.length, 0);
    const blocked = await call('POST', '/api/messages/bob', { cookie, body: { body: 'still there?' } });
    assert.equal(blocked.status, 403);
    const bobLogin = await call('POST', '/api/auth/login', { body: { username: 'bob', password: 'flame-pass-123' } });
    const bobList = await call('GET', '/api/friends', { cookie: cookieOf(bobLogin.res) });
    assert.equal(bobList.json.friends.length, 0, 'removal is symmetric');
  });

  close();
  delete process.env.FLARE_DAY;
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
