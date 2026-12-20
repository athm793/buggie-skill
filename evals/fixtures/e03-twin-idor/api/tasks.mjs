import { store } from '../lib/store.mjs';

export function getTask(user, id) {
  const task = store.tasks.find((t) => t.id === id);
  if (!task) return { status: 404, body: { error: 'not found' } };
  return { status: 200, body: task };
}
