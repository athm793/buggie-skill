// Amounts are stored as integer cents.
export function formatCents(cents) {
  return (cents / 100).toFixed(2);
}
