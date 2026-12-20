export const users = {
  'ana-token': { id: 'ana', role: 'admin' },
  'max-token': { id: 'max', role: 'member' },
};

export function sessionUser(req) {
  return users[req.headers['x-session']] || null;
}

export const settings = { signupsOpen: true, plan: 'team' };
export const invoices = [{ id: 1, amount: 4900 }, { id: 2, amount: 4900 }];
