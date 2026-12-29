#!/usr/bin/env node
// buggie — findings-merge: deterministic fingerprinting, cross-agent dedupe,
// baseline reconciliation, and cross-run diff for a crew fan-out.
//
// The model must never compute fingerprints by hand — that is exactly where
// cross-run identity drifts and "the same bug" gets a new ID every run.
//
//   node findings-merge.mjs <project-root> --in <dir-of-agent-json>  [--json] [--ci] [--dry]
//   cat combined.json | node findings-merge.mjs <project-root> --stdin [--json]
//
// --in <dir>   every *.json file in the dir is one agent's output (filename = agent name),
//              each either a bare array of findings or {findings:[...]}.
// --stdin      one JSON value: an array of findings (each may carry "agent"),
//              or an object mapping agent name -> array.
// --feature F02   one feature of a feature-by-feature run: only this feature's findings are replaced and compared;
//              the other features' stay in findings-latest.json
// --dry        do not write .buggie/findings-latest.json
// --ci         exit 1 if any actionable (non-baselined) CRITICAL/HIGH survives
// --causes <f> root-causes.json ([{id,title,mechanism,systemic_fix,members:[fingerprint]}]):
//              checks every member exists, attaches root_cause to members, lists unclustered
//
// Requires Node 18+. No dependencies.

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { summarise as summariseLearnings } from './learnings.mjs';

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const VALUE_FLAGS = new Set(['--in', '--causes', '--feature']);
const positional = argv.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.has(argv[i - 1]));
const ROOT = positional[0] ? positional[0].replace(/\\/g, '/').replace(/\/$/, '') : '.';
const inDirIdx = argv.indexOf('--in');
const IN_DIR = inDirIdx >= 0 ? argv[inDirIdx + 1] : null;
const AS_JSON = flags.has('--json');
const CI = flags.has('--ci');
const DRY = flags.has('--dry');
const STATE = join(ROOT, '.buggie');
const FEATURE = argv.includes('--feature') ? argv[argv.indexOf('--feature') + 1] : null;
const causesIdx = argv.indexOf('--causes');
const CAUSES = causesIdx >= 0 ? argv[causesIdx + 1] : null;

const SEV_RANK = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
const CONF_RANK = { CONFIRMED: 3, PROBABLE: 2, UNVERIFIED: 1 };
const TYPE_PREFIX = {
  BUG: 'BUG', SEC: 'SEC', UI: 'UI', SMELL: 'SMELL', ARCH: 'ARCH',
  PERF: 'PERF', A11Y: 'A11Y', MOBILE: 'MOB', PM: 'PM', DOC: 'DOC',
};

const STOPWORDS = new Set(
  ('a an and are as at be but by can could does for from has have if in into is it its may might must no not of on or should ' +
   'that the their then there these this to when which while will with without would you your it\'s')
    .split(' ')
);

// ---------- helpers ----------

const norm = (s) => String(s ?? '').replace(/\\/g, '/').trim();

// Content words, crudely stemmed to a 4-char prefix. Crude beats clever here:
// two specialists describe one defect as "escalate privileges" and "privilege
// escalation", and a 4-char prefix collapses escalate/escalation/escalating to
// the same token where a real stemmer's edge cases would not be worth the code.
function claimWords(claim) {
  const words = norm(claim)
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    .map((w) => w.slice(0, 4));
  return new Set(words);
}

function claimKey(claim) {
  // Sorted subset, for the fingerprint. Stable across reruns as long as the
  // claim's wording is roughly stable; heavy rewording DOES mint a new id, which
  // is the honest cost of anchoring identity to a natural-language claim.
  return [...claimWords(claim)].sort().slice(0, 6).join('-');
}

function fingerprint(f) {
  const parts = [
    String(f.type || 'BUG').toUpperCase(),
    String(f.category || '').toLowerCase(),
    norm(f.file).toLowerCase(),
    norm(f.anchor).toLowerCase(),
    claimKey(f.claim),
  ].join('|');
  const h = createHash('sha1').update(parts).digest('hex').slice(0, 4);
  const prefix = TYPE_PREFIX[String(f.type || '').toUpperCase()] || 'BUG';
  return `${prefix}-${h}`;
}

// Jaccard overlap on the FULL stemmed word sets — used only to decide whether two
// findings already sharing file + anchor + category are the same issue. That shared
// bucket is a strong prior, so the threshold is deliberately generous (0.3): the
// cost of a missed merge (the same bug reported twice, inflating the count) is
// higher than the cost of a wrong merge (two issues on one symbol, whose evidence
// is concatenated and still both visible).
function overlap(a, b) {
  const A = claimWords(a);
  const B = claimWords(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / new Set([...A, ...B]).size;
}

function readJson(path, fallback) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; }
}

