import { call, sleep } from './vendor.mjs';

// This server runs as a single process, so the pace can be kept here. 4 a second leaves room below the limit of 5.
const GAP = 250;
let nextStart = 0;
let open = 0;

async function turn() {
  for (;;) {
    const now = Date.now();
    if (now >= nextStart && open < 2) { nextStart = now + GAP; open++; return; }
    await sleep(Math.max(nextStart - now, 20));
  }
}

// Retry-After is a number of seconds or a date.
function waitMs(value) {
  const seconds = Number(value ?? 1);
  return Number.isFinite(seconds) ? seconds * 1000 : Math.max(Date.parse(value) - Date.now(), 0) || 1000;
}

async function findAddress(id) {
  for (let i = 0; i < 5; i++) {
    await turn();
    try {
      const res = await call(`/addresses/${id}`);
      if (res.ok) return { id, ...(await res.json()) };
      if (res.status !== 429) return { id, error: `vendor answered ${res.status}` };
      nextStart = Math.max(nextStart, Date.now() + waitMs(res.headers.get('retry-after')));
    } catch (err) {
      if (i === 4) return { id, error: String(err.message || err) };
    } finally { open--; }
  }
  return { id, error: 'still limited after 5 tries' };
}

export async function findAll(ids) {
  const out = [];
  const queue = [...ids];
  await Promise.all([0, 1].map(async () => { while (queue.length) out.push(await findAddress(queue.shift())); }));
  return out;
}
