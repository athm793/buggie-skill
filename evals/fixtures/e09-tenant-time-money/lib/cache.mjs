const entries = new Map();

export async function cached(key, ttlMs, compute) {
  const hit = entries.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await compute();
  entries.set(key, { value, expires: Date.now() + ttlMs });
  return value;
}
