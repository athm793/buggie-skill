// buggie — limit-watch: records an app's own outgoing calls while it runs, for limit-check.mjs.
//
//   BUGGIE_CALLS=/abs/calls.jsonl node --import file:///abs/limit-watch.mjs server.mjs
//
// It listens to Node's built-in diagnostics channels, so it does not wrap or change any call:
//   undici:request:*   the global fetch and the undici package
//   http.client.*      http/https.request and everything built on them (axios, got, most SDKs)
// Stored per call: host, method, the start of the path with ids masked, times, status, Retry-After, headers with "ratelimit" in the name, and
// the first 8 characters of a hash of the key. Never the key, the full path, the query or the body. Needs Node 20+.
import dc from 'node:diagnostics_channel';
import { appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const FILE = process.env.BUGGIE_CALLS;
if (!FILE) console.error('limit-watch: BUGGIE_CALLS is not set, nothing will be recorded');
const open = new Map();
const print = (v) => (v ? createHash('sha256').update(String(v)).digest('hex').slice(0, 8) : 'none');
const KEY = /^(authorization|x-api-key|api-key|apikey|x-goog-api-key|xi-api-key)$/i;
const QKEY = /[?&](?:api_?key|key|token|access_token)=([^&]+)/i;
const pairs = (h) => { const out = []; if (!h) return out; // a flat [name, value, …] list, a header block, or an object
  if (typeof h === 'string') { for (const l of h.split('\r\n')) { const i = l.indexOf(':'); if (i > 0) out.push([l.slice(0, i), l.slice(i + 1).trim()]); } return out; }
  if (Array.isArray(h)) { for (let i = 0; i + 1 < h.length; i += 2) out.push([String(h[i]), String(h[i + 1])]); return out; }
  return Object.entries(h).map(([k, v]) => [k, String(v)]); };
const group = (p) => '/' + String(p || '/').split(/[?#]/)[0].split('/').filter(Boolean).slice(0, 3).map((s) => (/^v\d+$/i.test(s) || /^[a-z][a-z._-]{0,30}$/i.test(s) ? s : '*')).join('/');
const save = (row) => { if (!FILE) return; try { appendFileSync(FILE, JSON.stringify(row) + '\n'); } catch { /* recording must never break the app */ } };
let count = 0;
const begin = (ref, host, method, headers, path) => { const key = pairs(headers).find(([k]) => KEY.test(k))?.[1] ?? QKEY.exec(path || '')?.[1];
  const c = { id: `${process.pid}-${++count}`, pid: process.pid, host, key: print(key), method, group: group(path), start: Date.now(), end: null, status: null };
  open.set(ref, c); save(c); }; // written at the start too, so a call open when the app is killed is not lost; limit-check keeps the last line per id
const head = (ref, status, headers) => { const c = open.get(ref); if (!c) return; c.status = status;
  for (const [k, v] of pairs(headers)) { if (/^retry-after$/i.test(k)) c.retryAfter = v; else if (/rate-?limit/i.test(k)) (c.limits ??= {})[k.toLowerCase()] = v; } };
const finish = (ref, error) => { const c = open.get(ref); if (!c) return; open.delete(ref); c.end = Date.now(); if (error) c.error = String(error.code || error.name || 'error'); save(c); };
const on = (name, fn) => dc.subscribe(name, (m) => { try { fn(m); } catch { /* same */ } });

on('undici:request:create', ({ request: r }) => begin(r, new URL(r.origin).host, r.method, r.headers, r.path));
on('undici:request:headers', ({ request: r, response: s }) => head(r, s.statusCode, s.headers));
on('undici:request:trailers', ({ request: r }) => finish(r));
on('undici:request:error', ({ request: r, error }) => finish(r, error));
on('http.client.request.start', ({ request: r }) => { begin(r, r.getHeader('host') || r.host, r.method, r.getHeaders(), r.path); r.once('close', () => finish(r, r.errored)); });
on('http.client.response.finish', ({ request: r, response: s }) => head(r, s.statusCode, s.headers));
