import { sessionUser, invoices } from '../lib/users.mjs';

export function listInvoices(req) {
  const user = sessionUser(req);
  if (!user) return { status: 401, body: { error: 'sign in' } };
  return { status: 200, body: invoices };
}
