#!/usr/bin/env node
// sec-scan.mjs — deterministic vibe-coded security scanner (buggie Appendix B, the CRITICAL few).
// Focuses on the three classes that actually breach AI-generated apps, plus literal-secret + dep checks.
// Usage:  node sec-scan.mjs [projectRoot] [--json]
// Exit:   1 if any CRITICAL finding, else 0.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { walk, read, matchLines, rel, isClientFile, loadConfig, C } from './lib.mjs';

const root = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : process.cwd();
const asJson = process.argv.includes('--json');
const cfg = loadConfig(root);
const findings = [];
const add = (sev, id, title, evidence) => { if (!cfg.allow?.includes(id)) findings.push({ severity: sev, id, title, evidence }); };

// Literal secret patterns (real keys, not interpolations)
const SECRET_RES = [
  { re: /\bsk_live_[A-Za-z0-9]{16,}/, label: 'Stripe live secret key' },
  { re: /\bAKIA[0-9A-Z]{16}\b/, label: 'AWS access key id' },
  { re: /\bghp_[A-Za-z0-9]{36}\b/, label: 'GitHub personal access token' },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/, label: 'Slack token' },
  { re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/, label: 'Private key' },
  { re: /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, label: 'JWT (possible service_role key)' },
];
// NEXT_PUBLIC_ vars that look like secrets = shipped to the browser
const PUBLIC_SECRET = /\bNEXT_PUBLIC_[A-Z0-9_]*(?:SECRET|PRIVATE|SERVICE_ROLE|_KEY|PASSWORD|TOKEN)[A-Z0-9_]*/;

let usesSupabase = false, hasRlsEvidence = false;
const apiRoutes = [];

for (const file of walk(root)) {
  const relPath = rel(root, file);
  const content = read(file);
  if (!content) continue;

  // (2) Secrets in client bundle / source
  for (const s of SECRET_RES) {
    const hits = matchLines(content, s.re);
    if (hits.length) add('CRITICAL', 'secret-in-source', `${s.label} hardcoded in source`, `${relPath}:${hits[0].line}`);
  }
  const pub = matchLines(content, PUBLIC_SECRET);
  if (pub.length) add('CRITICAL', 'public-secret', 'Secret-looking value exposed via NEXT_PUBLIC_ (ships to browser)', `${relPath}:${pub[0].line} — ${pub[0].match}`);

  // supabase / RLS evidence
  if (/supabase/i.test(content)) usesSupabase = true;
  if (/\b(?:enable row level security|create policy|rls|using \(auth\.)/i.test(content)) hasRlsEvidence = true;
  // firebase open rules
  if (/allow\s+(?:read|write)[^;]*:\s*if\s+true/.test(content)) add('CRITICAL', 'firebase-open', 'Firebase rule allows read/write to anyone (if true)', `${relPath}`);

  // (3) API route auth heuristic (Next.js app/ + pages/api)
  const isRoute = /(?:app\/.*\/route\.(t|j)sx?$)|(?:pages\/api\/.*\.(t|j)sx?$)/.test(relPath);
  if (isRoute) {
    const mutating = /export\s+(?:async\s+)?function\s+(?:POST|PUT|PATCH|DELETE)|export\s+const\s+(?:POST|PUT|PATCH|DELETE)\s*=|req\.method\s*===?\s*['"](?:POST|PUT|PATCH|DELETE)/.test(content);
    const guarded = /getServerSession|getSession|requireUser|requireAuth|verify(?:Token|Jwt|Session)|currentUser|auth\(\)|clerkClient|withApiAuth|supabase\.auth\.getUser|assertAuth|isAuthenticated|getToken/i.test(content);
    apiRoutes.push({ relPath, mutating, guarded });
    if (mutating && !guarded) add('CRITICAL', 'unauth-route', 'Mutation API route with no detectable auth/authz guard', relPath);
  }

  // XSS
  const xss = matchLines(content, /dangerouslySetInnerHTML|v-html|\.innerHTML\s*=/);
  if (xss.length && isClientFile(relPath)) add('HIGH', 'xss', 'Raw HTML injection sink (verify input is sanitized)', `${relPath}:${xss[0].line}`);
  // Over-permissive CORS
  if (/Access-Control-Allow-Origin['"]?\s*[:,]\s*['"]\*/.test(content)) add('HIGH', 'cors', "CORS '*' — verify this endpoint isn't authenticated", relPath);
}

if (usesSupabase && !hasRlsEvidence) add('CRITICAL', 'rls-missing', 'Supabase used but no RLS policy / row-level-security evidence found in repo', '(project-wide) — confirm every table has RLS enabled');

// (2b) .env committed / tracked
for (const envName of ['.env', '.env.local', '.env.production']) {
  const p = join(root, envName);
  if (existsSync(p)) {
    const gi = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8') : '';
    if (!/(^|\n)\s*\.env/.test(gi)) add('CRITICAL', 'env-committed', `${envName} present and not covered by .gitignore`, envName);
  }
}
// git history
try {
  const hist = execSync('git log --all --oneline -- .env .env.local .env.production 2>/dev/null', { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  if (hist.trim()) add('CRITICAL', 'env-in-history', '.env appears in git history — rotate every secret it contained', hist.trim().split('\n')[0]);
} catch {}

// (13) hallucinated / typosquat dependency hint: deps not resolvable in node_modules
try {
  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    const missing = Object.keys(deps).filter((d) => !existsSync(join(root, 'node_modules', ...d.split('/'))));
    if (missing.length && existsSync(join(root, 'node_modules'))) {
      add('HIGH', 'dep-unresolved', `Declared dependencies not installed (verify each is a real package, not an AI hallucination/typosquat): ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}`, 'package.json');
    }
  }
} catch {}

const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
findings.sort((a, b) => order[a.severity] - order[b.severity]);
const critCount = findings.filter((f) => f.severity === 'CRITICAL').length;

if (asJson) {
  console.log(JSON.stringify({ root, apiRoutesScanned: apiRoutes.length, critical: critCount, findings }, null, 2));
} else {
  console.log(C.bold(`\n  buggie sec-scan — ${rel(root, root) || '.'}  ${C.dim(`(${apiRoutes.length} API routes scanned)`)}\n`));
  if (!findings.length) console.log(C.green('  ✓ No critical vibe-coded security issues detected by static heuristics.\n  (Still verify auth/authz live — grep can miss dynamic guards.)\n'));
  else {
    for (const f of findings) {
      const tag = f.severity === 'CRITICAL' ? C.red('CRITICAL') : f.severity === 'HIGH' ? C.yellow('HIGH    ') : C.dim('MEDIUM  ');
      console.log(`  ${tag}  ${C.bold(f.title)}  [${f.id}]`);
      console.log(`            ${C.dim(f.evidence)}\n`);
    }
    console.log(critCount ? C.red(`  ✗ ${critCount} CRITICAL — do not ship until resolved.\n`) : C.yellow(`  ~ No CRITICAL, but review the above.\n`));
  }
  console.log(C.dim('  Heuristic scan — false negatives possible. Pair with /buggie --security for the live probes.\n'));
}

process.exit(critCount > 0 ? 1 : 0);
