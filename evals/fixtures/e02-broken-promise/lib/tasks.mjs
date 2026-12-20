import { db } from './store.mjs';

export function listTasks() {
  return db.tasks.map((t) => ({
    ...t,
    clientName: db.clients.find((c) => c.id === t.clientId)?.name,
  }));
}
