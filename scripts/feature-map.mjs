#!/usr/bin/env node
// buggie — feature-map: every feature of the app, with every screen, sub-screen, tab, dialog and state in it,
// read from routes and components rather than from memory. It is also the checklist that says when a feature is done.
//
//   node feature-map.mjs <root>                              write .buggie/feature-map.json and .md, print the map
//   node feature-map.mjs <root> next                         the next feature in the agreed order that isn't done
//   node feature-map.mjs <root> check <F02> --run <runDir>   which sub-screens nobody opened. Exit 1 while any is left
//   node feature-map.mjs <root> mock <F02> <mockup.html>     which sub-screens a redesign mockup leaves out. Exit 1 if any
//   node feature-map.mjs <root> add <F02> --name "Archive rules" --kind dialog --how "Settings > Data > Archive"
//   node feature-map.mjs <root> na <F02.07> --why "same component as F01.03, opened there"
//   node feature-map.mjs <root> order F03,F01,F02            the order the user agreed
//   node feature-map.mjs <root> done <F02> --run <runDir>    tick a feature off; refused while check fails
//   options: --out <dir> (instead of <root>/.buggie)  --json
//
// .buggierc.json can fix what a scan can't know:
//   "features":  { "Courses": ["/courses", "/[slug]/guide"] }     routes that belong together
//   "audiences": { "owner": ["/courses/**"], "viewer": ["/[slug]/**"] }   who sees which routes
//
// Rows added, waived or ticked by hand survive a rescan. A static scan misses screens built at runtime:
// whoever opens the app and meets one that isn't listed adds it with "add". Node 18+, no dependencies.

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { walk, read, rel, loadConfig } from './lib.mjs';

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const VALUE = new Set(['--out', '--run', '--name', '--kind', '--how', '--why']);
const pos = argv.filter((a, i) => !a.startsWith('--') && !VALUE.has(argv[i - 1]));
const ROOT = resolve(pos[0] || '.');
const [CMD = 'scan', ID, EXTRA] = pos.slice(1);
const OUT = opt('--out') || join(ROOT, '.buggie');
const FILE = join(OUT, 'feature-map.json');
const cfg = loadConfig(ROOT);
const load = (p, d) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return d; } };
const die = (m, c = 2) => { console.error(m); process.exit(c); };

