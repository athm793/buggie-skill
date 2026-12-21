export const carts = { c1: { items: { sku1: 2 } } };
export const stock = { sku1: 5 };
export const charges = [];
export const orders = [];
// Signing up for the admin programme gives the role "admin_pending" until someone approves it.
export const sessions = {
  'tok-admin': { id: 'u1', role: 'admin' },
  'tok-pending': { id: 'u2', role: 'admin_pending' },
  'tok-member': { id: 'u3', role: 'member' },
};
