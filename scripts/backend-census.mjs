#!/usr/bin/env node
// buggie — backend-census: a STARTING LIST of the runtime machinery in a JS/TS codebase, for
// Phase 1.6 (api-backend.md §0). Every hit is a candidate with file:line, to be read and judged,
// never a finding by itself.
//
//   node backend-census.mjs <root> [--json] [--max 200]
//
// Lists: route handlers · jobs/queues/schedulers · outbound calls (and whether a timeout or
// abort signal is visible near each) · env-held keys and key lists · provider/fallback lists ·
// module-level mutable state · signal/exit handlers · Promise.all over mapped lists · retry loops ·
// error bodies sent without an error status · in-memory rate limiters · how work is split over workers
// and cores (threads, clusters, concurrency, id % N, Sync calls that block, batches in lockstep).
// Python and other stacks: not covered; say so and inventory by hand.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { walk, read, rel } from './lib.mjs';

const argv = process.argv.slice(2);
const ROOT = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--max') || '.';
const AS_JSON = argv.includes('--json');
const MAXI = argv.indexOf('--max');
const MAX = MAXI >= 0 ? Number(argv[MAXI + 1]) : 200;
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const TEST = /(\.test\.|\.spec\.|__tests__|\/tests?\/|\/e2e\/|\.stories\.)/;

const out = {
  routes: [], jobs: [], schedulers: [], outbound: [], envKeys: [], keyLists: [], providerLists: [],
  moduleState: [], lifecycle: [], fanOut: [], parallelism: [], staticSplit: [], blockingCalls: [], lockstepBatches: [], retryLoops: [], errorBodyNoStatus: [], memoryRateLimit: [],
};
const push = (k, file, line, text, extra = {}) => { if (out[k].length < MAX) out[k].push({ file, line, text: text.trim().slice(0, 140), ...extra }); };

