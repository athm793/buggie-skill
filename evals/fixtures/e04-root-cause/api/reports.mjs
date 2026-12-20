import { sessionUser } from '../lib/users.mjs';

export function report(req) {
  const user = sessionUser(req);
  if (!user || user.role !== 'admin') return { status: 403, body: { error: 'admins only' } };
  return { status: 200, body: { activeUsers: 2 } };
}
