// Old CSV export, kept from the first version.
export function exportCsv(rows) {
  return rows.map((r) => Object.values(r).join(',')).join('\n');
}
