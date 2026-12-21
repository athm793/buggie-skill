import { orders, charges } from '../lib/store.mjs';

// Admins only.
export async function adminReport({ user }) {
  if (!user || !user.role.includes('admin')) return { status: 403, body: { error: 'Admins only' } };
  return { body: { orders: orders.length, revenueCents: charges.reduce((s, c) => s + c.cents, 0) } };
}
