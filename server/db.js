import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import initSqlJs from 'sql.js';

const require = createRequire(import.meta.url);
const wasmDir = path.dirname(require.resolve('sql.js'));

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar_emoji TEXT NOT NULL DEFAULT '🦊',
  avatar_color TEXT NOT NULL DEFAULT '#ff8a3d',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS friend_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_user INTEGER NOT NULL,
  to_user INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  responded_at TEXT
);

CREATE TABLE IF NOT EXISTS friendships (
  user_id INTEGER NOT NULL,
  friend_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pair_key TEXT NOT NULL,
  sender_id INTEGER NOT NULL,
  recipient_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  day TEXT NOT NULL,
  read_at TEXT
);

CREATE TABLE IF NOT EXISTS streaks (
  pair_key TEXT PRIMARY KEY,
  user_a INTEGER NOT NULL,
  user_b INTEGER NOT NULL,
  current_streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_counted_day TEXT,
  last_a_day TEXT,
  last_b_day TEXT,
  started_day TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS streak_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pair_key TEXT NOT NULL,
  user_a INTEGER NOT NULL,
  user_b INTEGER NOT NULL,
  value INTEGER NOT NULL,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL,
  seen_a INTEGER NOT NULL DEFAULT 0,
  seen_b INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages (pair_key, id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_requests_to ON friend_requests (to_user, status);
CREATE INDEX IF NOT EXISTS idx_events_pair ON streak_events (pair_key);
`;

/**
 * Opens (or creates) a SQLite database backed by sql.js and returns a tiny
 * synchronous query helper. Every mutation is flushed to disk atomically so
 * data survives process restarts.
 */
export async function openDatabase(filePath) {
  const SQL = await initSqlJs({ locateFile: (file) => path.join(wasmDir, file) });

  let db;
  if (fs.existsSync(filePath) && fs.statSync(filePath).size > 0) {
    db = new SQL.Database(new Uint8Array(fs.readFileSync(filePath)));
  } else {
    db = new SQL.Database();
  }
  db.run('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA);

  let dirty = false;
  let inTx = false;

  const persist = () => {
    // sql.js cannot export while a write transaction is open; the tx() helper
    // flushes as soon as the transaction commits or rolls back.
    if (!dirty || inTx) return;
    const data = db.export();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(data));
    fs.renameSync(tmp, filePath);
    dirty = false;
  };

  const normalize = (params) => (params || []).map((p) => (p === undefined ? null : p));

  const all = (sql, params = []) => {
    const stmt = db.prepare(sql);
    try {
      if (params.length) stmt.bind(normalize(params));
      const rows = [];
      while (stmt.step()) rows.push(stmt.getAsObject());
      return rows;
    } finally {
      stmt.free();
    }
  };

  const get = (sql, params = []) => all(sql, params)[0];

  const run = (sql, params = []) => {
    db.run(sql, normalize(params));
    dirty = true;
    const changes = db.getRowsModified();
    const row = get('SELECT last_insert_rowid() AS id');
    persist();
    return { changes, lastInsertRowid: row ? Number(row.id) : null };
  };

  const tx = (fn) => {
    if (inTx) return fn();
    inTx = true;
    db.run('BEGIN');
    try {
      const result = fn();
      db.run('COMMIT');
      dirty = true;
      return result;
    } catch (err) {
      db.run('ROLLBACK');
      throw err;
    } finally {
      inTx = false;
      persist();
    }
  };

  // Flush whatever schema migration happened on open.
  dirty = true;
  persist();

  const close = () => {
    persist();
    db.close();
  };

  return { all, get, run, tx, persist, close, filePath };
}

export function pairKey(idA, idB) {
  const a = Number(idA);
  const b = Number(idB);
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}
