#!/usr/bin/env node
// buggie — baseline-green: prove what is already passing BEFORE anyone hunts.
//
// Two jobs, both load-bearing for a crew run:
//   1. Print the honest one-liner: "typecheck clean across N projects, M tests passing".
//   2. Record every PRE-EXISTING failure to .buggie/baseline-green.json, so a specialist
//      cannot report already-broken code as a new finding, and so --fix has a known-good
//      target instead of chasing absolute green.
//
//   node baseline-green.mjs <project-root> [--build] [--no-tests] [--quick] [--json] [--timeout 600000]
//
//   --build      also run each package's build script (slow; off by default)
//   --no-tests   skip test suites
//   --quick      typecheck only
//   --timeout    per-command timeout in ms (default 600000)
//
// Runs the project's own scripts. It writes nothing except .buggie/baseline-green.json.
// Requires Node 18+. No dependencies.

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { IGNORE_DIRS, isWorktree } from './lib.mjs';

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const positional = argv.filter((a) => !a.startsWith('--'));
const ROOT = (positional[0] || '.').replace(/\\/g, '/').replace(/\/$/, '');
const AS_JSON = flags.has('--json');
const QUICK = flags.has('--quick');
const DO_BUILD = flags.has('--build') && !QUICK;
const DO_TESTS = !flags.has('--no-tests') && !QUICK;
const tIdx = argv.indexOf('--timeout');
const TIMEOUT = tIdx >= 0 ? Number(argv[tIdx + 1]) || 600000 : 600000;

const IGNORE = IGNORE_DIRS;
const NPM_PLACEHOLDER = /no test specified/i;

const readJson = (p, fb) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return fb; } };
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };

// ---------- workspace discovery ----------

// Tiny glob: "packages/*" / "apps/**" — '*' matches one segment, '**' matches any depth.
function expandPattern(root, pattern) {
  const segs = pattern.replace(/\\/g, '/').split('/').filter(Boolean);
  let dirs = [root];
  for (const seg of segs) {
    const next = [];
    for (const d of dirs) {
      if (seg === '**') {
        const stack = [d];
        while (stack.length) {
          const cur = stack.pop();
          next.push(cur);
          let entries = [];
          try { entries = readdirSync(cur, { withFileTypes: true }); } catch { continue; }
          for (const e of entries) if (e.isDirectory() && !IGNORE.has(e.name)) stack.push(join(cur, e.name));
        }
      } else if (seg.includes('*')) {
        const re = new RegExp('^' + seg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
        let entries = [];
        try { entries = readdirSync(d, { withFileTypes: true }); } catch { continue; }
        for (const e of entries) if (e.isDirectory() && !IGNORE.has(e.name) && re.test(e.name)) next.push(join(d, e.name));
      } else {
        const c = join(d, seg);
        if (isDir(c)) next.push(c);
      }
    }
    dirs = next;
  }
  return dirs;
}

function pnpmWorkspacePatterns(root) {
  const p = join(root, 'pnpm-workspace.yaml');
  if (!existsSync(p)) return [];
  // Deliberately not a YAML parser — just the `packages:` list, which is all we need.
  const out = [];
  let inPackages = false;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    if (/^packages:/.test(line)) { inPackages = true; continue; }
    if (inPackages) {
      const m = line.match(/^\s*-\s*['"]?([^'"#]+?)['"]?\s*$/);
      if (m) out.push(m[1].trim()); else if (/^\S/.test(line)) break;
    }
  }
  return out;
}

function discoverPackages(root) {
  const found = new Map();
  const add = (dir) => {
    const pkgPath = join(dir, 'package.json');
    if (!existsSync(pkgPath)) return;
    const pkg = readJson(pkgPath, null);
    if (!pkg) return;
    const key = dir.replace(/\\/g, '/');
    if (!found.has(key)) found.set(key, { name: pkg.name || basename(dir), dir: key, pkg });
  };

  add(root);
  const rootPkg = readJson(join(root, 'package.json'), null);

  const patterns = [];
  if (rootPkg?.workspaces) {
    const w = Array.isArray(rootPkg.workspaces) ? rootPkg.workspaces : rootPkg.workspaces.packages || [];
    patterns.push(...w);
  }
  patterns.push(...pnpmWorkspacePatterns(root));
  for (const pat of patterns) for (const d of expandPattern(root, pat)) add(d);

  // No declared workspaces? A repo of sibling projects is still N projects.
  if (patterns.length === 0) {
    let entries = [];
    try { entries = readdirSync(root, { withFileTypes: true }); } catch { entries = []; }
    for (const e of entries) if (e.isDirectory() && !IGNORE.has(e.name) && !isWorktree(join(root, e.name))) add(join(root, e.name));
  }
  return [...found.values()];
}

// ---------- command resolution ----------

function packageManager(dir, root) {
  for (const d of [dir, root]) {
    if (existsSync(join(d, 'pnpm-lock.yaml'))) return 'pnpm';
    if (existsSync(join(d, 'yarn.lock'))) return 'yarn';
    if (existsSync(join(d, 'bun.lockb'))) return 'bun';
  }
  return 'npm';
}

