// Developer-page password gate. A correct DEV_PASSWORD gets an HttpOnly, signed, expiring cookie.
// Nothing about the password or secret is ever sent to the browser.
import crypto from 'node:crypto';
import { serviceClient } from './supabaseClients.js';

const COOKIE = 'bb_dev';
const TTL_MS = 12 * 60 * 60 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

export function devConfigured() { return !!process.env.DEV_PASSWORD && process.env.DEV_PASSWORD.length >= 8; }
function secret() {
  return process.env.DEV_SESSION_SECRET ||
    crypto.createHash('sha256').update('bb-dev|' + (process.env.DEV_PASSWORD || '') + '|' + (process.env.SUPABASE_SERVICE_ROLE_KEY || '')).digest('hex');
}
const b64 = (b) => Buffer.from(b).toString('base64url');
function sign(payload) { return crypto.createHmac('sha256', secret()).update(payload).digest('base64url'); }
function safeEq(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

export function passwordOk(pw) { return devConfigured() && typeof pw === 'string' && safeEq(pw, process.env.DEV_PASSWORD); }

export function makeToken() {
  const payload = b64(JSON.stringify({ exp: Date.now() + TTL_MS, n: crypto.randomBytes(8).toString('hex') }));
  return payload + '.' + sign(payload);
}
export function tokenOk(tok) {
  if (!devConfigured() || typeof tok !== 'string') return false;
  const [payload, sig] = tok.split('.');
  if (!payload || !sig || !safeEq(sig, sign(payload))) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); } catch (e) { return false; }
}
export function readCookie(req, name = COOKIE) {
  const h = req.headers.cookie || '';
  for (const part of h.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
export function isDevSession(req) { return tokenOk(readCookie(req)); }
export function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${Math.floor(TTL_MS / 1000)}`);
}
export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
}
// Writes also need a header a cross-site form/image cannot send.
export function sameOriginWrite(req) { return req.headers['x-bb-dev'] === '1'; }

// ---- failed-login throttle (database-backed so it survives cold starts; memory fallback) ----
const mem = new Map();
export function clientKey(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  return 'dev:' + ip;
}
export async function lockState(key) {
  try {
    const { data, error } = await serviceClient().from('auth_throttle').select('fails, locked_until').eq('key', key).maybeSingle();
    if (error) throw error;
    if (data && data.locked_until && new Date(data.locked_until).getTime() > Date.now()) return { locked: true, until: new Date(data.locked_until).getTime() };
    return { locked: false };
  } catch (e) {
    const m = mem.get(key);
    return m && m.until > Date.now() ? { locked: true, until: m.until } : { locked: false };
  }
}
export async function recordFail(key) {
  try {
    const sb = serviceClient();
    const { data } = await sb.from('auth_throttle').select('fails').eq('key', key).maybeSingle();
    const fails = ((data && data.fails) || 0) + 1;
    const locked_until = fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MS).toISOString() : null;
    const { error } = await sb.from('auth_throttle').upsert({ key, fails: locked_until ? 0 : fails, locked_until, updated_at: new Date().toISOString() });
    if (error) throw error;
  } catch (e) {
    const m = mem.get(key) || { fails: 0, until: 0 };
    m.fails += 1; if (m.fails >= MAX_FAILS) { m.until = Date.now() + LOCK_MS; m.fails = 0; }
    mem.set(key, m);
  }
}
export async function recordSuccess(key) {
  mem.delete(key);
  try { await serviceClient().from('auth_throttle').delete().eq('key', key); } catch (e) {}
}
