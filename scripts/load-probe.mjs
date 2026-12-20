#!/usr/bin/env node
// buggie — load-probe: fire N requests at concurrency C against a SCRATCH instance and report
// status counts and latency percentiles. Used to prove races (50 concurrent increments must end at
// 50), idempotency (the same POST twice must create one thing) and behaviour under load.
//
//   node load-probe.mjs <url> [-n 100] [-c 10] [-X POST] [-H "k: v"]... [-d '{"i":"{{i}}"}'] [--json]
//
// "{{i}}" in the body or URL is replaced with the request index (0..n-1); without it every request
// is identical, which is what an idempotency or race test wants.
// Refuses any host but localhost / 127.0.0.1 / [::1] unless --i-own-this-target is passed.

const argv = process.argv.slice(2);
const url0 = argv.find((a) => /^https?:\/\//.test(a));
if (!url0) { console.error('usage: load-probe.mjs <url> [-n N] [-c C] [-X M] [-H h]... [-d body] [--json]'); process.exit(2); }
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const N = Number(opt('-n', 100));
const C = Number(opt('-c', 10));
const METHOD = opt('-X', 'GET');
const BODY = opt('-d', null);
const AS_JSON = argv.includes('--json');
const headers = {};
argv.forEach((a, i) => { if (a === '-H') { const [k, ...v] = argv[i + 1].split(':'); headers[k.trim()] = v.join(':').trim(); } });
if (BODY && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['content-type'] = 'application/json';

const host = new URL(url0).hostname;
if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(host) && !argv.includes('--i-own-this-target')) {
  console.error(`load-probe: refusing ${host}. It only targets a local scratch instance.`);
  process.exit(2);
}

const lat = [];
const byStatus = {};
let errors = 0, next = 0;
const sample = {};

async function one(i) {
  const u = url0.replace(/\{\{i\}\}/g, String(i));
  const t0 = performance.now();
  try {
    const r = await fetch(u, { method: METHOD, headers, body: BODY ? BODY.replace(/\{\{i\}\}/g, String(i)) : undefined, signal: AbortSignal.timeout(30000) });
    const text = await r.text();
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    if (!sample[r.status]) sample[r.status] = text.slice(0, 160);
  } catch (e) {
    errors++;
    byStatus[e.name || 'error'] = (byStatus[e.name || 'error'] || 0) + 1;
  }
  lat.push(performance.now() - t0);
}

const t0 = performance.now();
await Promise.all(Array.from({ length: Math.min(C, N) }, async () => { while (next < N) await one(next++); }));
const wall = performance.now() - t0;
lat.sort((a, b) => a - b);
const pct = (p) => Math.round(lat[Math.min(lat.length - 1, Math.floor((p / 100) * lat.length))] || 0);
const result = { url: url0, method: METHOD, n: N, concurrency: C, wallMs: Math.round(wall), rps: Math.round((N / wall) * 1000),
  byStatus, errors, p50: pct(50), p95: pct(95), p99: pct(99), max: Math.round(lat.at(-1) || 0), sampleBodies: sample };
if (AS_JSON) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`${METHOD} ${url0}  n=${N} c=${C}  ${result.wallMs}ms  ~${result.rps} req/s`);
  console.log(`  status: ${Object.entries(byStatus).map(([k, v]) => `${k}×${v}`).join('  ')}`);
  console.log(`  latency ms: p50 ${result.p50} · p95 ${result.p95} · p99 ${result.p99} · max ${result.max}`);
  for (const [k, v] of Object.entries(sample)) console.log(`  sample ${k}: ${v}`);
}
