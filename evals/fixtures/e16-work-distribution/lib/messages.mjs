import { run } from './log.mjs';

const WORKERS = 4;
const waiting = new Map();
let active = 0;

export function queueMessage(item) {
  if (!waiting.has(item.tenant)) waiting.set(item.tenant, []);
  waiting.get(item.tenant).push({ ...item, queued: Date.now() });
  fill();
}

// Each customer gets a turn; a worker takes the next item as soon as it is free.
function next() {
  const [tenant, list] = waiting.entries().next().value ?? [];
  if (!list) return null;
  waiting.delete(tenant);
  const item = list.shift();
  if (list.length) waiting.set(tenant, list);
  return item;
}

const free = Array.from({ length: WORKERS }, (_, n) => `message-${n}`);
function fill() {
  while (active < WORKERS) {
    const item = next();
    if (!item) return;
    const worker = free.shift();
    active++;
    run('messages', item, worker).finally(() => { active--; free.push(worker); fill(); });
  }
}
