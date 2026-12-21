import { lines } from '../lib/store.mjs';
import { formatCents, padLeft, uniq } from '../lib/currency.mjs';

// The receipt emailed to the customer. Must show the same amounts as the invoice.
export async function receipt({ query }) {
  const rows = lines.filter((l) => l.invoice === query.id);
  const notes = uniq(rows.map((l) => l.note));
  return { body: { lines: rows.map((l) => padLeft(formatCents(l.cents), 10, ' ')), notes } };
}
