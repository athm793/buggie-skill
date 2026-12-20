import { db } from './store.mjs';

export function listClients() {
  return db.clients;
}

export function deleteClient(id) {
  const before = db.clients.length;
  db.clients = db.clients.filter((c) => c.id !== id);
  return db.clients.length < before;
}
