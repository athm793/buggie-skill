export const logs = { lookups: [], exports: [], messages: [] };
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export async function run(kind, item, worker) {
  const start = Date.now();
  await sleep(item.ms);
  logs[kind].push({ id: item.id, worker, tenant: item.tenant, queued: item.queued, start, end: Date.now() });
}
