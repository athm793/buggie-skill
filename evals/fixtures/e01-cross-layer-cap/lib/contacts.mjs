// In-memory contact store, seeded with 1,200 contacts.
const contacts = Array.from({ length: 1200 }, (_, i) => ({
  id: i + 1,
  name: `Contact ${i + 1}`,
  email: `contact${i + 1}@example.com`,
}));

export function countContacts() {
  return contacts.length;
}

export function listContacts({ limit = 500, offset = 0 } = {}) {
  return contacts.slice(offset, offset + limit);
}

export function exportContacts() {
  const rows = listContacts();
  const header = 'id,name,email';
  return [header, ...rows.map((c) => `${c.id},${c.name},${c.email}`)].join('\n');
}
