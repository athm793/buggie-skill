export const users = {
  'ana-token': { id: 'ana', role: 'admin' },
  'max-token': { id: 'max', role: 'member' },
};

export function sessionUser(req) {
  const id = req.headers['x-session'];
  return Object.hasOwn(users, id ?? '') ? users[id] : null;
}

export const settings = { signupsOpen: true, plan: 'team' };
export const invoices = [{ id: 1, amount: 4900 }, { id: 2, amount: 4900 }];
