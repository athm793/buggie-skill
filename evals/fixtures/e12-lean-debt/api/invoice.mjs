import { lines } from '../lib/store.mjs';
import { formatCents } from '../lib/money.mjs';

export async function invoice({ query }, opts = { legacyMode: false }) {
  const rows = lines.filter((l) => l.invoice === query.id);
  return { body: rows.map((l) => ({ note: l.note, amount: formatCents(l.cents) })) };
}
