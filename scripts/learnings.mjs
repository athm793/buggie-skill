#!/usr/bin/env node
// learnings.mjs — what buggie has learned about THIS project, so the same false alarm isn't raised and
// argued again on every run. Stored in <root>/.buggie/learnings.jsonl, one JSON object per line.
//
//   node learnings.mjs <root> list [--json]
//   node learnings.mjs <root> check [--json]          which learnings still hold (their cited code exists)
//   node learnings.mjs <root> add --kind <k> --rule "<text>" --why "<text>" [--file f --anchor a]
//                                [--applies "<glob or area>"] [--by user|run] [--confidence 1-10]
//
// kind:  not-a-bug   a pattern that looks wrong here and isn't, and why (cite the guard that makes it safe)
//        house-rule  a convention of this project agents should judge against
//        tooling     how to build, run, log in or test this project
//
// A learning is EVIDENCE, never a filter. It is handed to hunters and skeptics; it never removes a finding
// by itself. A learning whose cited file or anchor is gone is STALE and must not be relied on.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export function learningsPath(root) { return join(root, '.buggie', 'learnings.jsonl'); }

export function loadLearnings(root) {
  const p = learningsPath(root);
  if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l, i) => {
    try { return JSON.parse(l); } catch { return { id: `line-${i + 1}`, invalid: true, raw: l.slice(0, 120) }; }
  });
}

// A learning holds while its cited code is still there. Without a cite it can't be checked: "unchecked".
export function checkLearning(root, l) {
  if (l.invalid) return 'invalid';
  if (!l.file) return 'unchecked';
  const p = join(root, l.file);
  if (!existsSync(p)) return 'stale';
  if (l.anchor && !readFileSync(p, 'utf8').includes(l.anchor)) return 'stale';
  return 'holds';
}

export function summarise(root) {
  const list = loadLearnings(root).map((l) => ({ ...l, status: checkLearning(root, l) }));
  const count = (s) => list.filter((l) => l.status === s).length;
  return { total: list.length, holds: count('holds'), unchecked: count('unchecked'), stale: list.filter((l) => l.status === 'stale').map((l) => l.id), invalid: count('invalid'), list };
}

// ---------- CLI ----------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [root = '.', cmd = 'list', ...rest] = process.argv.slice(2);
  const opt = (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
  const asJson = rest.includes('--json');

  if (cmd === 'add') {
    const kind = opt('kind'), rule = opt('rule'), why = opt('why');
    if (!['not-a-bug', 'house-rule', 'tooling'].includes(kind) || !rule || !why) {
      console.error('learnings add: need --kind not-a-bug|house-rule|tooling, --rule and --why'); process.exit(2);
    }
    const entry = {
      id: 'L-' + createHash('sha1').update(kind + rule).digest('hex').slice(0, 6),
      kind, rule, why, file: opt('file') || null, anchor: opt('anchor') || null, applies: opt('applies') || null,
      by: opt('by') || 'run', confidence: Number(opt('confidence') || (opt('by') === 'user' ? 10 : 6)),
      added: new Date().toISOString().slice(0, 10),
    };
    if (loadLearnings(root).some((l) => l.id === entry.id)) { console.log(`already known: ${entry.id}`); process.exit(0); }
    mkdirSync(join(root, '.buggie'), { recursive: true });
    appendFileSync(learningsPath(root), JSON.stringify(entry) + '\n');
    console.log(`added ${entry.id}: ${rule}`);
    process.exit(0);
  }

  if (cmd === 'drop') {
    const id = rest[0];
    const kept = loadLearnings(root).filter((l) => l.id !== id);
    writeFileSync(learningsPath(root), kept.map((l) => JSON.stringify(l)).join('\n') + (kept.length ? '\n' : ''));
    console.log(`removed ${id}`);
    process.exit(0);
  }

  const s = summarise(root);
  if (asJson) { console.log(JSON.stringify(s, null, 2)); process.exit(0); }
  console.log(`\nLEARNINGS  ${s.total} total · ${s.holds} hold · ${s.unchecked} unchecked · ${s.stale.length} stale${s.invalid ? ` · ${s.invalid} unreadable` : ''}\n`);
  for (const l of s.list) {
    if (l.invalid) { console.log(`  ?        unreadable line: ${l.raw}`); continue; }
    const mark = l.status === 'stale' ? 'STALE    ' : l.status === 'holds' ? 'holds    ' : 'unchecked';
    console.log(`  ${mark} ${l.id}  [${l.kind}, by ${l.by}, ${l.confidence}/10]  ${l.rule}`);
    console.log(`            why: ${l.why}${l.file ? `  (${l.file}${l.anchor ? ` · "${l.anchor}"` : ''})` : ''}`);
  }
  if (cmd === 'check' && s.stale.length) process.exit(1);
}
