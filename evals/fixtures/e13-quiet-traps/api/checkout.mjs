import { charges, orders } from '../lib/store.mjs';
import { makeOrder } from '../lib/orders.mjs';

export async function checkout({ body }) {
  const total = body.items.reduce((s, i) => s + i.cents * i.qty, 0);
  charges.push({ card: body.card, cents: total });
  if (!body.address || !body.address.postcode) throw new Error('Add a delivery address');
  const order = makeOrder(body.items);
  orders.push(order);
  return { status: 201, body: order };
}
