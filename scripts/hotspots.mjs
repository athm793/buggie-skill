#!/usr/bin/env node
// buggie — hotspots: rank source files by how risky their history says they are.
//
// Bugs gather where code keeps changing and keeps getting fixed. This reads git log once
// and, per file, counts commits, fix commits, distinct authors and recency, then ranks
// files by a risk score. Phase 0.6 of /buggie uses the top of the list to order work,
// double the coverage, and demand depth entries.
//
//   node hotspots.mjs <repo-root> [--since "12 months ago"] [--top 25] [--json] [--dry]
//
// Writes <root>/.buggie/hotspots.json unless --dry. Requires git and Node 18+.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { IGNORE_DIRS } from './lib.mjs';

const argv = process.argv.slice(2);
const VALUE_FLAGS = new Set(['--since', '--top']);
const positional = argv.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.has(argv[i - 1]));
const ROOT = positional[0] || '.';
const opt = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : dflt; };
const SINCE = opt('--since', '12 months ago');
const TOP = Number(opt('--top', 25));
const AS_JSON = argv.includes('--json');
const DRY = argv.includes('--dry');

const SOURCE_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.astro',
  '.py', '.go', '.rs', '.rb', '.java', '.kt', '.php', '.cs', '.swift', '.sql', '.prisma',
  '.css', '.scss',
]);
// Commit subjects that mean "something was broken". Conventional-commit `fix:` and plain words.
const FIX_RE = /\b(fix(e[sd])?|bug|hotfix|revert|regression|broken|crash|patch(ed)?)\b/i;

function git(args) {
  return execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
}

try { git(['rev-parse', '--is-inside-work-tree']); } catch {
  const msg = { error: 'not-a-git-repo', note: 'Phase 0.6 skipped: no history to rank. Fall back to the Phase 1a risk tiers.' };
  console.log(AS_JSON ? JSON.stringify(msg) : msg.note);
  process.exit(0);
}

const SEP_C = '\u001e', SEP_F = '\u001f';
const raw = git(['log', `--since=${SINCE}`, '--no-merges', '--no-renames', '--name-only',
  `--format=${SEP_C}%H${SEP_F}%an${SEP_F}%at${SEP_F}%s`]);

const stats = new Map();
let commits = 0, fixCommits = 0;
const now = Date.now() / 1000;

for (const block of raw.split(SEP_C).filter((b) => b.trim())) {
  const [header, ...files] = block.split('\n');
  const [, author, ts, subject = ''] = header.split(SEP_F);
  const isFix = FIX_RE.test(subject);
  commits++; if (isFix) fixCommits++;
  for (const file of files.map((f) => f.trim()).filter(Boolean)) {
    if (!SOURCE_EXT.has(extname(file).toLowerCase())) continue;
    if (file.split('/').some((part) => IGNORE_DIRS.has(part))) continue;
    if (!stats.has(file)) stats.set(file, { file, commits: 0, fixes: 0, authors: new Set(), last: 0, fixSubjects: [] });
    const s = stats.get(file);
    s.commits++;
    if (isFix) { s.fixes++; if (s.fixSubjects.length < 3) s.fixSubjects.push(subject.slice(0, 90)); }
    s.authors.add(author);
    s.last = Math.max(s.last, Number(ts));
  }
}

// Turn one file's history into a risk score. Higher = read it first, and read it twice.
// Inputs per file: commits, fixes, authors (count), daysSinceLast. Also repo-wide totals.
function riskScore({ commits, fixes, authors, daysSinceLast }, repo) {
  // Churn, fix history, author spread and recency. Tune the weights to your repo.
  const recency = Math.exp(-daysSinceLast / 90);
  return commits + 3 * fixes + 0.5 * authors + 5 * recency;
}

const repo = { commits, fixCommits, files: stats.size };
const rows = [...stats.values()]
  .filter((s) => existsSync(join(ROOT, s.file))) // deleted files are not a risk any more
  .map((s) => {
    const daysSinceLast = Math.round((now - s.last) / 86400);
    const row = { file: s.file, commits: s.commits, fixes: s.fixes, authors: s.authors.size, daysSinceLast, fixSubjects: s.fixSubjects };
    return { ...row, score: Math.round(riskScore(row, repo) * 10) / 10 };
  })
  .sort((a, b) => b.score - a.score || b.fixes - a.fixes || a.file.localeCompare(b.file));

const result = {
  since: SINCE,
  repo,
  reliable: commits >= 50,
  note: commits >= 50 ? '' : `Only ${commits} commits in range: the ranking is noise. Fall back to the Phase 1a risk tiers.`,
  top: rows.slice(0, TOP),
  all: rows.length,
};

if (!DRY) {
  try {
    const dir = join(ROOT, '.buggie');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'hotspots.json'), JSON.stringify({ ...result, ranked: rows }, null, 2));
  } catch (e) { console.error(`hotspots: could not write .buggie/hotspots.json (${e.message})`); }
}

if (AS_JSON) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`HOTSPOTS since ${SINCE}: ${commits} commits (${fixCommits} fixes), ${rows.length} live source files`);
  if (result.note) console.log(`  ${result.note}`);
  for (const r of result.top) {
    console.log(`  ${String(r.score).padStart(6)}  ${r.file}  — ${r.commits} commits, ${r.fixes} fixes, ${r.authors} authors, last ${r.daysSinceLast}d ago`);
  }
}
