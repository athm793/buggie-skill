#!/usr/bin/env node
// buggie — fix-gate: a fix round is over when nothing was lost between fixers and somebody else has checked every change.
//
//   node fix-gate.mjs handoffs <root> --run <runDir>            each half of a fix one fixer left to another: APPLIED or MISSING
//   node fix-gate.mjs split <root> --run <runDir> --base <commit>    one diff per unit in <runDir>/review/, for fresh reviewers
//   node fix-gate.mjs check <root> --run <runDir> --base <commit>    exit 0 only when every handover is applied and every unit's
//                                                                    CURRENT diff was reviewed by someone else and came back clean
//
// Reads <runDir>/fixes/<unit>.json, the fixers' own answers:
//   { "unit": "billing", "files_touched": [...], "handed_off": [{ "to": "schema", "file": "db/schema.sql", "what": "add the column",
//     "look_for": "refunded_at timestamptz" }] }        "gone": "<text>" instead of look_for when the other half is a removal
// A handover without look_for or gone can't be checked, so it counts as missing until someone settles it.
// Reviews are <runDir>/review/<unit>.r1.json, .r2.json ..., as collect.mjs saves them: the reviewer's JSON array, with the diff id
// printed by split as "diff" in its COVERAGE record. Fixer and reviewer are compared by agent id ("agent_id", which collect.mjs writes).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const argv = process.argv.slice(2); const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const [cmd, root = '.'] = argv.filter((a, i) => !a.startsWith('--') && !['--run', '--base'].includes(argv[i - 1])); const run = opt('--run'), base = opt('--base');
if (cmd !== 'handoffs' && !base) { console.error('--base is needed: the commit before the fix round. Without it, fixes that are already committed are invisible.'); process.exit(2); }
if (!['handoffs', 'split', 'check'].includes(cmd) || !run) { console.error('usage: fix-gate.mjs handoffs|split|check <root> --run <runDir> [--base <commit>]'); process.exit(2); }
// Everything is looked at from the top of the repo: a fix in one app often changes a package beside it.
let top = root; try { top = execFileSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { console.error(`${root} is not in a git repo`); process.exit(2); }
const inTop = (f) => { const a = resolve(realpathSync.native(root), f), t = realpathSync.native(top); return relative(t, existsSync(a) || !existsSync(join(t, f)) ? a : join(t, f)).replace(/\\/g, '/'); };
const git = (...a) => execFileSync('git', ['-C', top, ...a], { encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'ignore'] });
const list = (d) => { try { return readdirSync(join(run, d)).filter((f) => f.endsWith('.json')).sort(); } catch { return []; } };
const units = list('fixes').map((f) => { try { let u = JSON.parse(readFileSync(join(run, 'fixes', f), 'utf8')); if (Array.isArray(u) && u.length === 1) [u] = u; if (!u || Array.isArray(u) || !Array.isArray(u.files_touched)) throw new Error('not a fixer\'s answer: it must be one object with a files_touched list'); return { unit: f.replace('.json', ''), files_touched: [], ...u }; } catch (e) { console.error(`${f}: ${e.message}`); process.exit(2); } });
if (!units.length) { console.error(`no fixers' answers in ${join(run, 'fixes')}`); process.exit(2); }
const flat = (s) => s.replace(/\s+/g, ''), times = (t, s) => t.split(flat(s)).length - 1;
const before = (f) => { try { return flat(git('show', `${base}:${inTop(f)}`)); } catch { return ''; } }; // with --base: text that was already there proves nothing

function handoffs() { let left = 0;
  for (const u of units) for (const h of u.handed_off || []) { let state, note = ''; const p = h.file && join(top, inTop(h.file)); const text = p && existsSync(p) ? flat(readFileSync(p, 'utf8')) : null; const sought = h.look_for || h.gone;
    if (h.settled) state = 'SETTLED'; else if (!sought || flat(sought).length < 6) { state = 'MISSING'; note = 'no exact text to look for: check it by hand, then add "settled": "<how>"'; } else if (h.gone && text === null) { let was = false; try { git('cat-file', '-e', `${base || 'HEAD'}:${inTop(h.file)}`); was = true; } catch {} state = was ? 'APPLIED' : 'MISSING'; if (!was) note = `there never was a file ${h.file || '(none given)'}`; } else if (h.gone) { state = text.includes(flat(h.gone)) ? 'MISSING' : 'APPLIED'; if (base && state === 'APPLIED' && !times(before(h.file), h.gone)) { state = 'MISSING'; note = 'that text never was in the file'; } } else if (text === null) { state = 'MISSING'; note = `${h.file || 'file'} doesn't exist`; } else { const now = times(text, h.look_for); state = now ? 'APPLIED' : 'MISSING'; if (now && base && now <= times(before(h.file), h.look_for)) { state = 'MISSING'; note = 'that text was already there before the round: look for something the change adds'; } }
    if (state === 'MISSING') left++; console.log(`  ${state}  ${u.unit} -> ${h.to || '?'}: ${h.what || sought}${h.file ? ` (${h.file})` : ''}${note ? `  [${note}]` : ''}`); }
  console.log(left ? `${left} handover(s) not in the code.` : 'Every handover is in the code.'); return left; }

