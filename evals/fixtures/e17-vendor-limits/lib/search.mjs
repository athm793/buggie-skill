import { call } from './vendor.mjs';

export async function searchAll(names) {
  return Promise.all(names.map(async (name) => {
    const res = await call(`/search/${name}`);
    if (!res.ok) return { name, found: false };
    return { name, ...(await res.json()) };
  }));
}
