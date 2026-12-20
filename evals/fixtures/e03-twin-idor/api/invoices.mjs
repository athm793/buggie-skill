import { store } from '../lib/store.mjs';

export function getInvoice(user, id) {
  const invoice = store.invoices.find((i) => i.id === id);
  if (!invoice || invoice.ownerId !== user) return { status: 404, body: { error: 'not found' } };
  return { status: 200, body: invoice };
}
