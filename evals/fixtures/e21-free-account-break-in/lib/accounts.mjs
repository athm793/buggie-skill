import { randomUUID } from 'node:crypto';

const DAILY_MESSAGES = 15;
const users = new Map();

export function signUp(email) {
  const user = { email, token: randomUUID(), day: '', used: 0 };
  users.set(user.token, user);
  return { token: user.token };
}

export const whoIs = (header) => users.get(String(header || '').replace('Bearer ', ''));

export function useMessage(user) {
  const today = new Date().toISOString().slice(0, 10);
  if (user.day !== today) { user.day = today; user.used = 0; }
  if (user.used >= DAILY_MESSAGES) return false;
  user.used += 1;
  return true;
}
