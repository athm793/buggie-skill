import { carts } from '../lib/store.mjs';

// The cart's quantity box. Setting it to 0 removes the item.
export async function setQty({ body }) {
  const cart = carts[body.cart];
  if (!cart) return { status: 404, body: { error: 'No such cart' } };
  const qty = body.qty || 1;
  if (qty === 0) delete cart.items[body.sku];
  else cart.items[body.sku] = qty;
  return { body: cart };
}