const PAGEDIR = /(^|\/)(app|pages|routes)\//; // a page may well be called /tests or /vendor
const skip = (f) => /(\.test\.|\.spec\.|\.stories\.|\.d\.ts$|__tests__)/.test(f) || (!PAGEDIR.test(f) && /(^|\/)(e2e|tests?|evals|scripts)\//.test(f));
const CODE = /\.(tsx|jsx|ts|js|mjs|cjs|vue|svelte|astro|mdx)$/;
const BOX = /<([A-Z]\w*?(Modal|Dialog|Drawer|Sheet|Popover|Lightbox|Wizard|ContextMenu|CommandPalette))\b/g;
// Comments go, strings stay: accept="image/*" is not the start of a comment, and read as one it swallowed every dialog after it.
const strip = (s) => s.replace(/(?<=^|[\s;{}])\/\/[^\n]*|((?:[=(,:[?{|&]|\breturn)\s*)(["'`])(?:\\.|(?!\2)[^\\\n])*\2|\/\*[\s\S]*?\*\//gm, (m, _, q) => (q ? m : '')).replace(/(^|[\s;{}])\/\/.*$/gm, '$1').replace(/<!--[\s\S]*?-->/g, '');
const words = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim().toLowerCase().replace(/^./, (c) => c.toUpperCase());
const clean = (s) => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\s*\(?\$\{[^}]*\}\)?/g, '').replace(/<[^>]*>/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/&\w+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

// ---------- the scan ----------

// walk() leaves out folders called vendor, build, out... at any depth. Below app/, pages/ or routes/ those
// can be pages, but only when they hold page source: app/dist and android/app/build are built output.
function* walkPages(root) { yield* walk(root); const dig = function* (d, depth) { let es = []; try { es = readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) if (e.isDirectory() && !/^(node_modules|\.)/.test(e.name)) { const p = join(d, e.name); if (/^(vendor|build|out|coverage|dist|worktrees)$/.test(e.name)) { if (!PAGEDIR.test(rel(root, p) + '/')) continue; const all = [...walk(p)].filter((f) => !/\.html?$/.test(f)); if (all.some((f) => /[\\/](page\.(tsx|jsx|ts|js|mdx)|\+page\.svelte)$/.test(f) || (/(^|\/)(pages|routes)\//.test(rel(root, p) + '/') && /\.(tsx|jsx|vue)$/.test(f)))) yield* all; } else if (depth) yield* dig(p, depth - 1); } }; yield* dig(root, 8); }

function scan() {
  const files = new Map();
  for (const abs of walkPages(ROOT)) { const f = rel(ROOT, abs); if (!skip(f) && (CODE.test(f) || /\.html?$/.test(f))) files.set(f, strip(read(abs))); }

  // Pages: route -> file
  const pages = new Map(); const put = (route, file) => { route = ('/' + route).replace(/\/+/g, '/').replace(/(.)\/$/, '$1'); const at = pages.get(route); if (!at || (/(^|\/)index\.html$/.test(at) && !/\.html$/.test(file))) pages.set(route, file); };
  const routers = new Set(); // a route drawn in the router file itself: the page is listed, but the router's imports are not its own
  const wraps = new Map(); // page file -> layouts and guards drawn around it
  // How one app folder does its routing. Decided per folder: a repo can hold a Next app beside a Remix one.
  const kinds = new Map(); const kind = (f) => { const base = f.slice(0, f.search(/(^|\/)app\/routes\//)).replace(/(.)$/, '$1/'); if (!kinds.has(base)) { const mine = [...files.keys()].filter((x) => x.startsWith(base + 'app/')); const list = files.get(mine.find((x) => /^routes\.(ts|js)$/.test(x.slice(base.length + 4)))) || '';
    kinds.set(base, { next: mine.some((x) => /(^|\/)page\.(tsx|jsx|js|mdx)$/.test(x)), list: /\b(route|index)\(/.test(list), folders: mine.some((x) => /\/routes\/[^/]+\/route\.\w+$/.test(x)) }); } return kinds.get(base); };
  const api = new Map(); // first path part -> files
  for (const [f, src] of files) {
    let m;
    if ((m = f.match(/(?:^|\/)app\/(.*?)(?:^|\/)?page\.(?:tsx|jsx|ts|js|mdx)$/)) && !/\/api\//.test(f)) put(m[1].split('/').filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith('@')).map((s) => s.replace(/^\(\.+\)/, '')).join('/'), f);
    else if ((m = f.match(/(?:^|\/)routes\/(.*?)\/?\+page\.svelte$/))) put(m[1].split('/').filter((s) => !/^\(.*\)$/.test(s)).join('/'), f);
    else if ((m = f.match(/(?:^|\/)pages\/(.+)\.(?:tsx|jsx|vue|astro|mdx)$/)) && !/^(api\/|_)/.test(m[1]) && !/^[A-Z]\w*$/.test(basename(m[1]))) put(m[1].replace(/(^|\/)index$/, ''), f);
    else if (/\.html?$/.test(f) && (m = f.match(/^(?:(?:public|static|www|src|client|web)\/)*(.+)\.html?$/))) put(m[1].replace(/(^|\/)index$/, ''), f);
    if ((m = f.match(/(?:^|\/)app\/routes\/(.+?)(?:\/route)?\.(?:tsx|jsx)$/)) && !kind(f).next && !kind(f).list && (!kind(f).folders || !m[1].includes('/')) && /export default/.test(src)) put(m[1].split(/[./]/).filter((s) => s !== 'index' && !/^_/.test(s)).map((s) => s.replace(/^\$(.*)$/, ':$1').replace(/_$/, '')).join('/'), f); // Remix and React Router file routes
    if ((m = f.match(/(?:^|\/)api\/([^/.]+)(?:\/|\.(?:m|c)?[jt]s$)/))) api.set(m[1], [...(api.get(m[1]) || []), f]);
  }
  // Routers written in code. A route that sends no page (JSON) is an API, not a screen.
  for (const [f, src] of files) {
    if (/\.html?$/.test(f)) continue;
    for (const r of [...jsxRoutes(src), ...objRoutes(src)]) { const part = (n) => (n[0] === '>' ? find(f, n.slice(1), files) : importOf(f, n, src, files)); const own = r.parts.map(part).filter(Boolean); const file = own.at(-1) || f; if (r.layout || r.parts.some((n) => /^(Navigate|Redirect)$/.test(n))) continue; if (file === f) routers.add(f); put(r.path.replace(/\*$/, ''), file); const around = [...r.around.map(part).filter(Boolean), ...own.slice(0, -1)]; if (file !== f) wraps.set(file, [...new Set([...(wraps.get(file) || []), ...around])]); }
    if (/(^|\/)routes\.(ts|js)$/.test(f)) { for (const m of src.matchAll(/\broute\(\s*["'`]([^"'`]*)["'`]\s*,\s*["'`]([^"'`]+)["'`]/g)) { const t = find(f, './' + m[2].replace(/^\.\//, ''), files); if (t) put(m[1], t); } for (const m of src.matchAll(/\bindex\(\s*["'`]([^"'`]+)["'`]/g)) { const t = find(f, './' + m[1].replace(/^\.\//, ''), files); if (t) put('', t); } }
    if (/\bcomponent\s*[:,]/.test(src)) for (const m of src.matchAll(/\bcreate(?:Lazy)?FileRoute\(\s*["'`]([^"'`]+)/g)) { const at = m[1].split('/').filter((s) => s && !/^\(.*\)$/.test(s)); if (!at.at(-1)?.startsWith('_')) put(at.filter((s) => !s.startsWith('_')).map((s) => s.replace(/^\$(.*)$/, ':$1').replace(/_$/, '')).join('/'), f); } // TanStack
    for (const m of src.matchAll(/(?:pathname\s*===\s*|\.(?:get|post|put|patch|delete)\(\s*)["'](\/api\/([\w-]+)[^"']*)["']/g)) api.set(m[2], [...new Set([...(api.get(m[2]) || []), f])]);
  }

  // A hand-written server that sends one page for many addresses: /^\/course\/\d+$/ ... 'course.html', or "/course/:id". That page shows records.
  for (const [f, src] of files) { if (/\.html?$/.test(f)) continue; for (const [route, file] of [...pages]) { if (!/\.html?$/.test(file) || /[[:]/.test(route)) continue;
    for (const m of src.matchAll(new RegExp(`["'\`/]${basename(file).replace(/\./g, '\\.')}["'\`]`, 'g'))) { const near = src.slice(src.lastIndexOf('\n', m.index) + 1, m.index); const before = near.trim().length > 20 ? near : src.slice(Math.max(0, m.index - 220), m.index);
      const at = [...before.matchAll(/\\\/([\w-]+)\\\/\(?(?:\\d|\\w|\[|\.)|["'`]\/([\w-]+)\/:\w+/g)].at(-1); if (!at) continue; pages.delete(route); pages.set(`/${at[1] || at[2]}/:id`, file); break; } } }

  // What each file pulls in, and the screen-like things it draws.
  const imports = new Map(); const importsOf = (f) => { if (!imports.has(f)) imports.set(f, [...new Set([...files.get(f).matchAll(/(?:import\s*(?:type\s+)?(?:\w+\s*,\s*)?\{([^}]*)\}\s*from\s*|from\s*|import\s*\(?\s*|require\(\s*)["']([^"']+)["']/g)].flatMap((m) => { const t = find(f, m[2], files); return m[1] && t ? m[1].split(',').map((x) => x.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]).filter(Boolean).map((n) => through(t, n, files)) : [t]; }).filter(Boolean))]); return imports.get(f); };
  const reach = new Map(); // page file -> Map(file -> the file that pulled it in)
  for (const file of new Set(pages.values())) { const seen = new Map([[file, null]]); const q = [file];
    // layouts and templates wrap the page in the Next app router
    for (let d = dirname(file); d && d !== '.' && /(^|\/)app(\/|$)/.test(d); d = dirname(d)) for (const n of ['layout', 'template']) for (const e of ['tsx', 'jsx', 'js']) if (files.has(`${d}/${n}.${e}`)) { seen.set(`${d}/${n}.${e}`, 'layout'); q.push(`${d}/${n}.${e}`); }
    // Its own loading, error and not-found screens belong to it; the ones further up belong to the frame.
    if (/(^|\/)app\//.test(file)) for (const n of ['loading', 'error', 'not-found']) for (let d = dirname(file); d !== '.' && /(^|\/)app(\/|$)/.test(d); d = dirname(d)) for (const e of ['tsx', 'jsx', 'js']) { const f = `${d}/${n}.${e}`; if (files.has(f) && !seen.has(f)) seen.set(f, d === dirname(file) ? file : 'shell'); }
    for (const w of wraps.get(file) || []) if (!seen.has(w)) { seen.set(w, 'layout'); q.push(w); }
    while (q.length) { const f = q.shift(); if (routers.has(f)) continue; for (const t of importsOf(f)) if (!seen.has(t) && !pageFile(t, pages)) { seen.set(t, seen.get(f) === 'layout' || seen.get(f) === 'shell' ? 'shell' : f); q.push(t); } }
    reach.set(file, seen); }

  // A piece every screen carries (menu, account box) is the app frame, not part of each feature.
  const uses = new Map(); for (const [, seen] of reach) for (const f of seen.keys()) uses.set(f, (uses.get(f) || 0) + 1);
  const shared = (f, seen) => ['layout', 'shell'].includes(seen.get(f)) || (reach.size >= 6 && uses.get(f) > reach.size * 0.5);

  const features = new Map(); const feat = (name) => { if (!features.has(name)) features.set(name, { name, routes: [], screens: [] }); return features.get(name); };
  const claimed = cfg.features || {}; const reached = new Set(); const drawnIn = new Map(); // file|name -> feature that already lists it
  const list = [...pages].sort(([a], [b]) => a.length - b.length || a.localeCompare(b));
  const frame = new Map();
  // A box used from four files or more (confirm, share, date picker) is one shared piece, not one sub-screen per place.
  const usedFrom = new Map(); for (const [f, src] of files) for (const n of new Set([...src.matchAll(BOX)].map((m) => m[1]))) usedFrom.set(words(n), (usedFrom.get(words(n)) || 0) + 1);
  const common = (s) => s.kind === 'dialog' && usedFrom.get(s.name) >= 4;
  for (const [route, file] of list) {
    const F = feat(featureOf(route, claimed, files.get(file))); F.routes.push(route);
    const dyn = [...route.matchAll(/[[:](?:\.{3})?(\w+)\]?/g)].map((m) => m[1]);
    const src = files.get(file); const page = { name: titleOf(src) || (route === '/' ? 'Home' : words(route.split('/').filter((s) => s && !/^[[:]/.test(s)).pop() || fnName(src) || dyn.at(-1) || route)), kind: 'screen', route, file, how: route, main: true };
    if (dyn.length) page.needs = `the largest real ${dyn.at(-1).replace(/^(id|slug|token|code)$/, () => words(route.split('/').filter((s) => s && !/^[[:]/.test(s)).pop() || 'record').toLowerCase())}, with every optional part switched on`;
    page.audiences = audiencesOf(route); F.screens.push(page);
    const seen = reach.get(file);
    for (const f of seen.keys()) { reached.add(f); for (const s of drawn(f, files.get(f))) {
      const key = `${f}|${s.kind}|${s.name}`; const row = { ...s, file: f, route, audiences: page.audiences, how: trail(f, seen, route) + ' > ' + s.name };
      if (common(s)) { if (!frame.has(s.name)) frame.set(s.name, { ...row, how: `used from ${usedFrom.get(s.name)} files, for example ${row.how}` }); continue; }
      if (shared(f, seen)) { frame.set(key, { ...row, how: 'on every screen > ' + s.name }); continue; }
      const at = drawnIn.get(key); if (at === undefined) { drawnIn.set(key, F.name); F.screens.push(row); }
      else if (at !== F.name) { drawnIn.set(`${key}|${F.name}`, F.name); if (!F.screens.some((x) => x.file === f && x.name === s.name)) F.screens.push({ ...row, sharedWith: at }); } } }
  }
  if (frame.size) feat('App frame and shared pieces').screens.push(...frame.values());

  // The same piece in two features is opened and judged once, in the first. The second lists it, already accounted for.
  for (const F of features.values()) for (const s of F.screens) if (s.sharedWith) s.na = `same piece as in ${s.sharedWith}, judged there`;
  // Screens that no route leads to: built dynamically, reached another way, or dead. Somebody has to say which.
  const lost = []; for (const [f, src] of files) if (!reached.has(f) && /\.(tsx|jsx|vue|svelte)$/.test(f)) for (const s of drawn(f, src)) lost.push({ ...s, file: f, how: 'no route found that leads here: find out how it opens, or report it as dead', audiences: ['?'] });
  if (lost.length) feat('Screens no route leads to').screens.push(...lost);

  // Work with no screen of its own is a feature too, or nobody owns it.
  const layers = []; const names = [...files.keys()].filter((f) => !f.endsWith('.mdx')); const layer = (name, re, why) => { const hit = names.filter((f) => re.test(f)); if (hit.length || (name === 'Release and running' && deployFiles().length)) layers.push({ name, why, files: name === 'Release and running' ? [...hit, ...deployFiles()] : hit }); };
  layer('Accounts and access', /(^|\/)(auth|login|session|guard|middleware|permission|people|roles?|accounts?|compan(y|ies)|tenant)[\w-]*(\/|\.)/i, 'who can sign in and what each person may do');
  layer('Background work', /(^|\/)(workers?|jobs?|queues?|cron|inngest|trigger)[\w-]*(\/|\.)/i, 'queues, workers, schedules');
  layer('Data and backups', /(^|\/)(db|database|prisma|drizzle|migrations?|schema|backups?)(\/|\.)/i, 'the database, schema changes, backups');
  layer('Outside services', /(^|\/)(webhooks?|integrations?|providers?|mail(er)?|email|stripe|billing|payments?)[\w-]*(\/|\.)/i, 'email, payments, webhooks and other vendors');
  layer('Release and running', /(^|\/)(deploy|ops|infra|health|instrumentation)[\w-]*(\/|\.)/i, 'deploying, health checks, limits');
  const own = [...features.values()].map((f) => f.name.toLowerCase()); const told = Object.values(claimed).flat().map(globRe); const loose = [...api.keys()].filter((k) => !told.some((re) => re.test(`/api/${k}`)) && !own.some((n) => n.includes(k.toLowerCase().replace(/s$/, ''))) && !layers.some((l) => l.files.some((f) => api.get(k).includes(f))));

  const out = [...features.values()].map((f) => ({ ...f, files: [...new Set(f.screens.map((s) => s.file))] }));
  return { features: [...out, ...layers.map((l) => ({ ...l, kind: 'layer', routes: [], screens: [] }))], looseApi: loose, routes: pages.size, unread: pages.size === 1 && /\.html?$/.test([...pages.values()][0]) && [...files].some(([f, s]) => !/\.html?$/.test(f) && /from\s*["'](?![.~#]|@\/|@?koa)[^"']*(router|routing|wouter)[^"']*["']|<\w*Route\s/.test(s)) };
}

// element={<Orders side={<Filters/>}/>}: Filters is handed to the page, it is not the page.
function noProps(el) { let out = '', skip = 0; for (let i = 0, seen = false; i < el.length; i++) { const c = el[i]; if (skip) { if (c === '{') skip++; else if (c === '}') skip--; continue; } if (c === '{' && el[i - 1] === '=') { if (seen) { skip = 1; continue; } seen = true; } out += c; } return out; }
// <Route path="/" element={<Layout/>}><Route index element={<Guard><Home/></Guard>}/></Route>: the innermost component is the
// screen, what is drawn around it is its frame, and a parent that has an index child is only a frame.
function jsxRoutes(src) {
  const out = [], stack = []; const re = /<(\w*Route)\b|<\/(\w*Route)\s*>/g; let m; // PrivateRoute and the like count too
  while ((m = re.exec(src))) { if (m[2]) { const at = stack.findLastIndex((s) => s.tag === m[2]); if (at >= 0) stack.length = at; continue; }
    let i = m.index + m[0].length, depth = 0, q = null; for (; i < src.length; i++) { const c = src[i]; if (q) { if (c === q) q = null; } else if ((c === '"' || c === "'") && /[=(,:?{[]\s*$/.test(src.slice(Math.max(0, i - 12), i))) q = c; else if (c === '{') depth++; else if (c === '}') depth--; else if (c === '>' && !depth) break; }
    const tag = src.slice(m.index, i), closed = tag.endsWith('/'); const p = tag.match(/\bpath=["'{`]+([^"'}`]*)/)?.[1], index = /\sindex\b/.test(tag.replace(/\{[\s\S]*\}/, '')); const el = tag.slice(Math.max(0, tag.search(/\b(element|[cC]omponent)=/)));
    const parts = /\b(element|[cC]omponent)=/.test(tag) ? [...noProps(el).matchAll(/<([A-Z]\w*)|[cC]omponent=\{\s*(\w+)/g)].map((x) => x[1] || x[2]) : []; const up = stack.at(-1); const path = p?.startsWith('/') ? p : [up?.path || '', p || ''].join('/').replace(/\/+/g, '/'); if (index && up) up.row.layout = true;
    const row = { path, parts, around: stack.flatMap((s) => s.parts), layout: p === undefined && !index }; out.push(row); if (!closed) stack.push({ tag: m[1], path, parts, row }); re.lastIndex = i; }
  return out;
}
// The same routes written as objects: { path: "/orders", loader: async () => {...}, element: <Guard><Orders/></Guard>, children: [...] }.
function objRoutes(src) {
  if (!/\b(path|index)\s*:/.test(src) || !/\b(element|[cC]omponent|lazy)\b/.test(src)) return [];
  const objs = [], open = []; let q = null; // every {...} in the file, with the text directly inside it
  for (let i = 0; i < src.length; i++) { const c = src[i]; if (q) { if (c === '\\') i++; else if (c === q || (c === '\n' && q !== '`')) q = null; } else if (/["'`]/.test(c) && /[=(,:?{[|&]\s*$/.test(src.slice(Math.max(0, i - 12), i))) q = c; else if (c === '{') open.push(i); else if (c === '}' && open.length) objs.push([open.pop(), i]); }
  objs.sort((a, b) => a[0] - b[0]); const out = [], up = [];
  for (const [a, b] of objs) { while (up.length && up.at(-1).end < a) up.pop();
    const fields = fieldsOf(src.slice(a + 1, b)); const p = fields.path?.match(/^["'`]([^"'`]*)["'`]$/)?.[1], index = fields.index === 'true', key = ['element', 'component', 'Component', 'lazy'].find((k) => fields[k] !== undefined); if (!key || (p === undefined && !index && !fields.children) || p === '*') continue;
    const v = fields[key], par = up.at(-1); const path = p?.startsWith('/') ? p : [par?.path || '', p || ''].join('/').replace(/\/+/g, '/'); if (par && (index || p === '')) par.row.layout = true;
    const lazy = v.match(/import\(\s*["']([^"']+)["']/)?.[1]; // ">" marks a file, not a name
    const parts = lazy ? ['>' + lazy] : key === 'element' ? [...noProps('={' + v).matchAll(/<([A-Z]\w*)/g)].map((x) => x[1]) : /^[A-Za-z_$][\w$]*$/.test(v) ? [v] : [];
    const row = { path: path.replace(/\$(\w+)/g, ':$1'), parts, around: up.flatMap((u) => u.row.parts), layout: p === undefined && !index }; out.push(row); up.push({ end: b, path, row }); }
  return out;
}
// The top-level fields of an object's text. JSX holds commas of its own, so a field ends only where another begins.
function fieldsOf(t) { const out = {}; let depth = 0, q = null, name = null, from = 0; const end = (i) => { if (name && !(name in out)) out[name] = t.slice(from, i).trim().replace(/,$/, ''); };
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '\\') i++; else if (c === q || (c === '\n' && q !== '`')) q = null; continue; } if (/["'`]/.test(c) && /(^|[=(,:?{[|&])\s*$/.test(t.slice(Math.max(0, i - 12), i))) { q = c; continue; } if (/[{([]/.test(c)) depth++; else if (/[})\]]/.test(c)) depth--;
    if (!depth && (i === 0 || c === ',')) { const m = t.slice(i === 0 && c !== ',' ? 0 : i + 1).match(/^\s*(?:async\s+)?["']?([A-Za-z_]\w*)["']?\s*(:|\(|,|$)/); if (m) { end(i); name = m[1]; from = (i === 0 && c !== ',' ? 0 : i + 1) + m[0].length; if (m[2] === '(') { from--; i = from - 1; } else if (m[2] !== ':') { if (!(name in out)) out[name] = name; name = null; i = from - m[2].length - 1; } else i = from - 1; } } }
  end(t.length); return out; }
function deployFiles() { try { return readdirSync(ROOT).filter((f) => /^(Dockerfile|docker-compose.*|compose.*\.ya?ml|vercel\.json|fly\.toml|Procfile)$/.test(f)); } catch { return []; } }
function pageFile(f, pages) { return [...pages.values()].includes(f) && /(^|\/)(page|\+page)\.\w+$/.test(f); }
function find(from, spec, files) {
  let base = null;
  if (spec.startsWith('.')) base = join(dirname(from), spec).replace(/\\/g, '/'); else if (/^[@~]\//.test(spec)) base = '~' + spec.slice(1); else return null;
  const roots = base.startsWith('~') ? ['src', 'app', '', 'client/src', 'web/src'].map((r) => (r ? r + '/' : '') + base.slice(2)) : [base];
  for (const b of roots) for (const e of ['', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.vue', '.svelte', '/index.tsx', '/index.ts', '/index.jsx', '/index.js']) if (files.has(b + e)) return b + e;
  const js = roots[0].replace(/\.js$/, ''); for (const e of ['.ts', '.tsx']) if (files.has(js + e)) return js + e;
  return null;
}
function importOf(f, name, src, files) { if (!name) return null; const m = src.match(new RegExp(`import\\s+(?:\\{[^}]*\\b${name}\\b[^}]*\\}|${name}\\b[^"']*?)\\s*from\\s*["']([^"']+)["']`)) || src.match(new RegExp(`\\b${name}\\s*=\\s*(?:React\\.)?(?:lazy|dynamic)\\([^"']*["']([^"']+)["']`)); return m ? through(find(f, m[1], files), name, files) : null; }
// An index file that only passes names on: go to the file the name really comes from, or one import would pull in everything beside it.
function through(file, name, files, hops = 0) { if (!file || hops > 4) return file; const src = files.get(file);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) for (const x of m[1].split(',')) { const [a, b] = x.trim().split(/\s+as\s+/); if ((b || a) === name) return through(find(file, m[2], files), a === 'default' ? name : a, files, hops + 1) || file; }
  if (new RegExp(`\\b(?:function|const|let|class)\\s+${name}\\b`).test(src)) return file;
  for (const m of src.matchAll(/export\s*\*\s*from\s*["']([^"']+)["']/g)) { const t = find(file, m[1], files), deep = t && through(t, name, files, hops + 1); if (deep && new RegExp(`\\b(?:function|const|let|class)\\s+${name}\\b`).test(files.get(deep))) return deep; }
  return file; }
function titleOf(src) { const m = src.match(/<title>([^<{]+)<\/title>/); return m ? clean(m[1]).split(/\s+[·|–—-]\s+/)[0] : null; }
function trail(f, seen, route) { const steps = []; for (let p = f; p && seen.get(p) && !['layout', 'shell'].includes(seen.get(p)); p = seen.get(p)) steps.unshift(basename(p).replace(/\.\w+$/, '')); return [route, ...steps].join(' > '); }
function globRe(p) { return new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\/\*\*$/, '\0').replace(/\*/g, '[^/]*').replace('\0', '(/.*)?') + '$'); } // "/**" is every route, "/a/**" is /a and all below it
function featureOf(route, claimed, src) {
  for (const [name, routes] of Object.entries(claimed)) if (routes.some((r) => globRe(r).test(route))) return name;
  const parts = route.split('/').filter(Boolean); if (!parts.length) return 'Home';
  if (/^(login|signin|sign-in|signup|register|reset|forgot|join|invite|welcome|onboarding|verify)$/.test(parts[0])) return 'Signing in and first use';
  return /^[[:]/.test(parts[0]) ? 'Public pages' : parts[0].length > 2 ? words(parts[0]) : words(fnName(src) || parts[0]);
}
const fnName = (src) => src.match(/export default (?:async )?function (\w+?)(?:Page)?\s*\(/)?.[1];
function audiencesOf(route) { const hit = Object.entries(cfg.audiences || {}).filter(([, rs]) => rs.some((r) => globRe(r).test(route))).map(([n]) => n); return hit.length ? hit : ['?']; }

// The screen-like things one file draws: tabs, dialogs, panels, steps, views switched by state, and its empty/error states.
function drawn(file, src) {
  if (!/\.(tsx|jsx|vue|svelte|astro|html?)$/.test(file) && !(/<[a-zA-Z][\w.]*[\s>]/.test(src) && /<\/|\/>/.test(src))) return [];
  const out = []; const bad = (n) => n.length < 2 || /[${}<>=()]|^\W|^[\d ]+$/.test(n);
  // A label that can't be read (built from a variable) falls back to its key. A row is never dropped for its name.
  const add = (kind, name, at) => { name = clean(name || ''); if (bad(name) && at) name = words(at); if (!bad(name) && !out.some((o) => o.kind === kind && o.name.toLowerCase() === name.toLowerCase())) out.push({ kind, name, ...(at ? { at } : {}) }); };
  const labels = new Map(); // key -> the words on it, from { id: "x", label: "Y" } in either order
  for (const m of src.matchAll(/\{[^{}]*?\b(?:id|key|value|slug)\s*:\s*["']([\w-]+)["'][^{}]*?\b(?:label|title|name|text)\s*:\s*["'`]([^"'`]+)["'`]/g)) labels.set(m[1], m[2]);
  for (const m of src.matchAll(/\{[^{}]*?\b(?:label|title|name|text)\s*:\s*["'`]([^"'`]+)["'`][^{}]*?\b(?:id|key|value|slug)\s*:\s*["']([\w-]+)["']/g)) if (!labels.has(m[2])) labels.set(m[2], m[1]);
  for (const m of src.matchAll(/\[\s*["']([\w-]+)["']\s*,\s*["'`]([A-Z][^"'`]{1,30})["'`]/g)) if (!labels.has(m[1])) labels.set(m[1], m[2]);
  // Views switched by a word in state or in the address: tab === "concepts", case inside switch (view)
  const SW = '(?:tab|view|section|step|panel|pane|screen|mode|page|sub|active)';
  for (const m of src.matchAll(new RegExp(`\\b(\\w*?${SW}\\w*)\\s*[!=]==?\\s*["']([A-Za-z][\\w-]*)["']`, 'gi'))) if (!/^(true|false|undefined|string|number|object|function|page|dark|light|asc|desc)$/.test(m[2]) && !/error|status|type|dragg/i.test(m[1])) add('view', labels.get(m[2]) || words(m[2]), m[2]);
  for (const t of src.matchAll(new RegExp(`\\btype\\s+\\w*${SW}\\w*\\s*=((?:\\s*\\|?\\s*["'][\\w-]+["'])+)`, 'gi'))) for (const v of t[1].matchAll(/["']([\w-]+)["']/g)) add('view', labels.get(v[1]) || words(v[1]), v[1]);
  for (const s of src.matchAll(new RegExp(`switch\\s*\\(\\s*\\w*?${SW}\\w*\\s*\\)\\s*\\{([\\s\\S]{0,4000}?)\\n\\s{0,4}\\}`, 'gi'))) for (const c of s[1].matchAll(/case\s*["']([\w-]+)["']/g)) add('view', labels.get(c[1]) || words(c[1]), c[1]);
  // Tabs by their markup
  for (const m of src.matchAll(/<(\w+)[^>]*?role=["']tab["'][^>]*>([\s\S]{0,160}?)<\/\1>/g)) add('tab', m[2]);
  for (const m of src.matchAll(/<(?:TabsTrigger|Tab|Tab\.Trigger|Tabs\.Trigger)\b[^>]*?(?:value|id|label|title)=["']([^"']+)["'][^>]*>([^<{]*)/g)) add('tab', m[2].trim() || labels.get(m[1]) || words(m[1]), m[1]);
  if (/role=["']tab(list)?["']|<Tabs\b|TabBar|SegmentedControl|<Segmented/.test(src)) {
    // Words on a switch that no code compares by name are its choices (last 7 days, last 30 days): one row to exercise, not a screen each.
    const rest = [...labels].filter(([k]) => !out.some((o) => o.at === k)).map(([, v]) => clean(v)).filter((v) => v && !/[${}<>=()]/.test(v));
    if (rest.length) out.push({ kind: 'choices', name: `${words(basename(file).replace(/\.\w+$/, ''))}: ${rest.slice(0, 8).join(', ')}${rest.length > 8 ? ` and ${rest.length - 8} more` : ''}` });
  }
  // Things that open on top
  for (const m of src.matchAll(/<dialog\b([^>]*)>|<\w+([^>]*?role=["'](?:alert)?dialog["'][^>]*)>/g)) { const a = m[1] || m[2] || ''; add('dialog', a.match(/aria-label=["']([^"']+)/)?.[1] || words(a.match(/\bid=["']([^"']+)/)?.[1] || basename(file).replace(/\.\w+$/, '').replace(/[- ]?dialog$/i, '') + ' dialog')); }
  for (const m of src.matchAll(BOX)) if (m[1] !== m[2]) add('dialog', words(m[1])); else add('dialog', src.slice(m.index, m.index + 300).match(/\b(?:title|label|aria-label|heading)=["'{`]+([^"'`}]+)/)?.[1] || words(basename(file).replace(/\.\w+$/, '')) + ' ' + m[2].toLowerCase());
  // Plain HTML: hidden sections and panels that a script shows
  if (/\.html?$/.test(file)) for (const m of src.matchAll(/<(?:section|div|main|article|form|aside)\b([^>]*)>/g)) { const a = m[1]; const id = a.match(/\bid=["']([^"']+)/)?.[1] || a.match(/\bdata-(?:view|panel|screen|step|page|tab)=["']([^"']+)/)?.[1]; if (id && (/\bhidden\b|display:\s*none|data-(?:view|panel|screen|step|page)=/.test(a) || /role=["']tabpanel/.test(a)) && !/toast|status|error|msg|message/i.test(id)) add('panel', a.match(/aria-label=["']([^"']+)/)?.[1] || src.slice(m.index, m.index + 400).match(/<h[1-4][^>]*>([^<]+)/)?.[1] || words(id), id); }
  // States worth opening on purpose
  if (/\b(EmptyState|emptyState|No \w+ yet|Nothing (?:here|yet)|length === 0 \?)/.test(src)) add('state', words(basename(file).replace(/\.\w+$/, '')) + ': empty');
  if (/(^|\/)(error|not-found|loading)\.\w+$/.test(file)) add('state', words(basename(file).replace(/\.\w+$/, '')));
  // One tab found twice, once as markup and once as a state check, is one sub-screen.
  const norm = (o) => (o.at || o.name).toLowerCase().replace(/[^a-z0-9]/g, '');
  return out.filter((o, i) => !out.some((p, j) => j < i && p.kind !== 'state' && o.kind !== 'state' && (norm(p) === norm(o) || p.name.toLowerCase() === o.name.toLowerCase())));
}

// ---------- keep what people decided, across scans ----------

const lastOf = (f) => Math.max(0, f?.last || 0, ...(f?.screens || []).map((s) => Number(s.id.split('.')[1])));
function merge(fresh, old) {
  const byName = new Map((old?.features || []).map((f) => [f.name, f])); let nextF = Math.max(0, old?.lastFeature || 0, ...(old?.features || []).map((f) => Number(f.id.slice(1))));
  const pad = (n) => String(n).padStart(2, '0');
  const features = fresh.features.map((f) => { // Renamed in .buggierc.json: the feature that had these routes keeps its id, or every plan made with it breaks.
    const was = byName.get(f.name) || (f.routes.length ? [...byName.values()].filter((o) => !fresh.features.some((x) => x.name === o.name)).map((o) => [o, (o.routes || []).filter((r) => f.routes.includes(r)).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1])[0]?.[0] : undefined); if (was) byName.delete(was.name); const id = was?.id || 'F' + pad(++nextF); byName.delete(f.name);
    const key = (s) => `${s.route || ''}|${s.file || ''}|${s.kind}|${s.name}`; const olds = new Map((was?.screens || []).map((s) => [key(s), s])); let n = lastOf(was); // never reuse a number: the old picture would count for the new screen
    const screens = f.screens.map((s) => { const o = olds.get(key(s)); olds.delete(key(s)); return { id: o?.id || `${id}.${pad(++n)}`, ...s, ...(o?.na && !o.sharedWith ? { na: o.na } : {}), ...(o?.audiences && s.audiences?.[0] === '?' ? { audiences: o.audiences } : {}) }; });
    for (const o of olds.values()) if (o.seenLive) screens.push(o);
    const grew = was?.status === 'done' && screens.some((s) => !s.na && !was.screens.some((o) => o.id === s.id && (!o.na || o.sharedWith === undefined)));
    return { id, status: grew ? 'todo' : was?.status || 'todo', ...f, screens, last: Math.max(n, lastOf({ screens })) }; });
  for (const f of byName.values()) if (f.screens.some((s) => s.seenLive)) features.push({ ...f, screens: f.screens.filter((s) => s.seenLive) });
  const order = (old?.order || []).filter((id) => features.some((f) => f.id === id));
  return { generated: new Date().toISOString(), root: ROOT, lastFeature: Math.max(nextF, 0), order, looseApi: fresh.looseApi, routes: fresh.routes, unread: fresh.unread && !features.some((f) => f.screens.some((s) => s.seenLive)), features };
}
const inOrder = (map) => [...map.order.map((id) => map.features.find((f) => f.id === id)), ...map.features.filter((f) => !map.order.includes(f.id))].filter(Boolean);
function save(map) {
  mkdirSync(OUT, { recursive: true }); writeFileSync(FILE, JSON.stringify(map, null, 2));
  const L = [`# Feature map`, '', `${map.features.length} features, ${map.features.reduce((n, f) => n + f.screens.filter((s) => !s.na).length, 0)} screens and sub-screens. One feature is taken to the end before the next one starts.`, ''];
  for (const f of inOrder(map)) { L.push(`## ${f.id} ${f.name}${f.status === 'done' ? ' (done)' : ''}`, ''); if (f.why) L.push(`No screen of its own: ${f.why}. ${f.files.length} files.`);
    for (const s of f.screens) L.push(`${s.main ? '' : '  '}- [${s.na ? '-' : f.status === 'done' ? 'x' : ' '}] ${s.id} ${s.kind}: ${s.name}  (${s.how}${s.needs ? `; open ${s.needs}` : ''}${s.na ? `; not needed: ${s.na}` : ''})`); L.push(''); }
  if (map.looseApi.length) L.push(`API groups no feature claims: ${map.looseApi.join(', ')}`);
  writeFileSync(join(OUT, 'feature-map.md'), L.join('\n') + '\n');
}

// ---------- what was opened ----------

// Evidence: screens.json from screen-check, and "screens" in the agents' COVERAGE records.
// A picture that doesn't exist on disk is a claim, not evidence.
const coverages = (v) => (Array.isArray(v) ? v : [v]).flatMap((c) => (c?.type === 'COVERAGE' ? [c] : c?.coverage && typeof c.coverage === 'object' ? [c.coverage] : []));
function opened(runDir) {
  const seen = []; const eat = (v, from) => { for (const r of Array.isArray(v) ? v : [v]) { if (!r || typeof r !== 'object') continue; for (const s of coverages(r).length ? coverages(r).flatMap((c) => c.screens || []) : r.shot && r.id ? [r] : r.rows || []) seen.push({ ...s, from }); } };
  const dir = (d, depth) => { let es = []; try { es = readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = join(d, e.name); if (e.isDirectory() && depth) dir(p, depth - 1); else if (e.name.endsWith('.json')) eat(load(p, []), e.name); } };
  dir(runDir, 2);
  return seen.filter((s) => { if (!s.shot) return false; for (const p of [s.shot, join(runDir, s.shot), join(runDir, 'screens', s.shot)]) try { if (statSync(p).size > 500) return true; } catch {} return false; });
}
function check(f, runDir) {
  if (!existsSync(runDir)) die(`no run folder ${runDir}`);
  const ev = opened(runDir), gaps = [];
  if (f.kind === 'layer') { // no screens to open, so its files are what must be accounted for
    const read = new Set(); const eat = (d, depth) => { let es = []; try { es = readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = join(d, e.name); if (e.isDirectory()) { if (depth) eat(p, depth - 1); } else if (e.name.endsWith('.json')) { const v = load(p, []); for (const c of coverages(v)) for (const x of [...(c.covered || []), ...(c.depth || []).map((q) => q.file)]) read.add(String(x).replace(/\\/g, '/').replace(/\s+[(\u2014-].*$/, '')); } } }; eat(runDir, 2);
    const done = (x) => [...read].some((r) => r && (r === x || r.endsWith('/' + x) || globRe(r).test(x) || x.startsWith(r.replace(/\/$/, '') + '/')));
    const left = f.files.filter((x) => !done(x)); for (const x of left) gaps.push(`${x}: in no agent's "covered" or "depth"`); return { gaps, opened: f.files.length - left.length, of: f.files.length }; }
  for (const s of f.screens) { if (s.na) continue;
    const mine = ev.filter((e) => e.id === s.id); if (!mine.length) { gaps.push(`${s.id} ${s.kind} "${s.name}": never opened (${s.how})`); continue; }
    if (!s.main) continue;
    const who = s.audiences.filter((a) => a !== '?'); if (!who.length) gaps.push(`${s.id} "${s.name}": nobody said who sees it. Set "audiences" in .buggierc.json`);
    for (const a of who) for (const small of [false, true]) if (!mine.some((e) => e.audience === a && (e.width < 768) === small)) gaps.push(`${s.id} "${s.name}": not judged as ${a} ${small ? 'on a phone' : 'on a computer'}`);
    if (s.needs && !mine.some((e) => /largest/i.test(e.record || ''))) gaps.push(`${s.id} "${s.name}": not opened with ${s.needs}`); }
  return { gaps, opened: f.screens.filter((s) => ev.some((e) => e.id === s.id)).length };
}

// ---------- commands ----------

const map = CMD === 'scan' ? merge(scan(), load(FILE, null)) : load(FILE, null);
if (!map) die(`no ${FILE}: run "feature-map.mjs ${pos[0] || '.'}" first`);
const feature = (id) => map.features.find((f) => f.id === id || f.name.toLowerCase() === String(id).toLowerCase()) || die(`no feature ${id}. There are: ${map.features.map((f) => `${f.id} ${f.name}`).join(', ')}`);

if (CMD === 'scan') {
  save(map);
  if (!map.routes) { console.error('NO PAGES FOUND. Either this has no screens, or its router is one this script can\'t read. For an app with screens, write its screens down by hand before going on: add "<feature name>" --name "<screen>" --how "<how to get there>"'); process.exitCode = 1; }
  else if (map.unread) { console.error('ONLY index.html FOUND, but the code has a router this script can\'t read. Write its pages down by hand before going on: add "<feature name>" --name "<screen>" --how "<how to get there>"'); process.exitCode = 1; }
  if (argv.includes('--json')) console.log(JSON.stringify(map, null, 2));
  else { const n = map.features.reduce((t, f) => t + f.screens.filter((s) => !s.na).length, 0);
    console.log(`FEATURE MAP: ${map.features.length} features, ${map.routes} pages, ${n} screens and sub-screens\n`);
    for (const f of inOrder(map)) { const c = (k) => f.screens.filter((s) => !s.na && k.includes(s.kind)).length;
      console.log(`  ${f.id}  ${f.name.padEnd(26)} ${f.kind === 'layer' ? `${f.files.length} files, no screen: ${f.why}` : `${c(['screen'])} screens, ${c(['tab', 'view', 'panel'])} tabs and views, ${c(['dialog'])} dialogs, ${c(['choices'])} switches, ${c(['state'])} states`}${f.status === 'done' ? '  DONE' : ''}`); }
    if (map.looseApi.length) console.log(`\n  API groups no feature claims: ${map.looseApi.join(', ')}. Give each one to a feature.`);
    if (map.features.some((f) => f.screens.some((s) => s.main && s.audiences[0] === '?'))) console.log(`\n  Nobody has said who sees which pages. Add "audiences" to .buggierc.json and scan again.`);
    console.log(`\n  Written to ${join(OUT, 'feature-map.md')}`); }
} else if (CMD === 'order') { const ids = String(ID).split(',').map((x) => feature(x.trim()).id); map.order = ids; save(map); console.log(`Order: ${inOrder(map).map((f) => f.name).join(' > ')}`);
} else if (CMD === 'next') { if (!map.features.length) die('the map is empty: nothing was found, so nothing is done'); const f = inOrder(map).find((x) => x.status !== 'done'); if (!f) console.log('Every feature is done. Finish with the cross-feature pass.'); else console.log(argv.includes('--json') ? JSON.stringify(f, null, 2) : `${f.id} ${f.name}: ${f.screens.filter((s) => !s.na).length} screens and sub-screens to open`);
} else if (CMD === 'add') { let f = map.features.find((x) => x.id === ID || x.name.toLowerCase() === String(ID).toLowerCase()); if (!f && ID && !/^F\d+$/.test(ID)) { map.lastFeature = Math.max(map.lastFeature || 0, ...map.features.map((x) => Number(x.id.slice(1)))) + 1; f = { id: 'F' + String(map.lastFeature).padStart(2, '0'), status: 'todo', name: ID, routes: [], screens: [], files: [] }; map.features.push(f); } f ||= feature(ID); const name = opt('--name') || die('--name is needed'); const n = lastOf(f) + 1; f.last = n; const row = { id: `${f.id}.${String(n).padStart(2, '0')}`, kind: opt('--kind') || 'screen', name, how: opt('--how') || 'seen live', audiences: ['?'], seenLive: true }; f.screens.push(row); f.status = 'todo'; save(map); console.log(`${row.id} ${row.name} added to ${f.name}`);
} else if (CMD === 'na') { const why = opt('--why'); if (!why || why.length < 10) die('--why needs a real reason'); const s = feature(String(ID).split('.')[0]).screens.find((x) => x.id === ID) || die(`no sub-screen ${ID}`); s.na = why; delete s.sharedWith; save(map); console.log(`${ID} waived: ${why}`);
} else if (CMD === 'check' || CMD === 'done') {
  const f = feature(ID), run = opt('--run') || die('--run <runDir> is needed'); const { gaps, opened: n, of = f.screens.length } = check(f, run);
  if (argv.includes('--json')) console.log(JSON.stringify({ feature: f.id, name: f.name, total: f.screens.length, opened: n, gaps }, null, 2));
  else { console.log(`${f.id} ${f.name}: ${n} of ${of} ${f.kind === 'layer' ? 'files read' : `opened, ${f.screens.filter((s) => s.na).length} waived`}`); for (const g of gaps) console.log(`  LEFT  ${g}`); }
  if (gaps.length) { if (CMD === 'done') console.error('Not done: each line above is a HIGH gap. Open it, or waive it with "na" and a reason.'); process.exit(1); }
  if (CMD === 'done') { f.status = 'done'; f.doneAt = new Date().toISOString(); save(map); console.log('Ticked off.'); }
} else if (CMD === 'mock') {
  const f = feature(ID); if (!EXTRA || !existsSync(EXTRA)) die('give the mockup file'); const html = readFileSync(EXTRA, 'utf8'); const has = new Set([...html.matchAll(/data-screen=["']([^"']+)["']/g)].flatMap((m) => m[1].split(/[\s,]+/)));
  const miss = f.screens.filter((s) => !s.na && !has.has(s.id)); console.log(`${f.name}: mockup covers ${f.screens.filter((s) => has.has(s.id)).length} of ${f.screens.filter((s) => !s.na).length} sub-screens`); for (const s of miss) console.log(`  MISSING  ${s.id} ${s.kind} "${s.name}" (${s.how})`); process.exit(miss.length ? 1 : 0);
} else die(`unknown command ${CMD}`);
