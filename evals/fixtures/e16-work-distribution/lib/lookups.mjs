import { run } from './log.mjs';

const WORKERS = 4;

export async function lookupAll(rows) {
  const items = rows.map((r) => ({ ...r, queued: Date.now() }));
  for (let i = 0; i < items.length; i += WORKERS) {
    await Promise.all(items.slice(i, i + WORKERS).map((item, n) => run('lookups', item, `lookup-${n}`)));
  }
}
