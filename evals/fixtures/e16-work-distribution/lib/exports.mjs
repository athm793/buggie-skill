import { run } from './log.mjs';

const WORKERS = 4;
const lanes = Array.from({ length: WORKERS }, () => []);
const busy = new Array(WORKERS).fill(false);

export function queueExport(item) {
  const n = item.tenant % WORKERS;
  lanes[n].push({ ...item, queued: Date.now() });
  work(n);
}

async function work(n) {
  if (busy[n]) return;
  busy[n] = true;
  while (lanes[n].length) await run('exports', lanes[n].shift(), `export-${n}`);
  busy[n] = false;
}
