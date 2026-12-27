#!/usr/bin/env node
// buggie — collect: writes each agent's result to a file. Most specialists can't write files themselves, and copying
// results by hand drops the COVERAGE records. This reads them from the agents' own transcripts.
//
//   node collect.mjs <runDir> S1=<agentId> D1=<agentId> ...        saves <runDir>/agents/S1.json ... and remembers the ids
//   node collect.mjs <runDir>                                       again, for everyone it knows
//   node collect.mjs <runDir> --status [--silent 5]                who is working, finished or silent; with CPU, GPU and RAM; saves nothing
//   options: --to <folder inside the run, default agents; also skeptic, fixes, review>  --only S1,D1  --transcripts <dir>
// Exit 1 while any agent has no result yet. With --status: exit 1 when one is silent or more than three are working.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { usage } from './usage.mjs';

const argv = process.argv.slice(2); const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const pos = argv.filter((a, i) => !a.startsWith('--') && !['--to', '--only', '--transcripts', '--silent'].includes(argv[i - 1])); const run = pos[0];
if (!run) { console.error('usage: collect.mjs <runDir> LABEL=agentId ...'); process.exit(2); }
// Each folder has its own list, so fixers don't land among the finders.
const mapFile = join(run, 'agents.map.json'); const all = existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, 'utf8')) : {}; const known = (all[opt('--to') || 'agents'] ??= {}); for (const p of pos.slice(1)) { const [l, id] = p.split('='); if (id) known[l] = id.replace(/^agent-/, ''); }
const to = join(run, opt('--to') || 'agents'); mkdirSync(to, { recursive: true }); writeFileSync(mapFile, JSON.stringify(all, null, 1));

// Transcripts: <projects>/<project>/<session>/subagents/**/agent-<id>.jsonl. Newest sessions are found first by looking for the ids.
const paths = new Map(); const status = argv.includes('--status'); const want = new Set((status ? Object.values(all) : [known]).flatMap((k) => Object.values(k))); const look = (dir, depth) => { let es = []; try { es = readdirSync(dir, { withFileTypes: true }); } catch { return; } for (const e of es) { if (e.isDirectory()) { if (depth) look(join(dir, e.name), depth - 1); } else { const m = e.name.match(/^agent-(.+)\.jsonl$/); if (m && want.has(m[1])) paths.set(m[1], join(dir, e.name)); } } };
look(opt('--transcripts') || join(homedir(), '.claude', 'projects'), 4);

// Agents write invalid escapes, and sometimes words around the JSON.
export function parse(text) { const tries = []; for (const [a, b] of [['[', ']'], ['{', '}']]) { const i = text.indexOf(a), j = text.lastIndexOf(b); if (i >= 0 && j > i) tries.push([i, text.slice(i, j + 1)]); } tries.sort((x, y) => x[0] - y[0]);
  for (const [, s] of tries) for (const f of [(x) => x, (x) => x.replace(/\\`/g, '`').replace(/\\(?!["\\/bfnrtu])/g, '\\\\')]) try { const v = JSON.parse(f(s)); if (v && typeof v === 'object' && (!Array.isArray(v) || !v.length || typeof v[0] === 'object')) return v; } catch {} return null; }

// An answer comes as text, or through a tool call. A message from the main thread after it means the agent was resumed.
const answerOf = (b) => (b.name === 'StructuredOutput' ? { v: b.input } : b.name === 'SubagentHandback' ? { v: parse(String(b.input?.message ?? '')) } : null);
if (status) { const limit = Number(opt('--silent') || 5); let working = 0, silent = 0;
  for (const [folder, ids] of Object.entries(all)) for (const [label, id] of Object.entries(ids)) { const name = folder === 'agents' ? label : `${folder}/${label}`; const p = paths.get(id); if (!p) { console.log(`${name}: no transcript for ${id}`); silent++; continue; }
    let done = false; for (const line of readFileSync(p, 'utf8').split('\n')) { let m; try { m = JSON.parse(line); } catch { continue; } const c = m.message?.content; const bs = Array.isArray(c) ? c : c ? [{ type: 'text', text: String(c) }] : [];
      for (const b of bs) { if (m.type === 'user' && b.type === 'text') done = false; else if (m.type === 'assistant' && b.type === 'text' && b.text.trim()) done = !!parse(b.text); else if (m.type === 'assistant' && b.type === 'tool_use') done = !!answerOf(b); } }
    const quiet = Math.floor((Date.now() - statSync(p).mtimeMs) / 60000); if (done) console.log(`${name}: finished`); else if (quiet >= limit) { silent++; console.log(`${name}: SILENT for ${quiet} min (${id}). Dead, paused, or waiting for a long command: look before stopping it`); } else { working++; console.log(`${name}: working, last wrote ${quiet} min ago`); } }
  console.log(`${working} working, ${silent} silent${working > 3 ? '. MORE THAN THREE: pause the extras' : ''}`); console.log(await usage()); process.exit(silent || working > 3 ? 1 : 0); }

let missing = 0; const only = opt('--only')?.split(','); if (!Object.keys(known).some((l) => !only || only.includes(l))) { console.error(`nobody to collect for ${to}: check the labels and --to`); process.exit(2); }
for (const [label, id] of Object.entries(known)) { if (only && !only.includes(label)) continue; const p = paths.get(id); if (!p) { console.log(`${label}: no transcript for ${id}`); missing++; continue; }
  let best = null, last = null, wrote = null; for (const line of readFileSync(p, 'utf8').split('\n')) { let m; try { m = JSON.parse(line); } catch { continue; } if (m.type !== 'assistant') continue; for (const b of m.message?.content || []) { if (b.type === 'text' && b.text.trim()) last = { v: parse(b.text) }; else if (b.type === 'tool_use') { last = answerOf(b); if (b.name === 'Write' && /\.json$/.test(b.input?.file_path || '')) { const v = parse(String(b.input.content)); if (v && (v.findings || v.results || v.verdicts || v.files_touched || (Array.isArray(v) && v.some((f) => f.type === 'COVERAGE' || f.claim || f.verdict)))) wrote = v; } } } }
  // Only the last thing it said is its answer: a plan or a fixture written on the way is not. A result file counts once it has stopped working.
  best = last?.v || (last && wrote) || null;
  if (!best) { console.log(`${label}: not finished, or no JSON in its answer`); missing++; continue; }
  // Who answered goes in the file, so fix-gate can tell a fixer from a reviewer.
  if (Array.isArray(best)) { const c = best.find((f) => f.type === 'COVERAGE'); if (c) c.agent_id = id; } else best.agent_id = id;
  writeFileSync(join(to, `${label}.json`), JSON.stringify(best, null, 1)); const list = Array.isArray(best) ? best : best.findings || best.results || []; const c = {}; for (const f of list) if (f.severity) c[f.severity] = (c[f.severity] || 0) + 1;
  console.log(`${label}: ${Object.entries(c).map(([k, n]) => `${n} ${k}`).join(', ') || `${list.length} records`}${Array.isArray(best) && !/skeptic/.test(to) && !best.some((f) => f.type === 'COVERAGE') ? '  NO COVERAGE RECORD: ask for it' : ''}`); }
process.exit(missing ? 1 : 0);
