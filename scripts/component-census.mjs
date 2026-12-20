#!/usr/bin/env node
// buggie — component-census: the static half of Phase 2.7g (component inventory & standardisation).
//
// Finds every UI component definition in a React/Vue/Svelte codebase and answers:
//   - which ROLES have more than one implementation (3 buttons, 2 modals, 4 pills)?   → duplicates
//   - which components are near-copies of each other (same tags + classes)?           → copy-paste
//   - how many raw native controls bypass the shared components, and where?           → unstandardised
//   - which components are never used, or used once?                                  → dead / one-off
//   - how much code sits in the non-canonical members of each family?                 → bloat
//   - how many hard-coded colours / off-scale pixel values each file carries?         → drift
//
//   node component-census.mjs <root> [--ds <dir-of-shared-components>] [--json]
//
// Heuristic and static: every entry is a candidate to open and judge, not a finding.
// The design-system dir is auto-detected (components/ui, src/components/ui, ui/, design-system/,
// packages/ui) unless --ds is given.

import { existsSync, statSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { walk, read, rel } from './lib.mjs';

const argv = process.argv.slice(2);
const ROOT = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--ds') || '.';
const AS_JSON = argv.includes('--json');
const dsArg = argv.indexOf('--ds') >= 0 ? argv[argv.indexOf('--ds') + 1] : null;
const DS = dsArg || ['components/ui', 'src/components/ui', 'app/components/ui', 'ui', 'src/ui', 'design-system', 'src/design-system', 'packages/ui/src', 'components/primitives']
  .find((d) => existsSync(join(ROOT, d)) && statSync(join(ROOT, d)).isDirectory()) || null;

const UI = /\.(tsx|jsx|vue|svelte)$/;
const SKIP = /(\.test\.|\.spec\.|\.stories\.|__tests__|\/e2e\/)/;
const ROUTE = /(^|\/)(app|pages|routes)\/.*(page|layout|template|loading|error|not-found|route|\+page|\+layout)\.(tsx|jsx|svelte|vue)$|(^|\/)(pages|routes|views|screens)\/[^/]+\.(tsx|jsx|svelte|vue)$/;

const ROLES = [
  ['button', /(button|btn|cta)$/i], ['icon-button', /icon-?button|iconbtn/i],
  ['modal', /(modal|dialog|drawer|sheet|lightbox|overlay)$/i], ['select', /(select|dropdown|picker|combobox|autocomplete|multiselect)$/i],
  ['input', /(input|field|textfield|textbox|textarea|searchbar|searchbox|search)$/i], ['table', /(table|datagrid|grid|datatable)$/i],
  ['card', /(card|tile|panel|box)$/i], ['badge', /(badge|pill|chip|tag|status|label|lozenge)$/i],
  ['tabs', /(tabs?|tabbar|segmented|segment)$/i], ['tooltip', /(tooltip|popover|hint|hovercard)$/i],
  ['toast', /(toast|snackbar|notification|alert|banner)$/i], ['avatar', /avatar/i],
  ['loading', /(spinner|loader|loading|skeleton|shimmer)$/i], ['empty-state', /(empty|emptystate|placeholder|zerostate)$/i],
  ['pagination', /(pagination|pager|paginator)$/i], ['date', /(datepicker|daterange|calendar|dateinput)$/i],
  ['toggle', /(toggle|switch|checkbox|radio)$/i], ['menu', /(menu|contextmenu|actionmenu|kebab|overflow)$/i],
  ['header', /(pageheader|header|titlebar|toolbar)$/i], ['icon', /^icon$|icons?$/i],
];
const roleOf = (name) => (ROLES.find(([, re]) => re.test(name)) || [null])[0];

const components = [];
const files = [];
for (const abs of walk(ROOT)) {
  const file = rel(ROOT, abs);
  if (!UI.test(file) && !/\.(ts|js)x?$/.test(file)) continue;
  if (SKIP.test('/' + file)) continue;
  const src = read(abs);
  if (!src) continue;
  const inDS = DS ? file.startsWith(DS + '/') : false;
  const loc = src.split(/\r?\n/).length;
  const hex = (src.match(/#[0-9a-fA-F]{3,8}\b/g) || []).filter((h) => !/^#[0-9]+$/.test(h)).length;
  const rgb = (src.match(/\brgba?\(\s*\d/g) || []).length;
  const arbitrary = (src.match(/\[(#|\d+px|\d+rem|rgb)/g) || []).length; // Tailwind arbitrary values
  const inlineStyle = (src.match(/style=\{\{/g) || []).length;
  const natives = {
    button: (src.match(/<button[\s>]/g) || []).length, select: (src.match(/<select[\s>]/g) || []).length,
    input: (src.match(/<input[\s>]/g) || []).length, table: (src.match(/<table[\s>]/g) || []).length,
    dialog: (src.match(/<dialog[\s>]/g) || []).length, textarea: (src.match(/<textarea[\s>]/g) || []).length,
  };
  files.push({ file, inDS, loc, hex, rgb, arbitrary, inlineStyle, natives, src });

  const defs = new Set();
  if (/\.(vue|svelte)$/.test(file)) defs.add(basename(file, extname(file)));
  for (const m of src.matchAll(/export\s+(?:default\s+)?(?:async\s+)?function\s+([A-Z]\w*)|(?:export\s+)?const\s+([A-Z]\w*)\s*(?::[^=]+)?=\s*(?:React\.)?(?:forwardRef|memo|styled|\(|function|async\s*\()/g)) defs.add(m[1] || m[2]);
  if (!defs.size) continue;
  for (const name of defs) {
    // Token signature: JSX tags + class tokens, for near-duplicate detection.
    const tags = [...src.matchAll(/<([a-z][a-z0-9-]*)[\s>/]/g)].map((m) => m[1]);
    const classes = [...src.matchAll(/class(?:Name)?=["'`{]([^"'`}]+)/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c && !/[${}]/.test(c));
    const attrs = [...src.matchAll(/\s([a-zA-Z][\w-]*)=[{"'`]/g)].map((m) => m[1]);
    const params = [...src.matchAll(/\(\s*\{([^}]*)\}/g)].flatMap((m) => m[1].split(',').map((x) => x.trim().split(/[\s=:]/)[0])).filter(Boolean);
    const classParts = [...src.matchAll(/className=\{?[`"']([^`"']+)/g)].flatMap((m) => m[1].replace(/\$\{[^}]*\}/g, ' ').split(/\s+/)).filter((c) => c && c.length > 1);
    components.push({ name, file, inDS, loc: Math.round(loc / defs.size), role: roleOf(name), route: ROUTE.test(file),
      sig: new Set([...tags.map((t) => 't:' + t), ...classes.map((c) => 'c:' + c), ...classParts.map((c) => 'c:' + c), ...attrs.map((a) => 'a:' + a), ...params.map((p) => 'p:' + p)]) });
  }
}

// Usage counts: <Name or Name( or {Name} imports, outside the defining file.
const allSrc = files.map((f) => [f.file, f.src]);
for (const c of components) {
  const re = new RegExp(`<${c.name}[\\s/>.]`, 'g');
  c.uses = 0; c.usedIn = [];
  for (const [file, src] of allSrc) {
    if (file === c.file) continue;
    const n = (src.match(re) || []).length;
    if (n) { c.uses += n; c.usedIn.push(file); }
  }
}

// Families: more than one component playing the same role.
const families = {};
for (const c of components.filter((c) => c.role && !c.route)) (families[c.role] ||= []).push(c);
const dupFamilies = Object.entries(families).filter(([, list]) => list.length > 1).map(([role, list]) => {
  const sorted = [...list].sort((a, b) => (b.inDS - a.inDS) || (b.uses - a.uses));
  const canonical = sorted[0];
  return { role, count: list.length, canonical: `${canonical.name} (${canonical.file}, ${canonical.uses} uses)`,
    others: sorted.slice(1).map((c) => ({ name: c.name, file: c.file, uses: c.uses, loc: c.loc })),
    bloatLoc: sorted.slice(1).reduce((n, c) => n + c.loc, 0) };
}).sort((a, b) => b.bloatLoc - a.bloatLoc);

// Near-duplicates across any components (Jaccard on tag+class tokens).
const near = [];
const big = components.filter((c) => c.sig.size >= 4 && !c.route);
for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) {
  const a = big[i].sig, b = big[j].sig;
  let inter = 0; for (const t of a) if (b.has(t)) inter++;
  const jac = inter / (a.size + b.size - inter);
  if (jac >= 0.6 && big[i].file !== big[j].file) near.push({ a: `${big[i].name} (${big[i].file})`, b: `${big[j].name} (${big[j].file})`, similarity: Math.round(jac * 100) / 100 });
}
near.sort((x, y) => y.similarity - x.similarity);

const nativeOutsideDS = files.filter((f) => !f.inDS).map((f) => ({ file: f.file, ...f.natives, total: Object.values(f.natives).reduce((a, b) => a + b, 0) }))
  .filter((f) => f.total > 0).sort((a, b) => b.total - a.total);
const drift = files.map((f) => ({ file: f.file, hex: f.hex, rgb: f.rgb, arbitrary: f.arbitrary, inlineStyle: f.inlineStyle, total: f.hex + f.rgb + f.arbitrary + f.inlineStyle }))
  .filter((f) => f.total > 0 && !/(tokens|theme|colors|palette|tailwind\.config|globals?\.css)/i.test(f.file)).sort((a, b) => b.total - a.total);
const dead = components.filter((c) => c.uses === 0 && !c.route && !/^(default|App|Root|Layout|Page|Providers?)$/.test(c.name)).map((c) => `${c.name} (${c.file})`);
const oneOff = components.filter((c) => c.uses === 1 && c.role && !c.inDS && c.loc > 40 && families[c.role]?.length > 1).map((c) => `${c.name} (${c.file}, ${c.loc} lines, role ${c.role})`);

const result = {
  root: ROOT, designSystemDir: DS || '(none detected — that is itself a finding to check: there is no shared component layer)',
  note: 'Candidates, not findings. Open each one and judge.',
  summary: { components: components.length, duplicateFamilies: dupFamilies.length, nearDuplicatePairs: near.length,
    rawNativesOutsideDS: nativeOutsideDS.reduce((n, f) => n + f.total, 0), filesWithHardcodedStyle: drift.length,
    deadComponents: dead.length, oneOffs: oneOff.length, bloatLocInNonCanonical: dupFamilies.reduce((n, f) => n + f.bloatLoc, 0) },
  duplicateFamilies: dupFamilies, nearDuplicates: near.slice(0, 40), rawNativesOutsideDS: nativeOutsideDS.slice(0, 40),
  hardcodedStyle: drift.slice(0, 40), dead: dead.slice(0, 60), oneOffs: oneOff.slice(0, 40),
};

if (AS_JSON) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`COMPONENT CENSUS — ${ROOT}   shared components: ${DS || 'none detected'}`);
  for (const [k, v] of Object.entries(result.summary)) console.log(`  ${k.padEnd(26)} ${v}`);
  for (const f of dupFamilies.slice(0, 12)) console.log(`\n  ${f.role}: ${f.count} implementations · canonical ${f.canonical}\n    ${f.others.map((o) => `${o.name} ${o.file} (${o.uses} uses, ${o.loc} lines)`).join('\n    ')}`);
  if (near.length) { console.log('\nnear-duplicates:'); for (const n of near.slice(0, 10)) console.log(`  ${n.similarity}  ${n.a}  ≈  ${n.b}`); }
  if (nativeOutsideDS.length) { console.log('\nraw native controls outside the shared components:'); for (const f of nativeOutsideDS.slice(0, 10)) console.log(`  ${f.file}  button ${f.button} · select ${f.select} · input ${f.input} · table ${f.table} · dialog ${f.dialog}`); }
}
