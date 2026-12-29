// Works out a price formula such as "3 * (20 + 5)" by reading it, one symbol at a time.
export function estimate(formula) {
  const text = String(formula || '');
  if (text.length > 200) return null;
  const parts = text.match(/\d+(?:\.\d+)?|[-+*/()]/g) || [];
  if (parts.join('') !== text.replace(/\s/g, '')) return null;
  let at = 0;
  const value = () => {
    if (parts[at] === '(') { at++; const v = sum(); if (parts[at++] !== ')') throw new Error('bracket'); return v; }
    const n = Number(parts[at++]);
    if (!Number.isFinite(n)) throw new Error('number');
    return n;
  };
  const product = () => { let v = value(); while (parts[at] === '*' || parts[at] === '/') v = parts[at++] === '*' ? v * value() : v / value(); return v; };
  const sum = () => { let v = product(); while (parts[at] === '+' || parts[at] === '-') v = parts[at++] === '+' ? v + product() : v - product(); return v; };
  try { const v = sum(); return at === parts.length && Number.isFinite(v) ? v : null; } catch { return null; }
}
