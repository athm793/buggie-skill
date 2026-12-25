#!/usr/bin/env node
// buggie — tunnel: one ssh tunnel to a private copy, shared by the whole crew and looked after. The main thread starts it.
// A plain "ssh -f -N -L" went silent with 20 agents on it and never came back, so each opened its own.
//
//   node tunnel.mjs start --ssh user@host --map 3100:127.0.0.1:3100[,3200:127.0.0.1:3200] --health http://localhost:3100/ [--state file]
//       stays in the foreground: run it as a background task. Checks every 10 s; after 3 failures it replaces its own ssh.
//   node tunnel.mjs status [--state file]      node tunnel.mjs stop [--state file]
//   node tunnel.mjs find 3100                  ssh processes that forward this port, by command line. netstat can name a parent
//                                              that is already gone while its child holds the port. Stop the exact PID it prints.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const argv = process.argv.slice(2), cmd = argv[0]; const opt = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const STATE = opt('--state', join(tmpdir(), 'buggie-tunnel.json')); const EVERY = Number(opt('--every', 10000)); const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const load = () => { try { return JSON.parse(readFileSync(STATE, 'utf8')); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
function processes() { if (process.platform === 'win32') { const t = execFileSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Where-Object { $_.CommandLine } | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress'], { encoding: 'utf8', maxBuffer: 1 << 27 }); return [].concat(JSON.parse(t)).map((p) => ({ pid: p.ProcessId, line: p.CommandLine })); }
  return execFileSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n').map((l) => { const m = l.trim().match(/^(\d+)\s+(.*)$/); return { pid: Number(m[1]), line: m[2] }; }); }

if (cmd === 'find') { const port = argv[1]; const hit = processes().filter((p) => /(^|[\\/"])ssh(\.exe)?["\s]/i.test(p.line) && new RegExp(`-\\w*L\\s*"?(?:[\\w.*[\\]:]+:)?${port}:`).test(p.line)); for (const p of hit) console.log(`${p.pid}  ${p.line.slice(0, 200)}`); if (!hit.length) console.log(`no ssh forwards ${port}`); process.exit(hit.length ? 0 : 1); }
if (cmd === 'status') { const s = load(); if (!s) { console.log('no tunnel'); process.exit(1); } const up = alive(s.pid) && s.healthy; console.log(`${up ? 'UP' : 'DOWN'}  ${s.map}  restarts ${s.restarts}  last good answer ${s.lastOk || 'never'}`); process.exit(up ? 0 : 1); }
if (cmd === 'stop') { const s = load(); if (!s) { console.log('no tunnel'); process.exit(0); } const all = processes(); // a PID can be reused: stop it only while it is still this tunnel
  for (const [pid, mark] of [[s.pid, 'tunnel.mjs'], [s.ssh, s.map.split(',')[0]]]) { const p = all.find((x) => x.pid === pid); if (p && p.line.includes(mark)) { try { process.kill(pid); console.log(`stopped ${pid}`); } catch {} } } if (existsSync(STATE)) unlinkSync(STATE); process.exit(0); }
if (cmd !== 'start' || !opt('--ssh') || !opt('--map') || !opt('--health')) { console.error('usage: tunnel.mjs start --ssh user@host --map 3100:127.0.0.1:3100 --health http://localhost:3100/ | status | stop | find <port>'); process.exit(2); }

const old = load(); if (old && alive(old.pid) && processes().some((p) => p.pid === old.pid && p.line.includes('tunnel.mjs'))) { console.error(`a tunnel is already running (PID ${old.pid}, ${old.map}). Use it, or stop it first.`); process.exit(1); }
const s = { pid: process.pid, ssh: null, map: opt('--map'), restarts: -1, healthy: false, lastOk: null }; const save = () => writeFileSync(STATE, JSON.stringify(s)); let child = null, ending = false;
const end = () => { ending = true; try { child?.kill(); } catch {} if (load()?.pid === process.pid) try { unlinkSync(STATE); } catch {} process.exit(0); }; process.on('SIGINT', end); process.on('SIGTERM', end);
const up = () => { s.restarts++; const [bin, ...pre] = opt('--ssh-command', 'ssh').split('|'); child = spawn(bin, [...pre, '-N', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3', ...s.map.split(',').flatMap((m) => ['-L', m]), opt('--ssh')], { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true }); const me = child; s.ssh = child.pid; child.on('error', (e) => console.error(e.message)); child.on('exit', () => { me.gone = true; }); save(); console.log(`${new Date().toISOString()} ssh ${child.pid} started${s.restarts ? ` (restart ${s.restarts})` : ''}`); };
const good = async () => { try { const r = await fetch(opt('--health'), { signal: AbortSignal.timeout(Math.min(8000, EVERY)), redirect: 'manual' }); await r.body?.cancel(); return r.status < 502; } catch { return false; } };
let bad = 0, wait = 1000; up(); await sleep(Math.min(3000, EVERY));
while (!ending) { const ok = !child.gone && await good(); if (ok) { bad = 0; wait = 1000; s.lastOk = new Date().toISOString(); } else bad++; if (s.healthy !== ok) { s.healthy = ok; console.log(`${new Date().toISOString()} ${ok ? 'answering' : 'not answering'}`); } save();
  if (child.gone || bad >= 3) { if (!child.gone) { child.kill(); await sleep(500); } await sleep(wait); wait = Math.min(wait * 2, 30000); bad = 0; up(); await sleep(Math.min(3000, EVERY)); } else await sleep(ok ? EVERY : Math.min(3000, EVERY)); }