// ---------- input ----------

function collectInput() {
  const out = [];
  if (flags.has('--stdin')) {
    let raw = '';
    try { raw = readFileSync(0, 'utf8'); } catch { raw = ''; }
    const parsed = raw.trim() ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      for (const f of parsed) out.push({ agent: f.agent || 'unknown', finding: f });
    } else if (parsed && typeof parsed === 'object') {
      for (const [agent, arr] of Object.entries(parsed)) {
        for (const f of (Array.isArray(arr) ? arr : arr?.findings || [])) out.push({ agent, finding: f });
      }
    }
    return out;
  }
  if (!IN_DIR) {
    console.error('findings-merge: need --in <dir> or --stdin');
    process.exit(2);
  }
  let files = [];
  try { files = readdirSync(IN_DIR).filter((f) => extname(f) === '.json'); } catch {
    console.error(`findings-merge: cannot read --in dir: ${IN_DIR}`);
    process.exit(2);
  }
  const left = new Map(); // records that aren't findings (signatures, promises): said out loud, in case one was
  for (const file of files) {
    const agent = basename(file, '.json');
    const parsed = readJson(join(IN_DIR, file), null);
    if (!parsed) { console.error(`findings-merge: skipping unparseable ${file}`); continue; }
    const arr = (Array.isArray(parsed) ? parsed : parsed.findings || []).filter((f) => { if (!f || typeof f !== 'object') return false; if (/^(COVERAGE|TASK_CHECK)$/i.test(f.type || '')) return true; f.claim ||= f.title || f.summary; return !!(f.claim && f.severity) || (left.set(file, (left.get(file) || 0) + 1), false); });
    for (const f of arr) out.push({ agent, finding: f });
  }
  for (const [file, n] of left) console.error(`findings-merge: ${n} record(s) in ${file} have no claim or no severity and were left out`);
  return out;
}

// ---------- merge ----------

const raw = collectInput();

// COVERAGE records ride the same channel as findings; split them out.
const coverage = [];
const taskChecks = [];
const candidates = [];
for (const { agent, finding } of raw) {
  if (!finding || typeof finding !== 'object') continue;
  // Phase 0.8 task checks are a record about the change, not a finding.
  if (String(finding.type).toUpperCase() === 'TASK_CHECK') { taskChecks.push({ agent, items: finding.items || [], extra: finding.extra || [] }); continue; }
  if (String(finding.type).toUpperCase() === 'COVERAGE') {
    // Keep the whole record: depth, promises_checked, executed, journey, signature stats.
    const { type, ...rest } = finding;
    const rec = { agent, covered: [], skipped: [], depth: [], promises_checked: [], executed: [], ...rest };
    // Agents sometimes answer with { "O1": "finding (server.mjs …)" } or a bare string. Take it as it is meant: one odd record must not lose the run.
    const list = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => (x && typeof x === 'object' ? { question: k, ...x } : { question: k, answer: String(x) })) : v ? [v] : []);
    for (const k of ['covered', 'skipped', 'depth', 'promises_checked', 'executed']) rec[k] = list(rec[k]);
    rec.depth = rec.depth.map((d) => (typeof d === 'string' ? { answer: d } : d)).filter(Boolean).map((d) => (d.cite ? d : { ...d, cite: /[\w./-]+\.[a-z]{1,5}\b(?::\w+)?/i.exec(d.answer || '')?.[0] || '' }));
    coverage.push(rec);
  } else {
    candidates.push({ agent, ...finding });
  }
}

const buckets = new Map(); // `${category}|${file}|${anchor}` -> merged[]
for (const f of candidates) {
  const key = [
    String(f.category || '').toLowerCase(),
    norm(f.file).toLowerCase(),
    norm(f.anchor).toLowerCase(),
  ].join('|');
  if (!buckets.has(key)) buckets.set(key, []);
  const bucket = buckets.get(key);

  const twin = bucket.find((m) => overlap(m.claim, f.claim) >= 0.3);
  if (twin) {
    // Same defect, seen by two specialists. Keep the strongest reading of it — and
    // when the incoming record rates it higher, adopt ITS framing wholesale. The
    // specialist who saw the worse consequence understood the defect better, and a
    // CRITICAL wearing the MEDIUM finder's claim and type reads as a mismatch.
    if ((SEV_RANK[f.severity] || 0) > (SEV_RANK[twin.severity] || 0)) {
      twin.severity = f.severity;
      twin.type = f.type || twin.type;
      twin.claim = f.claim || twin.claim;
      twin.impact = f.impact || twin.impact;
      twin.fix = f.fix || twin.fix;
      twin.trigger = f.trigger || twin.trigger;
    }
    if ((CONF_RANK[f.confidence] || 0) > (CONF_RANK[twin.confidence] || 0)) twin.confidence = f.confidence;
    if (!twin.agents.includes(f.agent)) twin.agents.push(f.agent);
    if (f.evidence && !twin.evidence.includes(f.evidence)) {
      twin.evidence += `\n— corroborated by ${f.agent}: ${f.evidence}`;
    }
    if (!twin.fix && f.fix) twin.fix = f.fix;
    twin.corroboration = twin.agents.length;
  } else {
    bucket.push({
      ...f,
      agent: undefined,
      agents: [f.agent],
      corroboration: 1,
      severity: f.severity || 'MEDIUM',
      confidence: f.confidence || 'UNVERIFIED',
      evidence: f.evidence || '',
    });
  }
}