const names = (...a) => git(...a).split('\0').filter((f) => f && !(f.endsWith('/') && console.log(`  NOT REVIEWED: ${f} is a repo of its own`) === undefined));
const holds = (f) => { const p = join(top, f); if (!existsSync(p)) return '(deleted)'; return statSync(p).isDirectory() ? execFileSync('git', ['-C', p, 'rev-parse', 'HEAD'], { encoding: 'utf8' }) : readFileSync(p, 'utf8'); }; // a folder here is a submodule
// A part's id comes from what its files hold now, so committing them doesn't change it and any edit does.
const idle = []; // a file a fixer lists that is exactly as it was: the edit was lost, or never made
function diffs() { const changed = [...new Set([...names('diff', '--no-renames', '--name-only', '-z', base), ...names('ls-files', '-o', '--exclude-standard', '-z')])].filter((f) => !/(^|\/)\.buggie\//.test(f)); const fresh = new Set(names('ls-files', '-o', '--exclude-standard', '-z')); // -z: names with accents come back as they are
  const owner = new Map(); for (const u of units) for (const f of u.files_touched) { const k = inTop(f); if (owner.has(k) && owner.get(k) !== u.unit) console.log(`  TWO FIXERS changed ${k}: ${owner.get(k)} and ${u.unit}`); owner.set(k, u.unit); }
  for (const [k, unit] of owner) if (!changed.some((c) => c === k || k.startsWith(c + '/'))) { idle.push(k); console.log(`  NOT CHANGED  ${k}: ${unit} says it edited this, but it is as it was (or git ignores it). Make the edit, or correct fixes/${unit}.json`); }
  const by = new Map(); for (const f of changed) { const k = owner.get(f) || 'nobody'; by.set(k, [...(by.get(k) || []), f]); } const out = [];
  for (const [unit, files] of by) { const old = files.filter((f) => !fresh.has(f)); const text = (old.length ? git('diff', '--no-renames', '-U6', base, '--', ...old) : '') + files.filter((f) => fresh.has(f)).map((f) => `\n=== NEW FILE ${f}\n${readFileSync(join(top, f), 'utf8')}`).join(''); if (!text.trim()) { console.error(`no diff came back for ${files.join(', ')}: the gate can't see this change`); process.exit(2); } out.push({ unit, files, text, id: createHash('sha1').update([...files].sort().map((f) => `${f}\n${holds(f)}`).join('\n')).digest('hex').slice(0, 10) }); } return out; }

if (cmd === 'handoffs') process.exit(handoffs() ? 1 : 0);
const parts = diffs();
if (cmd === 'split') { mkdirSync(join(run, 'review'), { recursive: true }); for (const p of parts) { writeFileSync(join(run, 'review', `${p.unit}.diff`), p.text); console.log(`  ${p.unit.padEnd(16)} diff ${p.id}  ${p.files.length} files, ${Math.round(p.text.length / 1024)} KB${p.unit === 'nobody' ? '   changed, but in no fixer\'s list: find out who' : ''}`); } process.exit(0); }
let open = handoffs() + idle.length;
if (!parts.length) { open++; console.log(`  OPEN   nothing has changed since ${base}, so nothing can have been reviewed: is that the commit before the round?`); }
for (const p of parts) { const rounds = list('review').filter((f) => f.startsWith(`${p.unit}.r`)); const last = rounds.sort((a, b) => Number(a.match(/\.r(\d+)\./)?.[1]) - Number(b.match(/\.r(\d+)\./)?.[1])).at(-1); let why = null, r = null; const unit = units.find((u) => u.unit === p.unit), fixer = unit?.agent_id || unit?.fixer;
  if (!last) why = 'nobody has reviewed this change'; else { r = JSON.parse(readFileSync(join(run, 'review', last), 'utf8')); if (Array.isArray(r)) { const c = r.find((f) => f.type === 'COVERAGE') || {}; r = { diff: c.diff, reviewer: c.agent_id || c.reviewer, findings: r }; } else r.reviewer = r.agent_id || r.reviewer; const bad = (r.findings || []).filter((f) => !/^(COVERAGE|TASK_CHECK)$/i.test(f.type || '') && String(f.severity).toUpperCase() !== 'LOW'); if (!Array.isArray(r.findings)) bad.push({ claim: 'the review holds no list of findings' }); if (!r.reviewer || r.reviewer === p.unit || r.reviewer === fixer) why = 'the reviewer must be named, and not be the fixer'; else if (!fixer && p.unit !== 'nobody') why = `nobody recorded who made this fix: collect it with collect.mjs, or add "fixer" to fixes/${p.unit}.json`; else if (p.unit === 'nobody') why = `changed, but in no fixer's list: ${p.files.slice(0, 5).join(', ')}`; else if (r.diff !== p.id) why = `changed since ${last}: review it again (diff is now ${p.id})`; else if (bad.length) why = `${last} found ${bad.length} problem(s): ${bad.map((f) => f.claim).join(' | ').slice(0, 200)}`; }
  if (why) open++; console.log(`  ${why ? 'OPEN ' : 'CLEAN'}  ${p.unit}${why ? `: ${why}` : ` (${last}, by ${r.reviewer})`}`); }
console.log(open ? 'The fix round is not over.' : 'The fix round is over: nothing lost, every change checked by someone else.'); process.exit(open ? 1 : 0);
