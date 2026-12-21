#!/usr/bin/env node
// lean-scan.mjs — the mechanical half of Phase 1.5d (code that shouldn't exist) and the shortcuts ledger.
// Usage:  node lean-scan.mjs [projectRoot] [--json]
// Exit:   always 0. Every hit is a CANDIDATE: an agent must confirm it before it becomes a finding,
//         because an unused export can be a public API, a framework entry point or a dynamic import.
//
// Reports:
//   unusedExports  exported names that no other file mentions: kind "dead" (used nowhere) or
//                  "export-only-used-locally" (the export is unneeded, the code is not)
//   sameName       one function name exported from several files (copies that can drift apart)
//   sameBody       function bodies that are identical after whitespace is removed (3+ lines)
//   stdlibHints    hand-written versions of things the language already has
//   shortcuts      TODO / FIXME / HACK / XXX / shortcut: comments, with whether each says when it must be
//                  done (a trigger) and whether it sits in risky code (auth, money, deletion, secrets)
import { walk, read, rel, C } from './lib.mjs';
import { createHash } from 'node:crypto';

const root = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : process.cwd();
const asJson = process.argv.includes('--json');

const CODE = /\.(m?[jt]sx?|cjs|vue|svelte)$/;
// Files a framework or tool calls by convention: their exports have no importer and are still used.
const ENTRY = /(^|\/)(page|layout|route|loading|error|not-found|template|default|middleware|instrumentation|opengraph-image|twitter-image|icon|apple-icon|sitemap|robots|manifest|server|index|main|app|_app|_document)\.[mc]?[jt]sx?$|(^|\/)(next|vite|vitest|jest|tailwind|postcss|eslint|playwright|astro|svelte|nuxt)\.config\.|(\.test|\.spec|\.stories)\.|(^|\/)(tests?|__tests__|e2e|scripts|bin)\//;

const files = [...walk(root, (f) => CODE.test(f))].map((f) => ({ path: rel(root, f), text: read(f) }));

// ---------- exports, same names, same bodies ----------
const exportsByFile = new Map();
const fnBodies = [];
for (const f of files) {
  const names = new Set();
  for (const m of f.text.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of f.text.matchAll(/export\s*\{([^}]+)\}(?!\s*from)/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop().trim();
      if (name && name !== 'default') names.add(name);
    }
  }
  exportsByFile.set(f.path, names);
  for (const m of f.text.matchAll(/(?:function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)|(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>)\s*\{/g)) {
    const start = m.index + m[0].length;
    let depth = 1, i = start;
    while (i < f.text.length && depth > 0) { const ch = f.text[i++]; if (ch === '{') depth++; else if (ch === '}') depth--; }
    const body = f.text.slice(start, i - 1);
    if (body.split('\n').filter((l) => l.trim()).length < 3) continue;
    const line = f.text.slice(0, m.index).split('\n').length;
    fnBodies.push({ file: f.path, name: m[1] || m[2], line, hash: createHash('sha1').update(body.replace(/\s+/g, '')).digest('hex').slice(0, 12) });
  }
}