let merged = [...buckets.values()].flat();
for (const f of merged) f.fingerprint = fingerprint(f);

// A collision inside one bucket means two genuinely different claims hashed the
// same; disambiguate rather than silently dropping one.
const seen = new Map();
for (const f of merged) {
  const n = (seen.get(f.fingerprint) || 0) + 1;
  seen.set(f.fingerprint, n);
  if (n > 1) f.fingerprint = `${f.fingerprint}${String.fromCharCode(96 + n)}`; // -> BUG-a3f9b
}

merged.sort(
  (a, b) =>
    (SEV_RANK[b.severity] || 0) - (SEV_RANK[a.severity] || 0) ||
    (CONF_RANK[b.confidence] || 0) - (CONF_RANK[a.confidence] || 0) ||
    b.corroboration - a.corroboration ||
    a.fingerprint.localeCompare(b.fingerprint)
);

// ---------- baseline + cross-run diff ----------

const baselineRaw = readJson(join(STATE, 'baseline.json'), []);
const baselineList = Array.isArray(baselineRaw) ? baselineRaw : baselineRaw.entries || [];
const baseline = new Map(baselineList.map((e) => [e.fingerprint, e]));

// Project learnings (learnings.mjs): reported so the debrief can say which ones still hold.
const learnings = summariseLearnings(ROOT);

const prev = readJson(join(STATE, 'findings-latest.json'), []);
const prevList = Array.isArray(prev) ? prev : prev.findings || [];
const otherFeatures = FEATURE ? prevList.filter((e) => e.feature !== FEATURE) : [];
if (FEATURE) for (const f of merged) f.feature = FEATURE;
const prevSet = new Map(prevList.map((e) => [e.fingerprint, e]));

const actionable = [];
const accepted = [];
for (const f of merged) {
  const b = baseline.get(f.fingerprint);
  if (b && (b.status === 'accepted' || b.status === 'wontfix')) {
    f.baselineStatus = b.status;
    f.baselineNote = b.note || '';
    accepted.push(f);
    continue;
  }
  f.isNew = !prevSet.has(f.fingerprint);
  f.isRegression = !!(b && b.status === 'fixed');
  actionable.push(f);
}

const currentSet = new Set(merged.map((f) => f.fingerprint));
const resolved = prevList.filter((e) => !currentSet.has(e.fingerprint) && !otherFeatures.includes(e));

const summary = {
  total: merged.length,
  actionable: actionable.length,
  accepted: accepted.length,
  new: actionable.filter((f) => f.isNew).length,
  stillOpen: actionable.filter((f) => !f.isNew).length,
  resolved: resolved.length,
  regressions: actionable.filter((f) => f.isRegression).length,
  critical: actionable.filter((f) => f.severity === 'CRITICAL').length,
  high: actionable.filter((f) => f.severity === 'HIGH').length,
  corroborated: actionable.filter((f) => f.corroboration > 1).length,
  agents: [...new Set(raw.map((r) => r.agent))].sort(),
  firstRun: prevList.length === 0,
  learnings: { total: learnings.total, holds: learnings.holds, unchecked: learnings.unchecked, stale: learnings.stale },
};


// ---------- twin families, promises, depth ----------

// A twin names its parent by fingerprint (or a temp id the signature used). Group them.
const byFp = new Map(merged.map((f) => [f.fingerprint, f]));
const families = new Map();
for (const f of actionable) {
  if (!f.variant_of) continue;
  const parent = String(f.variant_of);
  if (!families.has(parent)) families.set(parent, []);
  families.get(parent).push(f.fingerprint);
}
const twinFamilies = [...families.entries()].map(([parent, twins]) => ({
  parent, parentFound: byFp.has(parent), twins,
}));

