import { sessions, notes } from './store.mjs';

// The one place that decides who is signed in and which notes they may touch.
export function requireUser(req) {
  const user = sessions.get(String(req.headers['x-session'] || ''));
  if (!user) throw Object.assign(new Error('sign in'), { status: 401 });
  return user;
}

export function ownedNote(user, id) {
  const note = notes.find((n) => n.id === id && n.ownerId === user);
  if (!note) throw Object.assign(new Error('not found'), { status: 404 });
  return note;
}
