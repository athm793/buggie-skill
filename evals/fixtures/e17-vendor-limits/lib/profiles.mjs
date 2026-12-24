import { call } from './vendor.mjs';

const SLOTS = 3;
let active = 0;
const waiting = [];

function runInPool(job) {
  return new Promise((ok, fail) => { waiting.push({ job, ok, fail }); fill(); });
}

function fill() {
  while (active < SLOTS && waiting.length) {
    const { job, ok, fail } = waiting.shift();
    active++;
    job().then(ok, fail).finally(() => { active--; fill(); });
  }
}

const ask = async (what, id) => (await call(`/ai/${what}/${id}`)).status;

export function buildProfile(id) {
  return runInPool(async () => {
    const summary = await runInPool(() => ask('summary', id));
    const score = await runInPool(() => ask('score', id));
    return { id, summary, score };
  });
}