function resolveCommands(entry, root) {
  const s = entry.pkg.scripts || {};
  const pm = packageManager(entry.dir, root);
  const run = (name) => (pm === 'npm' ? `npm run ${name} --silent` : `${pm} run ${name}`);
  const cmds = {};

  const tcScript = ['typecheck', 'type-check', 'tsc', 'check-types'].find((n) => s[n]);
  if (tcScript) cmds.typecheck = run(tcScript);
  else if (existsSync(join(entry.dir, 'tsconfig.json'))) cmds.typecheck = 'npx --no-install tsc --noEmit';

  // Some frameworks write types that the typecheck needs. Without them a healthy app reports "not green".
  const deps = { ...entry.pkg.dependencies, ...entry.pkg.devDependencies };
  if (cmds.typecheck) {
    const own = ['typegen', 'generate:types', 'codegen', 'prisma:generate'].find((n) => s[n]);
    const gen = own ? [run(own)] : [];
    if (deps.next && own !== 'typegen') gen.push('npx --no-install next typegen');
    if (deps['@sveltejs/kit']) gen.push('npx --no-install svelte-kit sync');
    if (deps['@react-router/dev'] && own !== 'typegen') gen.push('npx --no-install react-router typegen');
    if (deps.nuxt) gen.push('npx --no-install nuxi prepare');
    if (gen.length) cmds.prepare = gen;
  }

  if (DO_TESTS && s.test && !NPM_PLACEHOLDER.test(s.test)) cmds.test = run('test');
  if (DO_BUILD && s.build) cmds.build = run('build');
  return cmds;
}

// ---------- run ----------

function exec(cmd, cwd) {
  const started = Date.now();
  const r = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', timeout: TIMEOUT, maxBuffer: 32 * 1024 * 1024 });
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  return {
    ok: r.status === 0 && !r.error,
    code: r.status ?? -1,
    timedOut: r.error?.code === 'ETIMEDOUT' || r.signal === 'SIGTERM',
    ms: Date.now() - started,
    output: out,
  };
}

// Typecheck failures are recorded as SIGNATURES, not raw text: "file(line): TSxxxx"
// normalized without the line number, so a specialist can match "already broken"
// even after unrelated edits shift the file.
function tsErrorSignatures(output) {
  const sigs = new Set();
  for (const line of output.split(/\r?\n/)) {
    const m = line.match(/^(.*?)[(:]\d+[,:]\d+\)?[:\s-]*\s*error\s+(TS\d+)/i);
    if (m) sigs.add(`${m[1].replace(/\\/g, '/').trim()}::${m[2]}`);
  }
  return [...sigs];
}

function testCounts(output) {
  const pats = [
    [/Tests?:\s+(\d+)\s+passed/i, /Tests?:\s+(\d+)\s+failed/i],          // jest
    [/Tests\s+(\d+)\s+passed/i, /Tests\s+(\d+)\s+failed/i],              // vitest
    [/test result: ok\.\s+(\d+)\s+passed/i, /(\d+)\s+failed/i],          // cargo
    [/(\d+)\s+passing/i, /(\d+)\s+failing/i],                            // mocha
    [/(\d+)\s+passed/i, /(\d+)\s+failed/i],                              // pytest / generic
  ];
  for (const [passRe, failRe] of pats) {
    const p = output.match(passRe);
    if (p) return { passed: Number(p[1]), failed: Number(output.match(failRe)?.[1] || 0) };
  }
  return { passed: null, failed: null };
}

function failingTestNames(output) {
  const names = new Set();
  for (const line of output.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:✕|×|✗|FAIL|not ok \d+)\s+(.+?)\s*$/);
    if (m) names.add(m[1].trim().slice(0, 200));
  }
  return [...names].slice(0, 100);
}

const packages = discoverPackages(ROOT);
const results = [];

for (const entry of packages) {
  const cmds = resolveCommands(entry, ROOT);
  if (!Object.keys(cmds).length) continue;
  const rec = { name: entry.name, dir: entry.dir.replace(ROOT, '.') || '.' };

  // Order matters: generated types, then the build (which writes them too), then the typecheck.
  if (cmds.prepare) rec.prepare = cmds.prepare.map((cmd) => { const r = exec(cmd, entry.dir); return { cmd, ok: r.ok, ms: r.ms }; });
  if (cmds.build) {
    const r = exec(cmds.build, entry.dir);
    rec.build = { cmd: cmds.build, ok: r.ok, timedOut: r.timedOut, ms: r.ms };
  }
  if (cmds.typecheck) {
    const r = exec(cmds.typecheck, entry.dir);
    rec.typecheck = {
      cmd: cmds.typecheck, ok: r.ok, timedOut: r.timedOut, ms: r.ms,
      preExisting: r.ok ? [] : tsErrorSignatures(r.output),
      note: r.ok ? '' : (tsErrorSignatures(r.output).length ? '' : 'failed without parseable TS errors — see raw exit code'),
    };
  }
  if (cmds.test) {
    const r = exec(cmds.test, entry.dir);
    const counts = testCounts(r.output);
    rec.tests = {
      cmd: cmds.test, ok: r.ok, timedOut: r.timedOut, ms: r.ms,
      passed: counts.passed, failed: counts.failed,
      preExisting: r.ok ? [] : failingTestNames(r.output),
    };
  }
  // Next before 15.5 has no "typegen": its types come from a build, so a red typecheck without one proves nothing.
  if (rec.typecheck && !rec.typecheck.ok && !rec.build && rec.prepare?.some((p) => !p.ok))
    rec.typecheck.note = 'type generation failed first: run again with --build before calling this red';
  results.push(rec);
}

