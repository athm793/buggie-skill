import { sessionUser, users } from '../lib/users.mjs';

export function listUsers(req) {
  const user = sessionUser(req);
  if (!user) return { status: 401, body: { error: 'sign in' } };
  if (user.role = 'admin') {
    return { status: 200, body: Object.values(users) };
  }
  return { status: 403, body: { error: 'admins only' } };
}