const mentions = (name, except) => files.some((f) => f.path !== except && new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`).test(f.text));
const unusedExports = [];
for (const [path, names] of exportsByFile) {
  if (ENTRY.test(path)) continue;
  const own = files.find((f) => f.path === path).text;
  for (const name of names) {
    if (mentions(name, path)) continue;
    // Used inside its own file: the export is unneeded, the code is not dead.
    const uses = (own.match(new RegExp(`\\b${name.replace(/\$/g, "\\$")}\\b`, "g")) || []).length;
    unusedExports.push({ file: path, name, kind: uses > 1 ? "export-only-used-locally" : "dead" });
  }
}

const byName = new Map();
for (const [path, names] of exportsByFile) for (const n of names) byName.set(n, [...(byName.get(n) || []), path]);
const sameName = [...byName].filter(([n, ps]) => ps.length > 1 && !/^(GET|POST|PUT|PATCH|DELETE|default|metadata|config|handler|loader|action)$/.test(n))
  .map(([name, ps]) => ({ name, files: ps }));

const byHash = new Map();
for (const b of fnBodies) byHash.set(b.hash, [...(byHash.get(b.hash) || []), b]);
const sameBody = [...byHash.values()].filter((g) => g.length > 1).map((g) => g.map((b) => `${b.file}:${b.line} ${b.name}`));

// ---------- hand-written versions of built-ins ----------
const HINTS = [
  { re: /while\s*\(\s*\w+\.length\s*<\s*\w+\s*\)\s*\w+\s*=\s*\w+\s*\+\s*\w+/, use: 'String.prototype.padStart' },
  { re: /while\s*\(\s*\w+\.length\s*<\s*\w+\s*\)\s*\w+\s*=\s*\w+\s*\+\s*['"`]/, use: 'String.prototype.padEnd' },
  { re: /let\s+seen\s*=\s*false/, use: 'a Set (new Set(list)) or Array.prototype.includes' },
  { re: /JSON\.parse\(\s*JSON\.stringify\(/, use: 'structuredClone' },
  { re: /\.filter\(\s*\(?(\w+)\)?\s*,\s*(\w+)\s*,\s*(\w+)\)?\s*=>\s*\3\.indexOf\(\s*\1\s*\)\s*===\s*\2/, use: 'a Set' },
  { re: /Object\.keys\(\w+\)\.forEach\(\s*\(?(\w+)\)?\s*=>\s*\w+\[\1\]\s*=\s*\w+\[\1\]/, use: 'Object.assign or spread' },
  { re: /\.split\(['"]['"]\)\.reverse\(\)\.join\(['"]['"]\)/, use: 'fine for ASCII; breaks on emoji and accents (use Array.from or Intl.Segmenter)' },
];
const stdlibHints = [];
for (const f of files) {
  const lines = f.text.split(/\r?\n/);
  lines.forEach((l, i) => { for (const h of HINTS) if (h.re.test(l)) stdlibHints.push({ file: f.path, line: i + 1, text: l.trim().slice(0, 120), use: h.use }); });
}

// ---------- shortcuts ledger ----------
const RISKY = /auth|login|logout|session|passw|token|secret|crypt|pay|billing|charge|invoice|refund|money|price|admin|role|permission|delete|remove|purge|migrat|security|webhook/i;
const TRIGGER = /\b(when|once|if|after|before|until|by\s+\d|by\s+(?:q[1-4]|v\d)|v\d+(\.\d+)*|#\d+|[A-Z]{2,}-\d+|over\s+\d|above\s+\d|>\s*\d|more than\s+\d)\b/i;
const shortcuts = [];
for (const f of files) {
  const lines = f.text.split(/\r?\n/);
  lines.forEach((l, i) => {
    const m = l.match(/(?:\/\/|\/\*|\*|#|<!--)\s*(TODO|FIXME|HACK|XXX|shortcut:|ponytail:)\s*:?\s*(.*)$/i);
    if (!m) return;
    const note = m[2].replace(/\*\/|-->/g, '').trim();
    const near = lines.slice(Math.max(0, i - 3), i + 4).join(' ');
    shortcuts.push({
      file: f.path, line: i + 1, marker: m[1].toUpperCase().replace(':', ''), note,
      trigger: TRIGGER.test(note), risky: RISKY.test(f.path) || RISKY.test(near),
    });
  });
}

const out = { root, files: files.length, unusedExports, sameName, sameBody, stdlibHints, shortcuts,
  shortcutsWithoutTrigger: shortcuts.filter((s) => !s.trigger).length, riskyShortcuts: shortcuts.filter((s) => s.risky && !s.trigger).length };

if (asJson) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }

console.log(C.bold(`\nLEAN SCAN — ${files.length} code files (candidates, not findings)\n`));
const section = (title, list, fmt) => {
  console.log(C.bold(`${title} (${list.length})`));
  for (const x of list.slice(0, 30)) console.log('  ' + fmt(x));
  if (list.length > 30) console.log(C.dim(`  … ${list.length - 30} more (--json for all)`));
  console.log('');
};
section('Exported, never mentioned by another file', unusedExports, (x) => `${x.file}  ${x.name}  ${x.kind === 'dead' ? C.yellow('[dead]') : C.dim('[used only in its own file]')}`);
section('Same name exported from several files', sameName, (x) => `${x.name}: ${x.files.join(', ')}`);
section('Identical function bodies', sameBody, (g) => g.join('  =  '));
section('Hand-written built-ins', stdlibHints, (x) => `${x.file}:${x.line}  → ${x.use}`);
section('Shortcuts', shortcuts, (x) => `${x.file}:${x.line}  ${x.marker} ${x.note || '(no text)'}  ${x.trigger ? C.dim('[has trigger]') : C.yellow('[no trigger]')}${x.risky ? C.red(' [risky code]') : ''}`);
process.exit(0);
