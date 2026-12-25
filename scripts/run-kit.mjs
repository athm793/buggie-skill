#!/usr/bin/env node
// buggie — run-kit: the parts of a run that were being rebuilt, or counted, by hand.
//
//   node run-kit.mjs new <root>             makes .buggie/run-<stamp>/ with its folders, the agents' brief and the fixers' brief
//   node run-kit.mjs crew <runDir>          prints the crew lines of the config block from roster.json, count included
//   node run-kit.mjs verdicts <runDir>      applies the skeptics' verdicts: agents/ + skeptic/ -> verified/, which is what gets merged
//   node run-kit.mjs left <runDir>          every test record the agents left behind, for the main thread to delete by id
//
// roster.json: { "crew": [{ "label": "S1", "agent": "security-engineer", "why": "...", "files": "..." }], "not": [{ "agent": "...", "why": "..." }] }
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [cmd, where] = process.argv.slice(2); const die = (m) => { console.error(m); process.exit(2); }; if (!where) die('usage: run-kit.mjs new <root> | crew <runDir> | verdicts <runDir> | left <runDir>');
const json = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { die(`${p}: ${e.message}`); } };

if (cmd === 'new') { const d = new Date(), p = (n) => String(n).padStart(2, '0'); const run = resolve(where, '.buggie', `run-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`);
  for (const f of ['agents', 'evidence', 'screens', 'skeptic', 'fixes', 'review']) mkdirSync(join(run, f), { recursive: true }); const T = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates');
  for (const f of ['BRIEF.md', 'FIX-BRIEF.md']) if (!existsSync(join(run, f))) copyFileSync(join(T, f), join(run, f)); if (!existsSync(join(run, 'roster.json'))) writeFileSync(join(run, 'roster.json'), JSON.stringify({ crew: [], not: [] }, null, 1)); console.log(run);
} else if (cmd === 'crew') { const r = json(join(where, 'roster.json')); const crew = r.crew || []; const dup = crew.map((c) => c.label).filter((l, i, a) => a.indexOf(l) !== i); if (dup.length) die(`two agents share a label: ${dup.join(', ')}`); const no = crew.filter((c) => !c.why); if (no.length) die(`no reason given for: ${no.map((c) => c.label).join(', ')}`);
  console.log(crew.length ? `  Crew:        ${crew.length} specialist${crew.length === 1 ? '' : 's'}` : '  Crew:        none, one agent does everything in turn (--solo)'); for (const c of crew) console.log(`    ${String(c.label).padEnd(5)} ${c.agent.padEnd(24)} ${c.why}`); for (const n of r.not || []) console.log(`    not staffed: ${n.agent}, ${n.why}`);
} else if (cmd === 'verdicts') { // One verdict per claim per skeptic: { id, verdict, reason, severity_adjustment }. agents/ is never changed, so this can run again.
  const said = new Map(); for (const f of readdirSync(join(where, 'skeptic')).filter((x) => x.endsWith('.json'))) { const a = json(join(where, 'skeptic', f)); for (const v of Array.isArray(a) ? a : a.verdicts || [a]) { const id = v.id || v.fingerprint; if (id && v.verdict) said.set(id, [...(said.get(id) || []), { ...v, by: f.replace('.json', '') }]); } }
  const rows = (f) => { const a = json(join(where, 'agents', f)); return (Array.isArray(a) ? a : a.findings || []).map((x) => (x?.severity && !x.claim && (x.title || x.summary) ? { ...x, claim: x.title || x.summary } : x)); }; // as findings-merge reads them
  const owners = new Map(); for (const f of readdirSync(join(where, 'agents')).filter((x) => x.endsWith('.json'))) { for (const x of rows(f)) if (x.id && x.claim) owners.set(x.id, [...(owners.get(x.id) || []), f]); }
  const twice = [...owners].filter(([, o]) => o.length > 1); if (twice.length) die(`the same id on two findings, so a verdict would hit both: ${twice.map(([i, o]) => `${i} in ${o.join(' and ')}`).join('; ')}. Give each agent its own label in its ids.`);
  const LV = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], dropped = [], open = [], used = new Set(); const n = { CONFIRMED: 0, UNVERIFIED: 0 }; mkdirSync(join(where, 'verified'), { recursive: true });
  for (const f of readdirSync(join(where, 'agents')).filter((x) => x.endsWith('.json'))) { const keep = [];
    for (const x of rows(f)) { const vs = said.get(x.id); if (!vs) { if (x.claim && String(x.severity).toUpperCase() !== 'LOW' && x.is_defect !== false) open.push(`${x.id || '(no id)'} ${x.severity} in ${f}`); keep.push(x); continue; } used.add(x.id); x.severity = String(x.severity || 'MEDIUM').toUpperCase();
      const no = vs.filter((v) => v.verdict === 'REFUTED').length, yes = vs.filter((v) => v.verdict === 'UPHELD').length; const why = vs.map((v) => `[${v.by}: ${v.verdict}] ${v.reason || ''}`).join(' | '); if (no > vs.length / 2) { dropped.push({ ...x, refuted_by: why }); continue; }
      x.confidence = yes > vs.length / 2 ? 'CONFIRMED' : 'UNVERIFIED'; n[x.confidence]++; const moves = vs.filter((v) => v.severity_adjustment === 'raise').length - vs.filter((v) => v.severity_adjustment === 'lower').length; const own = vs.find((v) => v.by === 'main')?.severity_adjustment; const dir = own ? { raise: 1, lower: -1 }[own] || 0 : Math.abs(moves) > vs.length / 2 ? Math.sign(moves) : 0; if (dir) { x.severity_was = x.severity; x.severity = LV[Math.max(0, Math.min(3, LV.indexOf(x.severity) + dir))]; }
      x.evidence = `${x.evidence || ''}\n${why}`; keep.push(x); }
    writeFileSync(join(where, 'verified', f), JSON.stringify(keep, null, 1)); }
  writeFileSync(join(where, 'refuted.json'), JSON.stringify(dropped, null, 1)); console.log(`${n.CONFIRMED} confirmed, ${n.UNVERIFIED} unverified (undecided, or the skeptics disagree), ${dropped.length} refuted (kept in refuted.json). Merge ${join(where, 'verified')}`);
  const lost = [...said.keys()].filter((k) => !used.has(k)); if (lost.length) console.log(`VERDICTS WITH NO FINDING, ids don't match: ${lost.join(', ')}`); if (open.length) console.log(`NOT JUDGED: ${open.join('; ')}`); if (lost.length || open.length) process.exitCode = 1;
} else if (cmd === 'left') { const rows = new Map(), vague = []; const dir = join(where, 'agents'); let silent = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) { const a = json(join(dir, f)); const cov = (Array.isArray(a) ? a : [a.coverage || a]).filter((x) => x?.type === 'COVERAGE' || x?.left_behind); if (!cov.some((c) => Array.isArray(c.left_behind))) silent.push(f.replace('.json', '')); for (const c of cov) for (const l of c.left_behind || []) { if (!l.where || !l.id || /[%*]/.test(l.id)) vague.push(`${f}: ${JSON.stringify(l)}`); else rows.set(l.where, new Set([...(rows.get(l.where) || []), String(l.id)])); } }
  writeFileSync(join(where, 'left-behind.json'), JSON.stringify(Object.fromEntries([...rows].map(([k, v]) => [k, [...v]])), null, 1)); for (const [k, v] of rows) console.log(`${k}: ${[...v].join(', ')}`); if (!rows.size) console.log('Nothing reported as left behind.'); if (silent.length) console.log(`Said nothing about clean-up: ${silent.join(', ')}. Look for their test names before deleting anything.`); for (const v of vague) console.log(`NOT AN EXACT ID, don't delete by it: ${v}`); if (vague.length) process.exitCode = 1;
} else die(`unknown command ${cmd}`);
