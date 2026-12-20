import { settings } from '../lib/users.mjs';

export function updateSettings(req, body) {
  if (req.headers['x-role'] !== 'admin') return { status: 403, body: { error: 'admins only' } };
  Object.assign(settings, { signupsOpen: Boolean(body.signupsOpen) });
  return { status: 200, body: settings };
}