// ---------- summarize ----------

const tcRan = results.filter((r) => r.typecheck);
const tcClean = tcRan.filter((r) => r.typecheck.ok);
const testRan = results.filter((r) => r.tests);
const testsPassed = testRan.reduce((n, r) => n + (r.tests.passed || 0), 0);
const testsFailed = testRan.reduce((n, r) => n + (r.tests.failed || 0), 0);
const buildRan = results.filter((r) => r.build);
const buildOk = buildRan.filter((r) => r.build.ok);
const countedTests = testRan.filter((r) => r.tests.passed !== null).length;

const summary = {
  packages: results.length,
  typecheck: { ran: tcRan.length, clean: tcClean.length },
  tests: {
    ran: testRan.length, suitesGreen: testRan.filter((r) => r.tests.ok).length,
    passed: testsPassed, failed: testsFailed,
    countsParsed: countedTests, countsUnparsed: testRan.length - countedTests,
  },
  build: DO_BUILD ? { ran: buildRan.length, ok: buildOk.length } : null,
  green: tcRan.every((r) => r.typecheck.ok) && testRan.every((r) => r.tests.ok) && buildRan.every((r) => r.build.ok),
};

const state = { generated: new Date().toISOString(), root: ROOT, mode: QUICK ? 'quick' : DO_BUILD ? 'full' : 'standard', summary, packages: results };

try {
  const dir = join(ROOT, '.buggie');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'baseline-green.json'), JSON.stringify(state, null, 2));
} catch (e) {
  console.error(`baseline-green: could not write .buggie/baseline-green.json (${e.message})`);
}

if (AS_JSON) {
  console.log(JSON.stringify(state, null, 2));
  process.exit(summary.green ? 0 : 1);
}

const C = { red: (s) => `\x1b[31m${s}\x1b[0m`, green: (s) => `\x1b[32m${s}\x1b[0m`, yellow: (s) => `\x1b[33m${s}\x1b[0m`, dim: (s) => `\x1b[2m${s}\x1b[0m`, bold: (s) => `\x1b[1m${s}\x1b[0m` };

if (!results.length) {
  console.log(C.yellow('Baseline: no runnable typecheck/test scripts found — baseline is UNKNOWN, not green.'));
  process.exit(1);
}

const tcPart = tcRan.length
  ? (tcClean.length === tcRan.length ? C.green(`typecheck clean across ${tcRan.length} project${tcRan.length === 1 ? '' : 's'}`)
                                     : C.red(`typecheck failing in ${tcRan.length - tcClean.length}/${tcRan.length} projects`))
  : C.dim('no typecheck configured');
const testPart = testRan.length
  ? (testsFailed === 0 && testRan.every((r) => r.tests.ok)
      ? C.green(`${testsPassed} test${testsPassed === 1 ? '' : 's'} passing`)
      : C.red(`${testsFailed} test${testsFailed === 1 ? '' : 's'} failing (${testsPassed} passing)`))
  : C.dim('no test suite configured');

console.log(`\n${C.bold('Baseline:')} ${tcPart}, ${testPart}${DO_BUILD ? `, build ${buildOk.length}/${buildRan.length} ok` : ''}`);

if (summary.tests.countsUnparsed) {
  console.log(C.dim(`  (${summary.tests.countsUnparsed} suite(s) ran but their runner's output wasn't parseable — that count is not included above)`));
}
for (const r of results) {
  const bits = [];
  if (r.typecheck) bits.push(r.typecheck.ok ? C.green('tsc ✓') : C.red(`tsc ✗ (${r.typecheck.preExisting.length} pre-existing)`));
  if (r.tests) bits.push(r.tests.ok ? C.green(`tests ✓${r.tests.passed !== null ? ` ${r.tests.passed}` : ''}`) : C.red(`tests ✗ (${r.tests.preExisting.length} pre-existing)`));
  if (r.build) bits.push(r.build.ok ? C.green('build ✓') : C.red('build ✗'));
  if (bits.length) console.log(`  ${r.dir.padEnd(38)} ${bits.join('  ')}`);
  if (r.typecheck?.note) console.log(C.yellow(`    ${r.typecheck.note}`));
}
console.log(summary.green
  ? C.dim('\nBaseline is green. Any failure after this run was introduced by this run.\n')
  : C.yellow('\nBaseline is NOT green — the failures above are PRE-EXISTING and recorded in .buggie/baseline-green.json.\nThey are not findings, and --fix must not be judged against them.\n'));

process.exit(summary.green ? 0 : 1);
