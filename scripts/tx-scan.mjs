#!/usr/bin/env node
// buggie — tx-scan: database transactions that ask for a SECOND connection while holding one.
//
//   node tx-scan.mjs <root> [--clients sql,db,pool] [--json]
//
// sql.begin(async (tx) => { await tx`...`; await sql`...` })   <- the inner sql waits for a free connection.
// With a small pool, a few of these at once wait for each other for ever and the whole app stops.
// It lists, inside every begin / transaction / $transaction / savepoint callback:
//   client   the outer database client used directly                       almost always the bug
//   helper   an awaited call that isn't given the transaction, whose own code uses the client, itself or through what it calls
//   piece    a query written with the outer client but not run there: fine when it only ends up inside a tx query
//   outside  an awaited fetch or other wait that isn't the database         holds a connection while it waits
// Clients are whatever the project starts transactions on or creates with postgres(), new Pool() and the like, or given with --clients or .buggierc.json "dbClients".
//   unread   an awaited call that isn't given the transaction and couldn't be followed
// Candidates: open each one. JS and TS. Always exits 0.

import { walk, read, rel, loadConfig } from './lib.mjs';

const argv = process.argv.slice(2);
const ROOT = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--clients') || '.';
const cfg = loadConfig(ROOT); const given = argv.includes('--clients') ? argv[argv.indexOf('--clients') + 1].split(',') : [];
const CLIENTS = new Set(['sql', 'db', 'pool', 'prisma', 'knex', 'client', 'pg', 'database', 'conn', ...(cfg.dbClients || []), ...given]);
const START = /([\w$.]+)(?:<[^()]*?>)?\s*\.\s*(begin|transaction|\$transaction|savepoint)\s*(?:<[^()]*?>)?\(/g;

// The same text with comments and the inside of strings blanked, so brackets and names in them don't count.
// Code inside ${} stays: that is where a second client hides.
function mask(s) {
  const o = s.split(''); const blank = (a, b) => { for (let i = a; i < b; i++) if (o[i] !== '\n') o[i] = ' '; }; const stack = []; let prev = '';
  for (let i = 0; i < s.length; i++) { const c = s[i], n = s[i + 1];
    if (stack.at(-1) === '`') { if (c === '\\') { blank(i, i + 2); i++; } else if (c === '`') { stack.pop(); prev = '`'; } else if (c === '$' && n === '{') { stack.push('{'); i++; prev = '{'; } else blank(i, i + 1); continue; }
    if (c === '/' && n === '/') { const e = s.indexOf('\n', i); blank(i, e < 0 ? s.length : e); i = e < 0 ? s.length : e; continue; }
    if (c === '/' && n === '*') { const e = s.indexOf('*/', i + 2); blank(i, e < 0 ? s.length : e + 2); i = e < 0 ? s.length : e + 1; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < s.length && s[j] !== c && s[j] !== '\n') j += s[j] === '\\' ? 2 : 1; blank(i + 1, j); i = j; prev = c; continue; }
    if (c === '/' && /[=(,:;!&|?{}[\n]|^$/.test(prev)) { let j = i + 1, set = false; while (j < s.length && s[j] !== '\n' && (s[j] !== '/' || set)) { if (s[j] === '\\') j++; else if (s[j] === '[') set = true; else if (s[j] === ']') set = false; j++; } if (s[j] === '/') { blank(i + 1, j); i = j; prev = '/'; continue; } }
    if (c === '`') stack.push('`'); else if (c === '{') stack.push('{'); else if (c === '}' && stack.length) stack.pop();
    if (!/\s/.test(c)) prev = c; }
  return o.join('');
}
function closing(m, at) { const open = m[at], close = { '(': ')', '{': '}', '[': ']' }[open]; let d = 0; for (let i = at; i < m.length; i++) { if (m[i] === open) d++; else if (m[i] === close && !--d) return i; } return m.length; }

const files = []; for (const abs of walk(ROOT)) if (/\.(tsx?|jsx?|mjs|cjs)$/.test(abs) && !/\.d\.ts$/.test(abs)) { const src = read(abs); if (src) files.push({ file: rel(ROOT, abs), src, m: mask(src) }); }
// The project's own names for its client
for (const { m } of files) { for (const t of m.matchAll(START)) if (!/^(tx|trx|t|this|audio|video)$/.test(t[1])) CLIENTS.add(t[1].split('.')[0]); for (const d of m.matchAll(/(?:const|let)\s+(\w+)\s*(?::[^=]+)?=\s*(?:\w+\s*\?\?=?\s*)?(?:postgres|neon|drizzle|knex|new (?:Pool|Client|PrismaClient))\s*[(<]/g)) CLIENTS.add(d[1]); }
const clientUse = (text, not) => [...text.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*(?:<[^`;(){}]*>)?\s*(`|\.\s*\$(?:queryRaw|executeRaw)\w*\s*[`(]|\.\s*(?:query|execute|unsafe|select|insert|update|delete|from|raw|(?:query\s*\.\s*)?\w+\.(?:find\w*|create\w*|update\w*|delete\w*|upsert|count))\s*\()/g)].filter((h) => CLIENTS.has(h[1]) && h[1] !== not);

// Which functions use the database client themselves, by name.
const uses = new Map(), bodies = new Map();
for (const { file, m } of files) for (const d of m.matchAll(/(?:function\s+(\w+)\s*(?:<[^(]*>)?\(|(?:const|let)\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:<[^(]*>\s*)?(\())/g)) {
  const name = d[1] || d[2]; const p = d.index + d[0].length - 1; const pe = closing(m, p); const params = m.slice(p, pe);
  let b = m.indexOf('{', pe); const arrow = m.indexOf('=>', pe); if (d[2]) { if (arrow < 0 || arrow > pe + 200) continue; const after = m.slice(arrow + 2).search(/\S/) + arrow + 2; b = m[after] === '{' ? after : -1; if (b < 0) { const line = m.slice(after, m.indexOf('\n', after)); bodies.set(name, { file, body: line }); if (clientUse(line).length) uses.set(name, file); continue; } }
  if (b < 0) continue; const body = m.slice(b, closing(m, b)); const own = [...CLIENTS].find((c) => new RegExp(`(?<![\\w$.])${c}\\s*[:,=)]`).test(params + ')')); // handed in as a parameter: it is whatever the caller gave
  if (!bodies.has(name)) bodies.set(name, { file, body }); if (clientUse(body, own).length) uses.set(name, file); }
// ... or through a function they call. Names used for everything (get, set, run) would connect the whole program, so short ones are left out.
for (let grew = true, round = 0; grew && round < 6; round++) { grew = false; for (const [name, { file, body }] of bodies) if (!uses.has(name)) { const via = [...body.matchAll(/(?<![\w$.])([a-zA-Z_$][\w$]{4,})\s*\(/g)].map((c) => c[1]).find((c) => c !== name && uses.has(c)); if (via) { uses.set(name, `${file}, through ${via}`); grew = true; } } }

const out = []; let transactions = 0;
for (const { file, src, m } of files) for (const t of m.matchAll(START)) {
  const p = t.index + t[0].length - 1, end = closing(m, p); const call = m.slice(p + 1, end); const fn = call.match(/(?:async\s*)?(?:function\s*\w*\s*)?\(?\s*(\w+)?[^()=]*\)?\s*(?::[^=]*)?(?:=>|\{)/); if (!fn || !/=>|function/.test(call)) continue;
  transactions++; const tx = fn[1] || '-', bodyAt = p + 1 + fn.index + fn[0].length, body = m.slice(bodyAt, end); const hits = []; const lineOf = (i) => src.slice(0, i).split('\n').length; const aliases = [tx, ...[...body.matchAll(new RegExp(`(?:const|let)\\s+(\\w+)\\s*(?::[^=]+)?=\\s*(?:\\w+\\()?${tx}(?![\\w$])`, 'g'))].map((a) => a[1])];
  const has = new RegExp(`(?<![\\w$])(?:${aliases.join('|')})(?![\\w$])`);
  for (const h of clientUse(body, tx)) if (!aliases.includes(h[1])) hits.push({ kind: h[2] === '`' && !/(await|return|=>|\[|,)\s*$/.test(body.slice(0, h.index)) ? 'piece' : 'client', line: lineOf(bodyAt + h.index), what: `${h[1]}${h[2].replace(/\s/g, '')}` });
  for (const a of body.matchAll(/\bawait\s+([\w$.]+)\s*(?:<[^()]*>)?\(/g)) { const at = bodyAt + a.index + a[0].length - 1; const args = m.slice(at, closing(m, at)); if (has.test(args) || has.test(a[1]) ) continue;
    if (CLIENTS.has(a[1].split('.')[0]) && a[1].includes('.')) { const line = lineOf(bodyAt + a.index); if (!hits.some((h) => h.kind === 'client' && h.line === line)) hits.push({ kind: 'client', line, what: `${a[1]}(` }); continue; } // any call on the outer client, whatever the library names it
    const name = a[1].split('.').pop(); const what = src.slice(bodyAt + a.index + 6, bodyAt + a.index + 76).replace(/\s+/g, ' ').trim();
    if (uses.has(name)) hits.push({ kind: 'helper', line: lineOf(bodyAt + a.index), what, uses: uses.get(name) }); else if (/^(fetch|axios|got)\b|^(sleep|delay|setTimeout)$/.test(a[1])) hits.push({ kind: 'outside', line: lineOf(bodyAt + a.index), what }); else hits.push({ kind: 'unread', line: lineOf(bodyAt + a.index), what }); }
  if (hits.length) out.push({ file, line: lineOf(t.index), tx, hits }); }

if (argv.includes('--json')) console.log(JSON.stringify({ transactions, clients: [...CLIENTS], found: out }, null, 1));
else { console.log(`TX-SCAN: ${transactions} transactions, ${out.length} that may wait for something else while holding a connection`); for (const o of out) { console.log(`\n  ${o.file}:${o.line} (${o.tx})`); for (const h of o.hits) console.log(`    ${h.kind.padEnd(8)} line ${h.line}  ${h.what}${h.uses ? `   <- uses the client in ${h.uses}` : ''}`); }
  console.log('\n  Candidates. A hit is real when the pool can run out: prove it with more requests at once than the pool has connections.'); }