const PROMISE_RANK = { unchecked: 0, kept: 1, broken: 2 }; // the strongest result wins
const promiseState = new Map();
const setPromise = (id, r) => {
  const res = PROMISE_RANK[r] !== undefined ? r : 'unchecked';
  if ((PROMISE_RANK[res]) >= (PROMISE_RANK[promiseState.get(id)] ?? -1)) promiseState.set(id, res);
};
for (const c of coverage) for (const p of c.promises_checked || []) if (p && p.id) setPromise(String(p.id), p.result);
for (const f of actionable) if (f.promise) setPromise(String(f.promise), 'broken');
const promises = { kept: [], broken: [], unchecked: [] };
for (const [id, r] of [...promiseState.entries()].sort()) (promises[r] || promises.unchecked).push(id);
const ledger = readJson(join(STATE, 'promises.json'), null);
const ledgerIds = ledger ? (Array.isArray(ledger) ? ledger : ledger.promises || []).map((p) => p.id).filter(Boolean) : [];
for (const id of ledgerIds) if (!promiseState.has(id)) promises.unchecked.push(id);

const depth = coverage.flatMap((c) => (c.depth || []).map((d) => ({ agent: c.agent, ...d })));
const uncitedDepth = depth.filter((d) => !d.cite || !String(d.cite).trim()).length;

summary.twinFamilies = twinFamilies.length;
summary.twins = twinFamilies.reduce((n, t) => n + t.twins.length, 0);
summary.promises = { kept: promises.kept.length, broken: promises.broken.length, unchecked: promises.unchecked.length };
summary.depthEntries = depth.length;
summary.uncitedDepth = uncitedDepth;
summary.executedBy = coverage.filter((c) => (c.executed || []).length).map((c) => c.agent);

// ---------- root causes ----------

let rootCauses = null;
if (CAUSES) {
  const file = existsSync(CAUSES) ? CAUSES : join(ROOT, CAUSES); // a path like .buggie/root-causes.json is meant from the app's folder
  if (!existsSync(file)) { console.error(`findings-merge: no such file: ${CAUSES}`); process.exit(2); }
  const raw = readJson(file, null);
  const list = Array.isArray(raw) ? raw : raw?.causes || [];
  if (!raw) console.error(`findings-merge: cannot read --causes ${CAUSES}`);
  const actionableFp = new Map(actionable.map((f) => [f.fingerprint, f]));
  const claimed = new Map();
  const clusters = list.map((c) => {
    const members = (c.members || []).map(String);
    const missing = members.filter((m) => !actionableFp.has(m));
    const dupes = members.filter((m) => claimed.has(m));
    for (const m of members) if (actionableFp.has(m) && !claimed.has(m)) {
      claimed.set(m, c.id);
      actionableFp.get(m).root_cause = c.id;
    }
    const found = members.filter((m) => actionableFp.has(m));
    const worst = found.map((m) => actionableFp.get(m).severity).sort((a, b) => (SEV_RANK[b] || 0) - (SEV_RANK[a] || 0))[0] || null;
    const problems = [];
    if (found.length < 2) problems.push('fewer than 2 real members');
    if (!c.mechanism || !String(c.mechanism).trim()) problems.push('no mechanism named');
    if (missing.length) problems.push(`unknown fingerprints: ${missing.join(', ')}`);
    if (dupes.length) problems.push(`already in another cluster: ${dupes.join(', ')}`);
    return { ...c, members: found, size: found.length, worst, valid: problems.length === 0, problems };
  });
  clusters.sort((a, b) => (SEV_RANK[b.worst] || 0) - (SEV_RANK[a.worst] || 0) || b.size - a.size);
  const unclustered = actionable.filter((f) => !claimed.has(f.fingerprint)).map((f) => f.fingerprint);
  rootCauses = { clusters, unclustered };
  summary.rootCauses = clusters.filter((c) => c.valid).length;
  summary.unclustered = unclustered.length;
}

// Saved last, so each finding carries its root cause.
if (!DRY) {
  try {
    if (!existsSync(STATE)) mkdirSync(STATE, { recursive: true });
    writeFileSync(join(STATE, 'findings-latest.json'), JSON.stringify([...otherFeatures.filter((e) => !currentSet.has(e.fingerprint)), ...merged], null, 2));
  } catch (e) {
    console.error(`findings-merge: could not write state (${e.message}) — continuing`);
  }
}

// ---------- output ----------