const P = {
  routeExport: /^export\s+(async\s+)?(function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/,
  routeCall: /\b(app|router|server|fastify|api|hono)\.(get|post|put|patch|delete|all|route)\s*\(\s*['"`]/,
  routeManual: /\b(pathname|req\.url|url|path|route)\s*(===|==|\.startsWith\s*\(|\.match\s*\()\s*\/?['"`]?\^?\\?\/(api|v\d|__|\w)/,
  routeHelper: /\b\w+\s*\(\s*['"`](GET|POST|PUT|PATCH|DELETE)['"`]\s*,\s*['"`]\/|\b(get|post|put|patch|del|delete)\s*\(\s*['"`]\/(api|v\d)\b/,
  job: /\bnew\s+(Queue|Worker|QueueScheduler|FlowProducer)\s*\(|\.process\s*\(|\bboss\.(work|send|schedule)\s*\(|\bagenda\.(define|every|schedule)\s*\(|\binngest\.createFunction\s*\(|\b(task|schedules\.task)\s*\(\s*\{|\bqstash\b|\bnew\s+PgBoss\b|\bBee\b|\bpQueue\b|new\s+PQueue\s*\(/,
  sched: /\bcron\.schedule\s*\(|\bnew\s+CronJob\s*\(|\bsetInterval\s*\(|\bschedule\.scheduleJob\s*\(|\bnode-cron\b|\btoad-scheduler\b/,
  outbound: /\bfetch\s*\(|\baxios(\.(?!is\w+|Cancel|CancelToken)\w+)?\s*\(|\bgot(\.\w+)?\s*\(|\bky(\.\w+)?\s*\(|\bundici\.request\s*\(|\bnew\s+(OpenAI|Anthropic|Stripe|Resend|Twilio|S3Client|GoogleGenerativeAI)\s*\(/,
  envKey: /process\.env\.([A-Z0-9_]*(KEY|TOKEN|SECRET)[A-Z0-9_]*)/g,
  keyList: /process\.env\.[A-Z0-9_]+\s*(\?\?\s*['"`][^'"`]*['"`]\s*)?\)?\s*\.split\s*\(|_KEYS\b|apiKeys\s*[=:]|keyPool|key_pool|rotateKey|nextKey|keyIndex/,
  providerList: /\b(providers|PROVIDERS|fallbacks?|waterfall\w*|WATERFALL\w*|providerOrder|PROVIDER_ORDER|chain)\s*[=:]\s*\[|\b(function|const|let)\s+\w*(waterfall|Waterfall|failover|Failover|fallback|Fallback)\w*\b/,
  moduleState: /^(export\s+)?(let|var)\s+\w+|^(export\s+)?const\s+\w+\s*(:\s*[^=]+)?=\s*(new\s+(Map|Set|WeakMap|Array)\s*\(|Array\.from\s*\(|\[\s*\]|\{\s*\}|\{\s*\w+\s*:\s*\[\s*\])/,
  lifecycle: /process\.on\s*\(\s*['"`](SIGTERM|SIGINT|unhandledRejection|uncaughtException|beforeExit|exit)['"`]|\bwaitUntil\s*\(|\bafter\s*\(\s*(async\s*)?\(/,
  fanOut: /Promise\.(all|allSettled)\s*\(\s*[\w.$]+\s*\.map\s*\(/,
  parallelism: /\bworker_threads\b|\bPiscina\b|\bcluster\.(fork|isPrimary|isMaster)\b|\bavailableParallelism\b|os\.cpus\s*\(\s*\)|cpus\(\)\.length|\bWEB_CONCURRENCY\b|\bUV_THREADPOOL_SIZE\b|\bconcurrency\s*[:=]\s*[\w.]+|\bp-?limit\b/i,
  staticSplit: /%\s*(?:\w*(?:workers?|shards?|partitions?|lanes?|instances?|buckets?)\w*(?:\.length)?)\b/i,
  blocking: /\b(pbkdf2|scrypt|gzip|gunzip|deflate|inflate|brotliCompress|brotliDecompress|exec|execFile|spawn|hash|compare|genSalt|readFile|writeFile|readdir)Sync\s*\(/,
  retry: /\b(for|while)\b[^\n]*\b(retry|retries|attempt|attempts|tries)\b|\b(retry|retries|attempts?)\s*[<>]=?\s*\w+/,
  errNoStatus: /\b(res\.json|Response\.json|NextResponse\.json|json)\s*\(\s*\{\s*(error|ok\s*:\s*false)/,
  rateLimit: /\brateLimit\s*\(|\bnew\s+RateLimiter|\brate-limiter-flexible\b|\bLRUCache\b[^\n]*(rate|limit)/i,
};

for (const abs of walk(ROOT)) {
  const file = rel(ROOT, abs);
  if (!CODE.test(file) || TEST.test('/' + file)) continue;
  const lines = read(abs).split(/\r?\n/);
  const isRouteFile = /(^|\/)(app|src\/app)\/.*\/route\.(ts|js)$|(^|\/)pages\/api\//.test(file);
  lines.forEach((line, i) => {
    const n = i + 1;
    const ahead = lines.slice(i, i + 8).join('\n');
    if ((isRouteFile && P.routeExport.test(line)) || P.routeCall.test(line) || P.routeManual.test(line) || P.routeHelper.test(line)) push('routes', file, n, line);
    if (/\b\w*(?:queue|jobs|pending|backlog|waiting)\w*\.(?:push|shift|splice|unshift)\s*\(/i.test(line)) push('jobs', file, n, line, { inMemory: true }); // a list used as a queue: lost on restart
    if (/\bwhile\s*\(\s*true\s*\)|\bfor\s*\(\s*;\s*;\s*\)/.test(line) && /\bfetch\s*\(|await\s+\w*(?:call|send|request|ask|post|get)\w*\s*\(/i.test(ahead)) push('retryLoops', file, n, line, { endless: true });
    if (isRouteFile && /^export\s+default\s+(async\s+)?function/.test(line)) push('routes', file, n, line);
    if (P.job.test(line)) push('jobs', file, n, line);
    if (P.sched.test(line)) push('schedulers', file, n, line);
    if (P.outbound.test(line) && !/^\s*(\/\/|\*|import\b)/.test(line)) {
      const hasTimeout = /\b(signal|timeout|AbortSignal|AbortController|maxRetries|timeoutMs)\b/.test(ahead);
      push('outbound', file, n, line, { timeoutVisible: hasTimeout });
    }
    for (const m of line.matchAll(P.envKey)) push('envKeys', file, n, m[1]);
    if (P.keyList.test(line)) push('keyLists', file, n, line);
    if (P.providerList.test(line)) push('providerLists', file, n, line);
    if (P.moduleState.test(line) && !/=\s*(require|await|import)\b/.test(line)) push('moduleState', file, n, line);
    if (P.lifecycle.test(line)) push('lifecycle', file, n, line);
    if (P.fanOut.test(line) || (/Promise\.(all|allSettled)\s*\(\s*$/.test(line) && /\.map\s*\(/.test(lines[i + 1] || ''))) push('fanOut', file, n, line);
    if (P.parallelism.test(line) && !/^\s*(\/\/|\*)/.test(line)) push('parallelism', file, n, line);
    if (P.staticSplit.test(line)) push('staticSplit', file, n, line);
    if (P.blocking.test(line) && !/^\s*(\/\/|\*|import\b)/.test(line)) push('blockingCalls', file, n, line);
    if (/^\s*for\s*\(/.test(line) && /await\s+Promise\.(all|allSettled)\s*\([^\n]*(slice|chunk|batch)/i.test(lines.slice(i, i + 5).join('\n'))) push('lockstepBatches', file, n, line);
    if (P.retry.test(line)) push('retryLoops', file, n, line, { jitterVisible: /random|jitter/i.test(lines.slice(i, i + 15).join('\n')) });
    if (P.errNoStatus.test(line) && !/status\s*:\s*[45]\d\d|status\(\s*[45]\d\d/.test(ahead)) push('errorBodyNoStatus', file, n, line);
    if (P.rateLimit.test(line)) push('memoryRateLimit', file, n, line, { storeVisible: /store|redis|upstash|kv|database|prisma|sql/i.test(ahead) });
  });
}

// Platform crons (each one is a scheduler that the platform runs ONCE — note it, then compare
// with in-process schedulers that run once PER INSTANCE).
for (const f of ['vercel.json', 'netlify.toml', 'render.yaml', 'fly.toml']) {
  const p = join(ROOT, f);
  if (existsSync(p)) {
    const s = readFileSync(p, 'utf8');
    if (/cron|schedule/i.test(s)) push('schedulers', f, 0, `platform scheduler config present in ${f}`, { platform: true });
  }
}

const summary = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length]));
summary.outboundWithoutVisibleTimeout = out.outbound.filter((o) => !o.timeoutVisible).length;
summary.retryWithoutVisibleJitter = out.retryLoops.filter((r) => !r.jitterVisible).length;
summary.rateLimitWithoutVisibleStore = out.memoryRateLimit.filter((r) => !r.storeVisible).length;
summary.uniqueEnvKeys = [...new Set(out.envKeys.map((e) => e.text))].length;

if (AS_JSON) {
  console.log(JSON.stringify({ root: ROOT, note: 'Candidates, not findings. Read each one.', summary, ...out }, null, 2));
} else {
  console.log(`BACKEND CENSUS — ${ROOT} (candidates, not findings)`);
  for (const [k, v] of Object.entries(summary)) console.log(`  ${k.padEnd(34)} ${v}`);
  for (const k of ['schedulers', 'jobs', 'keyLists', 'providerLists', 'moduleState', 'fanOut', 'parallelism', 'staticSplit', 'blockingCalls', 'lockstepBatches']) {
    if (!out[k].length) continue;
    console.log(`\n${k}:`);
    for (const h of out[k].slice(0, 15)) console.log(`  ${h.file}:${h.line}  ${h.text}`);
  }
  const noTo = out.outbound.filter((o) => !o.timeoutVisible).slice(0, 15);
  if (noTo.length) { console.log('\noutbound calls with no visible timeout:'); for (const h of noTo) console.log(`  ${h.file}:${h.line}  ${h.text}`); }
}
