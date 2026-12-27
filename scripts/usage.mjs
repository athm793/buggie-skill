#!/usr/bin/env node
// buggie — usage: what this session is running right now, with CPU, GPU and RAM, and the totals for the machine.
//
//   node usage.mjs            printed by collect.mjs --status too, at every check for dead agents
//
// Subagents run inside Claude, so they have no figure of their own: the commands they run are listed under the session.
// Processes are listed on Linux and macOS; on Windows only the totals. CPU is a share of the whole machine.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus, freemem, totalmem } from 'node:os';
import { pathToFileURL } from 'node:url';

const cores = cpus().length; const gb = (b) => `${(b / 2 ** 30).toFixed(1)} GB`; const size = (b) => (b >= 2 ** 30 ? gb(b) : `${Math.round(b / 2 ** 20)} MB`);
const ticks = () => cpus().reduce((a, c) => { const t = Object.values(c.times).reduce((x, y) => x + y, 0); return { all: a.all + t, idle: a.idle + c.times.idle }; }, { all: 0, idle: 0 });
// Keys and passwords given on a command line are never printed.
export const mask = (s) => s.replace(/\s+/g, ' ').replace(/((?:key|token|secret|password|passwd|pwd|auth\w*|bearer)["']?[=: ]+["']?)[^\s"']+/gi, '$1***').replace(/:\/\/[^/\s@]+@/g, '://***@');
const ps = () => { const r = spawnSync('ps', ['-eo', 'pid=,ppid=,rss=,pcpu=,args='], { encoding: 'utf8', maxBuffer: 2 ** 26 }); return (r.stdout || '').split('\n').map((l) => l.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+([\d.]+)\s+(.*)$/)).filter(Boolean).map((m) => ({ pid: +m[1], ppid: +m[2], ram: +m[3] * 1024, cpu: +m[4] / cores, args: m[5] })); };
const used = (pid) => { try { const f = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').pop().split(' '); return +f[11] + +f[12]; } catch { return null; } };
export const nameOf = (args) => (args.startsWith('[') ? args : args.split(' ')[0].split('/').pop());

export async function usage() {
  const out = ['Usage right now:']; const before = process.platform === 'win32' ? [] : ps(); const t0 = ticks(), p0 = new Map(before.map((p) => [p.pid, used(p.pid)])), at = Date.now(); await new Promise((r) => setTimeout(r, 1000));
  const t1 = ticks(), sec = (Date.now() - at) / 1000; const list = before.filter((p) => p.pid !== process.pid && !p.args.startsWith('ps -eo')).map((p) => { const now = used(p.pid), was = p0.get(p.pid); return now !== null && was !== null ? { ...p, cpu: (now - was) / sec / cores } : p; }); // 100 ticks a second, so ticks/s is a percentage
  const line = (cpu, ram) => `CPU ${cpu.toFixed(1)}% (${((cpu * cores) / 100).toFixed(1)} of ${cores} cores) | RAM ${size(ram)}`; const sum = (a, k) => a.reduce((x, p) => x + p[k], 0);
  if (list.length) { const by = new Map(before.map((p) => [p.pid, p])); let root = null; for (let p = by.get(process.pid); p; p = by.get(p.ppid)) if (/^claude/i.test(nameOf(p.args))) root = p.pid;
    const mine = new Set(root ? [root] : []); for (let grew = true; grew; ) { grew = false; for (const p of list) if (!mine.has(p.pid) && mine.has(p.ppid)) { mine.add(p.pid); grew = true; } }
    const kids = list.filter((p) => mine.has(p.pid) && p.pid !== root).sort((a, b) => b.cpu - a.cpu || b.ram - a.ram); const self = list.find((p) => p.pid === root);
    if (self) out.push(`  This session's Claude, subagents included: ${line(self.cpu, self.ram)}`); else out.push('  This session\'s Claude was not found among the processes.');
    if (kids.length) { out.push(`  Commands and tools it started: ${line(sum(kids, 'cpu'), sum(kids, 'ram'))}`); for (const p of kids.slice(0, 8)) out.push(`    pid ${p.pid} ${nameOf(p.args)}: ${line(p.cpu, p.ram)} | ${mask(p.args).slice(0, 110)}`); if (kids.length > 8) out.push(`    plus ${kids.length - 8} smaller: ${line(sum(kids.slice(8), 'cpu'), sum(kids.slice(8), 'ram'))}`); }
    const apps = new Map(); for (const p of list) if (!mine.has(p.pid)) { const n = nameOf(p.args), a = apps.get(n) || { n, c: 0, cpu: 0, ram: 0 }; a.c++; a.cpu += p.cpu; a.ram += p.ram; apps.set(n, a); }
    out.push('  Heaviest elsewhere on this machine:'); for (const a of [...apps.values()].sort((x, y) => y.ram - x.ram).slice(0, 5)) out.push(`    ${a.n} x${a.c}: ${line(a.cpu, a.ram)}`); }
  const g = spawnSync('nvidia-smi', ['--query-gpu=utilization.gpu,memory.used,memory.total', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 5000 }); const gpu = g.status === 0 ? g.stdout.trim().split('\n').map((l) => { const [u, m, t] = l.split(',').map(Number); return `GPU ${u}%, ${(m / 1024).toFixed(1)} of ${(t / 1024).toFixed(1)} GB video memory`; }).join(' | ') : 'GPU not read (no NVIDIA tool here)';
  out.push(`  Whole machine: CPU ${(100 * (1 - (t1.idle - t0.idle) / Math.max(1, t1.all - t0.all))).toFixed(0)}% | ${gpu} | RAM ${((totalmem() - freemem()) / 2 ** 30).toFixed(1)} of ${gb(totalmem())}`); return out.join('\n');
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) console.log(await usage());