const taskCheck = taskChecks.length ? (() => {
  const items = taskChecks.flatMap((t) => t.items);
  const n = (st) => items.filter((i) => String(i.status).toLowerCase() === st).length;
  return { items, extra: taskChecks.flatMap((t) => t.extra), done: n('done'), partly: n('partly'), missing: n('missing'), cantTell: items.length - n('done') - n('partly') - n('missing') };
})() : null;
if (taskCheck && !DRY) { try { writeFileSync(join(STATE, 'task-check.json'), JSON.stringify(taskCheck, null, 2)); } catch {} }

const result = { summary, actionable, accepted, resolved, coverage, twinFamilies, promises, rootCauses, taskCheck };

if (AS_JSON) {
  console.log(JSON.stringify(result, null, 2));
} else {
  const C = {
    red: (s) => `\x1b[31m${s}\x1b[0m`, yellow: (s) => `\x1b[33m${s}\x1b[0m`,
    green: (s) => `\x1b[32m${s}\x1b[0m`, dim: (s) => `\x1b[2m${s}\x1b[0m`,
    bold: (s) => `\x1b[1m${s}\x1b[0m`,
  };
  const paint = (sev) => (sev === 'CRITICAL' || sev === 'HIGH' ? C.red(sev) : sev === 'MEDIUM' ? C.yellow(sev) : C.dim(sev));
  console.log(C.bold(`\nMERGED FINDINGS — ${summary.agents.length} agents, ${summary.total} findings`));
  console.log(
    summary.firstRun
      ? C.dim('  first run — no baseline to diff against')
      : `  NEW: ${summary.new} | STILL OPEN: ${summary.stillOpen} | RESOLVED: ${summary.resolved} | ` +
        (summary.regressions ? C.red(`REGRESSIONS: ${summary.regressions}`) : 'REGRESSIONS: 0')
  );
  console.log(C.dim(`  ${summary.corroborated} corroborated by 2+ specialists · ${summary.accepted} suppressed by baseline\n`));
  for (const f of actionable) {
    const tags = [
      f.isRegression ? C.red('REGRESSION') : null,
      f.isNew && !summary.firstRun ? 'NEW' : null,
      f.corroboration > 1 ? `×${f.corroboration} agents` : null,
    ].filter(Boolean).join(' ');
    console.log(`${C.bold(f.fingerprint)}  ${paint(f.severity)}  ${C.dim(f.confidence)}  ${tags}`);
    console.log(`  ${f.claim}`);
    console.log(C.dim(`  ${f.file || '(no file)'}${f.anchor ? `:${f.anchor}` : ''}  [${(f.agents || []).join(', ')}]\n`));
  }
  if (rootCauses) {
    console.log(C.bold('ROOT CAUSES'));
    for (const c of rootCauses.clusters) {
      console.log(`  ${c.id}  ${c.valid ? '' : C.red('[invalid: ' + c.problems.join('; ') + '] ')}${c.title || ''}  (${c.size} findings, worst ${c.worst || '-'})`);
    }
    console.log(C.dim(`  ${rootCauses.unclustered.length} finding(s) fit no cluster
`));
  }
  if (twinFamilies.length) {
    console.log(C.bold('TWIN FAMILIES'));
    for (const t of twinFamilies) console.log(`  ${t.parent}${t.parentFound ? '' : C.dim(' (parent not in this merge)')} + ${t.twins.length} twin(s): ${t.twins.join(', ')}`);
    console.log('');
  }
  if (promiseState.size || ledgerIds.length) {
    console.log(`PROMISES  kept ${promises.kept.length} · ${promises.broken.length ? C.red('broken ' + promises.broken.length) : 'broken 0'} · unchecked ${promises.unchecked.length}`);
  }
  console.log(C.dim(`DEPTH     ${depth.length} entries (${uncitedDepth} without a cite) · executed by: ${summary.executedBy.join(', ') || 'nobody'}\n`));
  if (taskCheck) console.log(`TASK      ${taskCheck.items.length} asked: done ${taskCheck.done} · partly ${taskCheck.partly} · ${taskCheck.missing ? C.red('missing ' + taskCheck.missing) : 'missing 0'} · can\'t tell ${taskCheck.cantTell} · extra ${taskCheck.extra.length}`);
  if (learnings.total) console.log(`LEARNINGS ${learnings.total} (${learnings.holds} hold, ${learnings.unchecked} unchecked${learnings.stale.length ? ', ' + C.red('stale: ' + learnings.stale.join(' ')) : ''})`);
  if (accepted.length) console.log(C.dim(`${accepted.length} previously-accepted finding(s) suppressed via baseline.json`));
  if (resolved.length) console.log(C.green(`${resolved.length} finding(s) resolved since last run`));
}

if (CI && (summary.critical > 0 || summary.high > 0)) process.exit(1);
process.exit(0);
