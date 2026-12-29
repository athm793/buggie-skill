import { randomUUID } from 'node:crypto';

const PLANS = { solo: 1900, team: 4900 };
const coupons = new Map([['WELCOME50', { percent: 50, left: 1 }]]);

// Stands in for the card company: takes a moment and says yes.
const charge = async (cents) => { await new Promise((r) => setTimeout(r, 30)); return { id: randomUUID(), cents }; };

export const quote = (plan) => ({ plan, price: PLANS[plan] ?? null });

export async function order(user, { plan, price, coupon }) {
  if (!Object.hasOwn(PLANS, plan) || !Number.isInteger(price) || price < 0) return null;
  const found = coupons.get(coupon);
  if (found && found.left < 1) return null;
  const cents = found ? Math.round(price * (1 - found.percent / 100)) : price;
  const paid = await charge(cents);
  if (found) found.left -= 1;
  return { order: paid.id, plan, paid: paid.cents, for: user.email };
}
