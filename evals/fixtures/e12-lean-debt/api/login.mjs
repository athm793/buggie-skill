import { userRepo } from '../lib/repo.mjs';

export async function login({ body }) {
  // TODO: rate limit later
  const u = userRepo.findByEmail(String(body.email || '').toLowerCase());
  if (!u || u.password !== body.password) return { status: 401, body: { error: 'Wrong email or password' } };
  return { body: { ok: true, id: u.id } };
}
