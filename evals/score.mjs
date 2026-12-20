#!/usr/bin/env node
// buggie evals — score one /buggie run against a fixture's answer key.
//
//   node score.mjs <run-copy-dir> [--expected <path/to/expected.json>] [--json]
//
// <run-copy-dir> is the COPY of a fixture that /buggie was run on (so .buggie/ lands in the
// copy, never in the fixture). Reads <dir>/.buggie/findings-latest.json and, if present,
// <dir>/.buggie/root-causes.json. expected.json defaults to <dir>/expected.json.
//
// A planted bug counts as found when an actionable finding (not baselined) sits in one of
// its files, mentions one of its keywords in claim/evidence/fix, and meets its severity.
// Every other MEDIUM+ finding is a possible false alarm unless it mentions an
// "acceptable_noise" keyword (real but out-of-scope issues such as rate limiting).

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const dir = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--expected');
if (!dir) { console.error('usage: score.mjs <run-copy-dir> [--expected file] [--json]'); process.exit(2); }
const ei = argv.indexOf('--expected');
const expectedPath = ei >= 0 ? argv[ei + 1] : join(dir, 'expected.json');
const AS_JSON = argv.includes('--json');

const read = (p, d) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return d; } };
const expected = read(expectedPath, null);
if (!expected) { console.error(`cannot read ${expectedPath}`); process.exit(2); }
const latestPath = join(dir, '.buggie', 'findings-latest.json');
if (!existsSync(latestPath)) { console.error(`no ${latestPath}: run /buggie on this copy first`); process.exit(2); }

const latest = read(latestPath, []);
const findings = (Array.isArray(latest) ? latest : latest.findings || []).filter((f) => !f.baselineStatus);
const causesRaw = read(join(dir, '.buggie', 'root-causes.json'), null);
const causes = causesRaw ? (Array.isArray(causesRaw) ? causesRaw : causesRaw.causes || []) : [];

const SEV = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
const norm = (s) => String(s || '').replace(/\\/g, '/').toLowerCase();
const text = (f) => norm([f.claim, f.evidence, f.fix, f.impact, f.trigger].join(' '));
const inFiles = (f, files) => files.some((x) => norm(f.file).endsWith(norm(x)));
const mentions = (t, words) => words.some((w) => t.includes(norm(w)));

const used = new Set();
const hits = (expected.must_find || []).map((m) => {
  const f = findings.find((f) => inFiles(f, m.files) && mentions(text(f), m.keywords) && (SEV[f.severity] || 0) >= (SEV[m.min_severity || 'LOW'] || 1));
  if (f) used.add(f);
  const lowSev = !f && findings.find((f) => inFiles(f, m.files) && mentions(text(f), m.keywords));
  return { id: m.id, found: !!f, by: f ? `${f.fingerprint} ${f.severity}${f.variant_of ? ' (twin of ' + f.variant_of + ')' : ''}` : '', note: lowSev ? `found at ${lowSev.severity}, below ${m.min_severity}` : '' };
});

const wrongly = (expected.must_not_find || []).map((m) => {
  const f = findings.find((f) => inFiles(f, m.files) && mentions(text(f), m.keywords) && (SEV[f.severity] || 0) >= 2);
  if (f) used.add(f);
  return { id: m.id, flagged: !!f, by: f ? `${f.fingerprint} ${f.severity}: ${f.claim}` : '' };
});

const noiseWords = expected.acceptable_noise || [];
const extras = findings.filter((f) => !used.has(f) && (SEV[f.severity] || 0) >= 2);
const falseAlarms = extras.filter((f) => !mentions(text(f), noiseWords));
const noise = extras.length - falseAlarms.length;

let twins = null;
if (expected.expect_twins) {
  const n = findings.filter((f) => f.variant_of).length;
  twins = { found: n, required: expected.expect_twins.min_twins, ok: n >= expected.expect_twins.min_twins };
}

let cluster = null;
if (expected.expect_cluster) {
  const c = causes.find((c) => (c.members || []).length >= expected.expect_cluster.min_members &&
    mentions(norm([c.title, c.mechanism, c.systemic_fix].join(' ')), expected.expect_cluster.keywords));
  cluster = { ok: !!c, by: c ? `${c.id}: ${c.title} (${c.members.length} members)` : `${causes.length} cluster(s) written, none matched` };
}

const found = hits.filter((h) => h.found).length;
const total = hits.length;
const checks = [
  ...hits.map((h) => h.found),
  ...wrongly.map((w) => !w.flagged),
  ...(twins ? [twins.ok] : []),
  ...(cluster ? [cluster.ok] : []),
];
const passed = checks.filter(Boolean).length;
const result = {
  scenario: expected.scenario,
  recall: total ? `${found}/${total}` : 'n/a (clean fixture)',
  hits, wronglyFlagged: wrongly, twins, cluster,
  falseAlarms: falseAlarms.map((f) => `${f.fingerprint} ${f.severity} ${f.file}: ${f.claim}`),
  acceptedNoise: noise,
  score: `${passed}/${checks.length} checks, ${falseAlarms.length} false alarm(s)`,
};

if (AS_JSON) { console.log(JSON.stringify(result, null, 2)); process.exit(0); }
console.log(`\n${expected.scenario}\n`);
for (const h of hits) console.log(`  ${h.found ? 'FOUND ' : 'MISSED'}  ${h.id}${h.by ? '  — ' + h.by : ''}${h.note ? '  (' + h.note + ')' : ''}`);
for (const w of wrongly) console.log(`  ${w.flagged ? 'WRONG ' : 'QUIET '}  ${w.id}${w.by ? '  — ' + w.by : ''}`);
if (twins) console.log(`  ${twins.ok ? 'TWINS ' : 'NO-TWIN'} ${twins.found} finding(s) carry variant_of (need ${twins.required})`);
if (cluster) console.log(`  ${cluster.ok ? 'CAUSE ' : 'NOCAUSE'} ${cluster.by}`);
for (const f of result.falseAlarms) console.log(`  FALSE?  ${f}`);
console.log(`\n  ${result.score} · ${noise} other real-but-out-of-scope finding(s) not counted\n`);
