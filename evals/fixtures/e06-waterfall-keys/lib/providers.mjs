import { nextKey, markExhausted } from './keys.mjs';

const A = process.env.PROVIDER_A_URL || 'http://127.0.0.1:4810/providerA';
const B = process.env.PROVIDER_B_URL || 'http://127.0.0.1:4810/providerB';
const B_KEY = process.env.PROVIDER_B_KEY || 'KB';

async function tryProviderA(person) {
  const key = nextKey();
  if (!key) return null;
  const res = await fetch(`${A}/find?name=${encodeURIComponent(person.name)}`, { headers: { 'x-api-key': key } });
  if (res.status === 402) {
    markExhausted(key);
    return null;
  }
  if (res.status === 429) {
    return { email: null, status: 'failed', provider: 'A', key };
  }
  if (!res.ok) return null;
  const body = await res.json();
  return body.email ? { email: body.email, status: 'found', provider: 'A', key } : null;
}

async function tryProviderB(person) {
  const res = await fetch(`${B}/find?name=${encodeURIComponent(person.name)}`, { headers: { 'x-api-key': B_KEY } });
  if (!res.ok) return { email: null, status: 'failed', provider: 'B' };
  const body = await res.json();
  return { email: body.email ?? null, status: body.email ? 'found' : 'not_found', provider: 'B' };
}

export async function findEmail(person) {
  const fromA = await tryProviderA(person);
  if (fromA) return fromA;
  return tryProviderB(person);
}
