#!/usr/bin/env node
// buggie — limit-check: did the app stay inside each vendor's rate and concurrency limits, and did it
// use what it was allowed?
//
//   node limit-check.mjs <calls.jsonl> [--limits limits.json] [--json] [--ci]
//
// Reads the log of limit-watch.mjs, or of fault-proxy.mjs (--log). Limits, per host (or per first path
// segment, such as "/providerA", for a fault-proxy log):
//   { "api.vendor.com": { "rates": [ { "requests": 5, "seconds": 1 } ], "concurrent": 3, "per": "key" } }
// A name may add the start of a path ("api.vendor.com/v1/search") for a limit on one endpoint,
// up to three parts deep.
// "per" is "key" (default) or "account". --ci exits 1 when a limit was broken.
// Calls are timed where they were logged. The vendor counts arrivals, which bunch up on a slow network,
// so a peak exactly at the limit can still be refused: treat over 90% as no headroom.
import { readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const li = argv.indexOf('--limits');
const file = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--limits');
const die = (m) => { console.error(`limit-check: ${m}`); process.exit(2); };
if (!file) die('usage: limit-check.mjs <calls.jsonl> [--limits limits.json] [--json] [--ci]');
const load = (p) => { try { return readFileSync(p, 'utf8'); } catch { die(`cannot read ${p}`); } };
let limits = {}; if (li >= 0) try { limits = JSON.parse(load(argv[li + 1])); } catch (e) { die(`limits file: ${e.message}`); }
let bad = 0; // a line cut off by a killed process is skipped and counted
const lines = load(file).split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { bad++; return null; } }).filter(Boolean);
const calls = [...new Map(lines.map((c, i) => [c.id ?? `line${i}`, c])).values()] // limit-watch writes a call twice: started, then finished
  .map((c) => (c.host ? c : { ...c, host: '/' + (c.path || '/').split('/')[1], start: c.t, end: c.t + (c.ms ?? 0) }))
  .map((c) => ({ ...c, end: c.end ?? Infinity })).filter((c) => Number.isFinite(c.start)).sort((a, b) => a.start - b.start);
if (!calls.length) die('no calls in the log. Was the app started with limit-watch, and did it call anything?');

const peakRate = (l, ms) => { let i = 0, top = 0; for (let j = 0; j < l.length; j++) { while (l[j].start - l[i].start >= ms) i++; top = Math.max(top, j - i + 1); } return top; };
const peakOpen = (l) => { let n = 0, top = 0; for (const [, d] of l.flatMap((c) => [[c.start, 1], [c.end, -1]]).sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]))) { n += d; top = Math.max(top, n); } return top; };
const waitMs = (v, at) => { if (v == null) return 0; const n = Number(v); return Number.isFinite(n) ? n * 1000 : Math.max(0, Date.parse(v) - at) || 0; };
const group = (l, f) => l.reduce((m, c) => m.set(f(c), [...(m.get(f(c)) || []), c]), new Map());

const report = [];
const hosts = [...group(calls, (c) => c.host)];
const parts = Object.keys(limits).filter((k) => !k.startsWith('/') && k.includes('/')).map((k) => [k, calls.filter((c) => (c.host + (c.group || '') + '/').startsWith(k.replace(/\/?$/, '/')))]).filter(([, l]) => l.length);
const unused = Object.keys(limits).filter((k) => !hosts.some(([h]) => h === k) && !parts.some(([p]) => p === k));
for (const [host, all] of [...hosts, ...parts]) {
  const lim = limits[host] || null;
  if (!lim && parts.some(([p]) => p.startsWith(host + '/'))) continue; // its endpoints are reported on their own
  for (const [key, l] of group(all, (c) => (lim?.per === 'account' ? 'account' : c.key ?? 'none'))) {
    const refused = l.filter((c) => c.status === 429), last = Math.max(...l.map((c) => (Number.isFinite(c.end) ? c.end : c.start)));
    const spanMs = Math.max(last - l[0].start, 1);
    // Sent after a refusal had come back, and before the wait it asked for was over.
    const blocks = refused.map((r) => [r.end, r.end + waitMs(r.retryAfter, r.end)]).filter(([a, b]) => b > a);
    const tooSoon = l.filter((c) => blocks.some(([a, b]) => c.start > a && c.start < b - 50)).length;
    const rates = (lim?.rates || []).map((r) => { const peak = peakRate(l, r.seconds * 1000); const windows = Math.max(spanMs / (r.seconds * 1000), 1);
      return { allowed: r.requests, seconds: r.seconds, peak, over: peak > r.requests, usedPercent: Math.round((100 * (l.length - refused.length)) / (r.requests * windows)) }; });
    const open = peakOpen(l), said = l.findLast((c) => c.limits)?.limits ?? null;
    const row = { vendor: host, key, calls: l.length, processes: new Set(l.map((c) => c.pid ?? 0)).size, spanMs, rates, peakPerSecond: peakRate(l, 1000), peakAtOnce: open, allowedAtOnce: lim?.concurrent ?? null,
      overAtOnce: lim?.concurrent ? open > lim.concurrent : false, refused: refused.length, sentBeforeWaitWasOver: tooSoon, failed: l.filter((c) => c.error || c.status >= 500).length, neverFinished: l.filter((c) => c.end === Infinity).length, vendorHeaders: said };
    row.verdict = !lim ? 'NO LIMIT GIVEN' : row.overAtOnce || rates.some((r) => r.over) ? 'OVER' : rates.some((r) => r.peak > r.allowed * 0.9) || (lim.concurrent && open === lim.concurrent && refused.length) ? 'NO HEADROOM' : 'INSIDE';
    report.push(row);
  }
}
const over = report.some((r) => r.verdict === 'OVER');
if (argv.includes('--json')) console.log(JSON.stringify({ calls: calls.length, unreadableLines: bad, limitsWithNoCalls: unused, report }, null, 2));
else { if (unused.length) console.log(`no calls seen for: ${unused.join(', ')} (check the name, or that the run reached it)`);
  if (bad) console.log(`${bad} unreadable line(s) skipped`);
  for (const r of report) {
    console.log(`${r.verdict.padEnd(14)} ${r.vendor} · key ${r.key} · ${r.calls} calls in ${(r.spanMs / 1000).toFixed(1)}s from ${r.processes} process(es)`);
    for (const t of r.rates) console.log(`    rate     allowed ${t.allowed} per ${t.seconds}s · peak ${t.peak}${t.over ? `  ← ${(t.peak / t.allowed).toFixed(1)}× too many` : ''} · ${t.usedPercent}% of the allowance used by calls that got through`);
    if (!r.rates.length) console.log(`    rate     peak ${r.peakPerSecond} in one second (no limit to compare with)`);
    console.log(`    at once  ${r.allowedAtOnce ? `allowed ${r.allowedAtOnce} · ` : ''}peak ${r.peakAtOnce}${r.overAtOnce ? '  ← too many' : ''}`);
    if (r.refused) console.log(`    refused  ${r.refused} (429) · ${r.sentBeforeWaitWasOver} call(s) sent before the asked-for wait was over`);
    if (r.failed || r.neverFinished) console.log(`    failed   ${r.failed} · never finished ${r.neverFinished}`);
    if (r.vendorHeaders) console.log(`    vendor   ${Object.entries(r.vendorHeaders).map(([k, v]) => `${k}: ${v}`).join(' · ')}`); } }
process.exit(argv.includes('--ci') && over ? 1 : 0);
