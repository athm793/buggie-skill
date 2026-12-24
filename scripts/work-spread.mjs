#!/usr/bin/env node
// buggie — work-spread: is work spread evenly over workers, queues and CPU cores?
//
//   node work-spread.mjs <jobs.jsonl|jobs.json> [--workers N] [--slots N] [--json]
//   node work-spread.mjs --cores [seconds] [--pid N] [--json]
//
// The log: one JSON object per line (or one array): id, worker, start, end, and optionally queued,
// queue, tenant. Times are ms or ISO dates, ids unique across the whole log. A worker that runs several
// items at once counts as several slots: pass --slots, or it is worked out from the log. Pass --workers with the configured count: a worker that
// never got anything leaves no trace in the log.
//
// It reports measurements, not verdicts. Reads one file or this machine's CPU counters; changes nothing.
import { readFileSync } from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const AS_JSON = argv.includes('--json');
const num = (name, d) => { const i = argv.indexOf(name); const v = i >= 0 ? Number(argv[i + 1]) : NaN; return Number.isFinite(v) && v > 0 ? v : d; };
const die = (m) => { console.error(`work-spread: ${m}`); process.exit(2); };
const r = (n, d = 1) => Number(n.toFixed(d));

if (argv.includes('--cores')) {
  const secs = num('--cores', 5);
  const snap = () => os.cpus().map((c) => ({ idle: c.times.idle, all: Object.values(c.times).reduce((a, b) => a + b, 0) }));
  const pid = num('--pid', 0);
  // CPU seconds one process has used so far.
  const gone = () => die(`process ${pid} is not running, or ended during the measurement`);
  const used = () => { if (!pid) return null; try {
    if (process.platform === 'win32') { const v = execFileSync('powershell', ['-NoProfile', '-Command', `[Globalization.CultureInfo]::CurrentCulture='en-US'; (Get-Process -Id ${pid}).TotalProcessorTime.TotalSeconds`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); if (!v) gone(); return Number(v); }
    const t = execFileSync('ps', ['-o', 'time=', '-p', String(pid)], { encoding: 'utf8' }).trim().split(/[-:]/).map(Number); const s = t.pop(), m = t.pop() || 0, h = t.pop() || 0, d = t.pop() || 0; return d * 86400 + h * 3600 + m * 60 + s;
  } catch { return gone(); } };
  const p0 = used(), w0 = Date.now(); const a = snap(); await new Promise((ok) => setTimeout(ok, secs * 1000)); const b = snap(); const p1 = used(), pidCores = pid ? r((p1 - p0) / ((Date.now() - w0) / 1000), 2) : null;
  const busy = b.map((c, i) => { const all = c.all - a[i].all; return all > 0 ? Math.round(100 * (1 - (c.idle - a[i].idle) / all)) : 0; });
  let limit = null; // the container's own CPU limit, when there is one
  try { const [q, p] = readFileSync('/sys/fs/cgroup/cpu.max', 'utf8').trim().split(' '); if (q !== 'max') limit = r(Number(q) / Number(p), 2); } catch { /* not Linux, or no limit */ }
  const out = { seconds: secs, coresOnHost: busy.length, availableParallelism: os.availableParallelism?.() ?? busy.length, containerCpuLimit: limit, busyPercentPerCore: busy,
    coresUsedByPid: pidCores, coresWorthOfWork: r(busy.reduce((x, y) => x + y, 0) / 100), note: 'Whole machine, every program included. The system moves a busy thread between cores, so read the total, not single cores.' };
  if (AS_JSON) console.log(JSON.stringify(out, null, 2));
  else { console.log(`CPU over ${secs}s: ${out.coresWorthOfWork} cores' worth of work on ${out.coresOnHost} cores${limit ? ` (this container may use ${limit})` : ''}`);
    if (pid) console.log(`  process ${pid}: ${pidCores} cores' worth (child processes not included)`);
    console.log(`  per core %: ${busy.join(' ')}`); console.log(`  ${out.note}`); }
  process.exit(0);
}

const file = argv.find((x, i) => !x.startsWith('--') && !['--workers', '--slots'].includes(argv[i - 1]));
if (!file) die('usage: work-spread.mjs <jobs.jsonl> [--workers N] [--json] | --cores [seconds]');
let raw; try { raw = readFileSync(file, 'utf8').trim(); } catch { die(`cannot read ${file}`); }
let rows; try { rows = raw.startsWith('[') ? JSON.parse(raw) : raw.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { die(`not JSON lines: ${e.message}`); }
const time = (v) => (typeof v === 'number' ? v : /^\d+(\.\d+)?$/.test(v) ? Number(v) : Date.parse(v));
const jobs = rows.map((j) => ({ id: String(j.id), worker: String(j.worker), queue: j.queue ?? 'default', tenant: j.tenant ?? null, queued: j.queued == null ? null : time(j.queued), start: time(j.start), end: time(j.end) }))
  .filter((j) => Number.isFinite(j.start) && Number.isFinite(j.end) && j.end >= j.start);
const skipped = rows.length - jobs.length;
if (!jobs.length) die('no usable rows: each needs id, worker, start and end');

// ---------- workers and slots ----------
const by = (list, key) => list.reduce((m, j) => m.set(j[key], [...(m.get(j[key]) || []), j]), new Map());
const peak = (list) => { let n = 0, top = 0; for (const [, d] of list.flatMap((j) => [[j.start, 1], [j.end, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1])) { n += d; top = Math.max(top, n); } return Math.max(top, 1); };
const groups = by(jobs, 'worker');
const seenSlots = Math.max(...[...groups.values()].map(peak)), slotsEach = num('--slots', seenSlots);
const workers = Math.max(num('--workers', 0), groups.size);
const slots = workers * slotsEach;
const t0 = Math.min(...jobs.map((j) => j.queued ?? j.start)), t1 = Math.max(...jobs.map((j) => j.end)), wall = Math.max(t1 - t0, 1);
const per = [...groups].map(([worker, l]) => ({ worker, items: l.length, busyMs: r(l.reduce((a, j) => a + j.end - j.start, 0), 0) }));
for (let i = per.length; i < workers; i++) per.push({ worker: `(never used ${i - groups.size + 1})`, items: 0, busyMs: 0 });
per.sort((a, b) => b.busyMs - a.busyMs); for (const p of per) p.busyPercent = Math.round((100 * p.busyMs) / (wall * slotsEach));
const work = per.reduce((a, p) => a + p.busyMs, 0), mean = work / workers;
const longest = Math.max(...jobs.map((j) => j.end - j.start));

// ---------- idle while work waits: free slots × time, counted only up to the number of items waiting ----------
let idleWhileWaiting = null;
if (jobs.every((j) => j.queued != null)) {
  const ev = jobs.flatMap((j) => [[j.queued, 1, 0], [j.start, -1, 1], [j.end, 0, -1]]).sort((a, b) => a[0] - b[0]);
  let waiting = 0, running = 0, last = ev[0][0]; idleWhileWaiting = 0;
  for (const [t, w, n] of ev) { idleWhileWaiting += (t - last) * Math.min(Math.max(waiting, 0), Math.max(slots - running, 0)); last = t; waiting += w; running += n; }
}
const pct = (l, p) => { const s = [...l].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]); };
const waits = (key) => Object.fromEntries([...by(jobs.filter((j) => j.queued != null && j[key] != null), key)].map(([k, l]) => { const w = l.map((j) => j.start - j.queued); return [k, { items: l.length, p50: pct(w, 50), p95: pct(w, 95) }]; }));
const seen = by(jobs, 'id');
// The soonest any schedule could finish: the work shared equally, or the longest single item, whichever is more.
const idealMs = Math.max(work / slots, longest);
const out = { items: jobs.length, skippedRows: skipped, workers, slotsPerWorker: slotsEach, mostAtOnceOnOneWorker: seenSlots, wallMs: r(wall, 0), idealMs: r(idealMs, 0), timesIdeal: r(wall / idealMs, 2),
  busiestVsAverage: r(per[0].busyMs / Math.max(mean, 1), 2), workersNeverUsed: per.filter((p) => !p.items).length, idleWhileWaitingMs: idleWhileWaiting === null ? null : r(idleWhileWaiting, 0),
  longestItemMs: r(longest, 0), longestItemSetsFinish: longest > work / slots, ranMoreThanOnce: [...seen.values()].filter((l) => l.length > 1).length, perWorker: per, waitByQueue: waits('queue'), waitByTenant: waits('tenant') };
if (AS_JSON) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }
const s = (ms) => (ms >= 1000 ? `${r(ms / 1000)}s` : `${Math.round(ms)}ms`);
console.log(`${out.items} items · ${workers} workers × ${slotsEach} at once${skipped ? ` · ${skipped} rows skipped (missing or bad times)` : ''}`);
if (seenSlots > slotsEach) console.log(`  one worker ran ${seenSlots} at once: more than configured, so the limit is not where it should be`);
console.log(`  finished in ${s(wall)}; the same work spread perfectly: ${s(idealMs)} (${out.timesIdeal}×)${out.longestItemSetsFinish ? '. One item sets that floor: split it' : ''}`);
console.log(`  busiest worker: ${out.busiestVsAverage}× the average${out.workersNeverUsed ? ` · ${out.workersNeverUsed} worker(s) never got anything` : ''}`);
console.log(idleWhileWaiting === null ? '  idle while work waited: unknown (no "queued" time in the log)' : `  idle while work waited: ${s(idleWhileWaiting)} of worker time`);
if (out.ranMoreThanOnce) console.log(`  ${out.ranMoreThanOnce} item(s) ran more than once (retry or duplicate: check B3)`);
for (const p of per.slice(0, 16)) console.log(`    ${p.worker.padEnd(18)} ${String(p.items).padStart(5)} items  busy ${s(p.busyMs).padStart(7)}  ${String(p.busyPercent).padStart(3)}%`);
for (const [label, w] of [['queue', out.waitByQueue], ['tenant', out.waitByTenant]]) if (Object.keys(w).length > 1) for (const [k, v] of Object.entries(w).slice(0, 12)) console.log(`  wait, ${label} ${k}: p50 ${s(v.p50)} · p95 ${s(v.p95)} (${v.items} items)`);
