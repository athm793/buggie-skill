#!/usr/bin/env node
// buggie — fault-proxy: a fake provider for proving waterfalls, key pools, retries and timeouts
// on a SCRATCH instance, without touching a real provider or spending anything.
//
//   node fault-proxy.mjs --port 4810 --config drill.json [--log proxy.jsonl] [--seed 7]
//
// Point the scratch app's provider base URL(s) at http://127.0.0.1:<port>/<provider>/... and give it
// fake keys (K1, K2, ...). The proxy reads the key from the x-api-key header, Authorization
// (Bearer/Basic/raw), or ?api_key= / ?key= / ?apikey=, then applies the first matching rule.
//
// Config (all fields optional):
// {
//   "latencyMs": 30,                      // added to every response
//   "default": { "status": 200, "body": { "ok": true, "n": "{{n}}" } },
//   "keys": {                             // rules per key, checked first
//     "K1": [ { "after": 5, "status": 402, "body": { "error": "insufficient credits" } } ],
//     "K2": [ { "every": 4, "status": 429, "headers": { "Retry-After": "2" } } ],
//     "K9": [ { "status": 401, "body": { "error": "invalid api key" } } ]
//   },
//   "routes": [                           // rules per path prefix, checked after key rules
//     { "prefix": "/providerA", "rules": [ { "fromMs": 0, "toMs": 20000, "status": 500 } ] },
//     { "prefix": "/providerB", "rules": [ { "latencyMs": 900 } ] },
//     { "prefix": "/slow", "rules": [ { "hangMs": 60000 } ] },          // never answers in time
//     { "prefix": "/flaky", "rules": [ { "p": 0.2, "status": 503 } ] }, // 20%, seeded
//     { "prefix": "/miss", "rules": [ { "status": 200, "body": { "email": null } } ] },
//     { "prefix": "/quota-in-200", "rules": [ { "after": 3, "status": 200, "body": { "error": "NO_CREDITS" } } ] }
//   ]
// }
// Rule fields: first N (only the first N calls), after N (calls to this key/route before the rule
// starts), every N, fromMs/toMs (window
// since the PROXY started — fragile in drills, prefer first/after), p (probability, seeded), status, body, headers, latencyMs, hangMs. A rule with no
// status only changes timing. "{{n}}" in a body is replaced with the call count for that key.
//
// GET /__stats returns counts per key, per route prefix and per status. GET /__reset clears them.
// Binds to 127.0.0.1 only. Dependency-free, Node 18+.

import { createServer } from 'node:http';
import { readFileSync, appendFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const PORT = Number(opt('--port', 4810));
const LOG = opt('--log', null);
let seed = Number(opt('--seed', 7));
const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const cfgPath = opt('--config', null);
const cfg = cfgPath ? JSON.parse(readFileSync(cfgPath, 'utf8')) : {};

const START = Date.now();
let stats;
const reset = () => { stats = { total: 0, byKey: {}, byRoute: {}, byStatus: {}, calls: {} }; };
reset();

function keyOf(req, url) {
  const h = req.headers;
  if (h['x-api-key']) return String(h['x-api-key']);
  if (h.authorization) {
    const a = String(h.authorization);
    if (/^basic /i.test(a)) { try { return Buffer.from(a.slice(6), 'base64').toString().split(':')[0]; } catch { return a; } }
    return a.replace(/^bearer /i, '').trim();
  }
  return url.searchParams.get('api_key') || url.searchParams.get('key') || url.searchParams.get('apikey') || '(none)';
}

function matches(rule, count, elapsed) {
  if (rule.after !== undefined && count <= rule.after) return false;
  if (rule.first !== undefined && count > rule.first) return false;
  if (rule.every !== undefined && count % rule.every !== 0) return false;
  if (rule.fromMs !== undefined && elapsed < rule.fromMs) return false;
  if (rule.toMs !== undefined && elapsed >= rule.toMs) return false;
  if (rule.p !== undefined && rand() >= rule.p) return false;
  return true;
}

const fill = (body, n) => JSON.parse(JSON.stringify(body ?? { ok: true }).replace(/"\{\{n\}\}"/g, String(n)));

createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__stats') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(stats, null, 2)); }
  if (url.pathname === '/__reset') { reset(); res.writeHead(204); return res.end(); }

  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const key = keyOf(req, url);
    const elapsed = Date.now() - START;
    const route = (cfg.routes || []).find((r) => url.pathname.startsWith(r.prefix));
    const routeKey = route ? route.prefix : '(other)';
    const kCount = (stats.calls['k:' + key] = (stats.calls['k:' + key] || 0) + 1);
    const rCount = (stats.calls['r:' + routeKey] = (stats.calls['r:' + routeKey] || 0) + 1);

    let rule = (cfg.keys?.[key] || []).find((r) => matches(r, kCount, elapsed));
    if (!rule && route) rule = (route.rules || []).find((r) => matches(r, rCount, elapsed));
    const timing = rule && rule.status === undefined ? rule : null;
    const out = rule && rule.status !== undefined ? rule : { ...(cfg.default || { status: 200 }), ...(timing || {}) };
    const status = out.status ?? 200;
    const latency = (out.latencyMs ?? 0) + (cfg.latencyMs ?? 0);

    stats.total++;
    stats.byKey[key] = stats.byKey[key] || {};
    stats.byKey[key][status] = (stats.byKey[key][status] || 0) + 1;
    stats.byRoute[routeKey] = (stats.byRoute[routeKey] || 0) + 1;
    stats.byStatus[status] = (stats.byStatus[status] || 0) + 1;
    if (LOG) appendFileSync(LOG, JSON.stringify({ t: elapsed, method: req.method, path: url.pathname, key, keyCall: kCount, status, hang: !!out.hangMs, bodyBytes: raw.length }) + '\n');

    if (out.hangMs) { setTimeout(() => { try { res.writeHead(504); res.end(); } catch {} }, out.hangMs); return; }
    setTimeout(() => {
      res.writeHead(status, { 'content-type': 'application/json', ...(out.headers || {}) });
      res.end(JSON.stringify(fill(out.body, kCount)));
    }, latency);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`fault-proxy on http://127.0.0.1:${PORT} (stats: /__stats)`));
