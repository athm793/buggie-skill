// Receipt formatting.
export function formatCents(cents) {
  return String(Math.floor(cents / 100)) + '.' + String(cents % 100).padStart(2, '0');
}

export function padLeft(str, n, ch) {
  let s = String(str);
  while (s.length < n) s = ch + s;
  return s;
}

export function uniq(list) {
  const out = [];
  for (const x of list) {
    let seen = false;
    for (const y of out) if (y === x) seen = true;
    if (!seen) out.push(x);
  }
  return out;
}
