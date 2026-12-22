import crypto from 'node:crypto';

const KEYLEN = 64;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, KEYLEN).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, KEYLEN);
  const expected = Buffer.from(hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function createSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

export const SESSION_COOKIE = 'flare_session';
export const SESSION_TTL_DAYS = 30;

export function parseCookies(headerValue) {
  const out = {};
  if (!headerValue) return out;
  for (const part of headerValue.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

export const USERNAME_RE = /^[a-zA-Z0-9_.]{3,20}$/;

export function validateUsername(raw) {
  const username = String(raw || '').trim();
  if (!USERNAME_RE.test(username)) {
    return { ok: false, error: 'Usernames are 3–20 characters: letters, numbers, dots or underscores.' };
  }
  return { ok: true, username };
}

export function validatePassword(raw) {
  const password = String(raw || '');
  if (password.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };
  if (password.length > 200) return { ok: false, error: 'Password is too long.' };
  return { ok: true, password };
}
