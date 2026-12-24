import { call, sleep } from './vendor.mjs';

async function fetchLogo(id) {
  for (let i = 0; i < 4; i++) {
    const res = await call(`/logos/${id}`);
    if (res.ok) return res.json();
  }
  throw new Error('no logo');
}

export async function logoJob(id) {
  for (let i = 0; i < 4; i++) {
    try { return await fetchLogo(id); } catch { await sleep(100); }
  }
  return null;
}
