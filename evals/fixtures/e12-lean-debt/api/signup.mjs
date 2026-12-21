import { users } from '../lib/store.mjs';

export async function signup({ body }) {
  const email = String(body.email || '').trim().toLowerCase();
  if (!email || email.length > 254) return { status: 400, body: { error: 'Enter an email address' } };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { status: 400, body: { error: 'That email address is not valid' } };
  const password = String(body.password || '');
  if (password.length < 10) return { status: 400, body: { error: 'Use at least 10 characters' } };
  if (password.length > 200) return { status: 400, body: { error: 'Use at most 200 characters' } };
  if (users.some((u) => u.email === email)) return { status: 409, body: { error: 'That email already has an account' } };
  const u = { id: 'u' + (users.length + 1), email, password };
  users.push(u);
  return { status: 201, body: { id: u.id } };
}
