import { stock } from '../lib/store.mjs';

// Staff set the stock level. 0 means sold out; a missing value means 1.
export async function setStock({ body }) {
  const qty = body.qty ?? 1;
  if (!Number.isInteger(qty) || qty < 0) return { status: 400, body: { error: 'Stock must be a whole number' } };
  stock[body.sku] = qty;
  return { body: { sku: body.sku, qty } };
}
