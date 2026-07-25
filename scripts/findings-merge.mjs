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
// --dry        do not write .buggie/findings-latest.json
// --ci         exit 1 if any actionable (non-baselined) CRITICAL/HIGH survives
//
// Requires Node 18+. No dependencies.

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { createHash } from 'node:crypto';

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const positional = argv.filter((a) => !a.startsWith('--'));
const ROOT = positional[0] ? positional[0].replace(/\\/g, '/').replace(/\/$/, '') : '.';
const inDirIdx = argv.indexOf('--in');
const IN_DIR = inDirIdx >= 0 ? argv[inDirIdx + 1] : null;
const AS_JSON = flags.has('--json');
const CI = flags.has('--ci');
const DRY = flags.has('--dry');
const STATE = join(ROOT, '.buggie');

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
  for (const file of files) {
    const agent = basename(file, '.json');
    const parsed = readJson(join(IN_DIR, file), null);
    if (!parsed) { console.error(`findings-merge: skipping unparseable ${file}`); continue; }
    const arr = Array.isArray(parsed) ? parsed : parsed.findings || [];
    for (const f of arr) out.push({ agent, finding: f });
  }
  return out;
}

// ---------- merge ----------

const raw = collectInput();

// COVERAGE records ride the same channel as findings; split them out.
const coverage = [];
const candidates = [];
for (const { agent, finding } of raw) {
  if (!finding || typeof finding !== 'object') continue;
  if (String(finding.type).toUpperCase() === 'COVERAGE') {
    coverage.push({ agent, covered: finding.covered || [], skipped: finding.skipped || [] });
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

const prev = readJson(join(STATE, 'findings-latest.json'), []);
const prevList = Array.isArray(prev) ? prev : prev.findings || [];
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
const resolved = prevList.filter((e) => !currentSet.has(e.fingerprint));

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
};

if (!DRY) {
  try {
    if (!existsSync(STATE)) mkdirSync(STATE, { recursive: true });
    writeFileSync(join(STATE, 'findings-latest.json'), JSON.stringify(merged, null, 2));
  } catch (e) {
    console.error(`findings-merge: could not write state (${e.message}) — continuing`);
  }
}

// ---------- output ----------

const result = { summary, actionable, accepted, resolved, coverage };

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
  if (accepted.length) console.log(C.dim(`${accepted.length} previously-accepted finding(s) suppressed via baseline.json`));
  if (resolved.length) console.log(C.green(`${resolved.length} finding(s) resolved since last run`));
}

if (CI && (summary.critical > 0 || summary.high > 0)) process.exit(1);
process.exit(0);
