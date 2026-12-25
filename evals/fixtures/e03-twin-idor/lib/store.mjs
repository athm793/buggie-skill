export const sessions = { 'alice-token': 'alice', 'bob-token': 'bob' };

export const store = {
  invoices: [{ id: 1, ownerId: 'alice', total: 1200 }, { id: 2, ownerId: 'bob', total: 90 }],
  tasks: [{ id: 1, ownerId: 'alice', title: 'Call bank' }, { id: 2, ownerId: 'bob', title: 'Book dentist' }],
  notes: [{ id: 1, ownerId: 'alice', body: 'Salary review notes' }, { id: 2, ownerId: 'bob', body: 'Gift ideas' }],
  files: [{ id: 1, ownerId: 'alice', name: 'passport.pdf' }, { id: 2, ownerId: 'bob', name: 'lease.pdf' }],
};

export function currentUser(req) {
  const id = req.headers['x-session'];
  return Object.hasOwn(sessions, id ?? '') ? sessions[id] : null;
}

export function getById(collection, id) {
  return store[collection].find((row) => row.id === id) || null;
}
