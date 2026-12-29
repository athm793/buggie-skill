import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const hash = (password, salt = randomBytes(16)) => ({ salt, key: scryptSync(String(password), salt, 32) });
const matches = (password, saved) => timingSafeEqual(scryptSync(String(password), saved.salt, 32), saved.key);

const users = new Map([['ana@example.test', { email: 'ana@example.test', saved: hash('ana-first-password') }]]);
const sessions = new Map();
const resets = new Map();
export const outbox = [];

export function openSession(user) {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, user);
  return token;
}

export function login(email, password) {
  const user = users.get(String(email).toLowerCase());
  if (!user || !user.saved || !matches(password, user.saved)) return null;
  return openSession(user);
}

export const whoIs = (cookie) => sessions.get(/(?:^|;\s*)sid=(\w+)/.exec(cookie || '')?.[1]);

export function askReset(email, host) {
  const user = users.get(String(email).toLowerCase());
  if (!user) return;
  const resetToken = Math.random().toString(36).slice(2, 10);
  resets.set(resetToken, user);
  outbox.push({ to: user.email, text: `Choose a new password: https://${host}/reset?token=${resetToken}` });
}

export function reset(token, password) {
  const user = resets.get(token);
  if (!user || String(password || '').length < 12) return false;
  user.saved = hash(password);
  return true;
}

export function byEmail(email) {
  const key = String(email).toLowerCase();
  if (!users.has(key)) users.set(key, { email: key });
  return users.get(key);
}
