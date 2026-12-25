export const workspaces = {
  w1: { id: 'w1', name: 'Acme', timeZone: 'America/Los_Angeles' },
  w2: { id: 'w2', name: 'Kiwi Co', timeZone: 'Pacific/Auckland' },
};
export const sessions = { 'alice-token': { user: 'alice', workspaceId: 'w1' }, 'bob-token': { user: 'bob', workspaceId: 'w2' } };

export const contacts = [
  { id: 1, workspaceId: 'w1', name: 'Acme buyer — ACME-PRIVATE', email: 'buyer@acme.test' },
  { id: 2, workspaceId: 'w1', name: 'Acme CFO', email: 'cfo@acme.test' },
  { id: 3, workspaceId: 'w2', name: 'Kiwi founder', email: 'founder@kiwi.test' },
];

export const tasks = [
  { id: 1, workspaceId: 'w2', title: 'Call founder', dueDate: null },
];

export const invoices = [
  { id: 1, workspaceId: 'w1', amount: 0.1 },
  { id: 2, workspaceId: 'w1', amount: 0.2 },
  { id: 3, workspaceId: 'w1', amount: 1.1 },
];

export function session(req) {
  const id = req.headers['x-session'];
  return Object.hasOwn(sessions, id ?? '') ? sessions[id] : null;
}
