const keys = (process.env.PROVIDER_A_KEYS || 'K1,K2,K3').split(',').map((k) => k.trim()).filter(Boolean);
const exhausted = new Set();
let index = 0;

export function nextKey() {
  for (let tries = 0; tries < keys.length; tries++) {
    const key = keys[index++ % keys.length];
    if (!exhausted.has(key)) return key;
  }
  return null;
}

export function markExhausted(key) {
  exhausted.add(key);
}
