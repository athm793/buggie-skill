#!/usr/bin/env node
// slop-scan.mjs — deterministic AI-slop / "vibe-coded" design tell scanner (buggie Appendix A).
// Usage:  node slop-scan.mjs [projectRoot] [--json]
// Exit:   1 if any HIGH-signal tell is found (CI gate), else 0.
// Config: .buggierc.json { "allow": ["purple","dark-theme","all-caps-eyebrow", ...] } suppresses tells by id.
import { walk, read, matchLines, rel, loadConfig, C } from './lib.mjs';

const root = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : process.cwd();
const asJson = process.argv.includes('--json');
const cfg = loadConfig(root);

// Each tell: id, label, severity (high|med), regexes[], note. HIGH tells gate CI.
const TELLS = [
  { id: 'purple', sev: 'high', label: 'AI-purple / violet gradient or accent',
    res: [/\b(?:from|via|to)-(?:purple|violet|indigo|fuchsia)-\d{2,3}\b/i, /#(?:8b5cf6|7c3aed|a855f7|6366f1|818cf8|c084fc)\b/i, /linear-gradient\([^)]*(?:purple|violet|indigo|#8b5cf6|#7c3aed)/i],
    note: 'Pick ONE real brand color (not violet). Solid fill, or a subtle gradient in the brand hue only.' },
  { id: 'gradient-text', sev: 'high', label: 'Gradient hero text',
    res: [/bg-clip-text[^"'`]*text-transparent|text-transparent[^"'`]*bg-clip-text/i, /-webkit-background-clip:\s*text/i],
    note: 'Use a solid color; create emphasis with type scale/weight, not a rainbow.' },
  { id: 'neon-glow', sev: 'high', label: 'Neon glow / large colored box-shadow',
    res: [/box-shadow:\s*0\s+0\s+\d{2,}px/i, /shadow-\[[^\]]*0_0_\d{2,}px[^\]]*\]/i, /drop-shadow-\[[^\]]*rgb/i],
    note: 'Flat cards + 1px hairline border; reserve elevation for genuinely floating layers.' },
  { id: 'emoji-icon', sev: 'high', label: 'Emoji used as an icon',
    res: [/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}]/u],
    note: 'Use inline SVG (Lucide-style, currentColor). Never emoji glyphs in UI.',
    clientOnly: true },
  { id: 'inter-only', sev: 'med', label: 'Inter as the default/only font',
    res: [/font-family:\s*['"]?Inter\b/i, /fontFamily:\s*['"`]Inter\b/, /next\/font[^\n]*\bInter\b/, /\bInter\b[^\n]{0,20}(?:sans-serif|subsets)/],
    note: 'Choose a deliberate type pairing that fits the brand.' },
  { id: 'left-rail', sev: 'med', label: 'Colored left-border rail on cards',
    res: [/border-l-[234]\b/, /border-left:\s*\d+px\s+solid/i],
    note: 'Convey status with a pill/dot, not a colored side rail.' },
  { id: 'all-caps-eyebrow', sev: 'med', label: 'All-caps + wide-tracking eyebrow labels',
    res: [/uppercase[^"'`]{0,40}tracking-(?:wider|widest)/i, /text-transform:\s*uppercase[^;]*letter-spacing/i],
    note: 'Sentence case; keep uppercase only where the project declares it.' },
  { id: 'over-rounded', sev: 'med', label: 'Blanket over-rounding',
    res: [/\brounded-3xl\b/],
    note: 'Apply a chosen radius scale intentionally, not rounded-3xl everywhere.' },
  { id: 'mesh-blob', sev: 'med', label: 'Mesh-blob / blur-3xl decorative background',
    res: [/\bblur-3xl\b/, /radial-gradient\([^)]*(?:circle|ellipse)[^)]*(?:purple|violet|pink|blue)/i],
    note: 'Remove, or keep one subtle brand-hue element.' },
  { id: 'placeholder', sev: 'med', label: 'Placeholder content shipped',
    res: [/lorem ipsum/i, /\bYour Company\b/, />[^<]*\bAcme\b[^<]*</, /href=["']#["']/],
    note: 'Ship real content or remove the section.' },
  { id: 'generic-copy', sev: 'med', label: 'Generic AI marketing copy',
    res: [/\b(?:Unlock|Supercharge|Seamless(?:ly)?|Effortless(?:ly)?|Elevate|Transform your)\b/],
    note: 'Replace with specific, concrete copy (run /avoid-ai-writing).' },
];

// dark-theme is detected separately (presence + absence-of-toggle heuristic)
const results = new Map(); // id -> {tell, hits:[{file,line,text}]}
let darkBgHits = 0, hasToggle = false;

for (const file of walk(root)) {
  const relPath = rel(root, file);
  const content = read(file);
  if (!content) continue;

  if (/prefers-color-scheme|useTheme|next-themes|data-theme|ThemeProvider|toggleTheme|colorScheme/i.test(content)) hasToggle = true;
  if (/(?:bg-(?:black|zinc-950|slate-950|neutral-950|gray-950)|background:\s*#0[0-9a-f]{5}\b|#0a0a0a|#0b0b0f)/i.test(content)) darkBgHits++;

  const clientish = /\.(tsx|jsx|vue|svelte|astro|html)$/.test(relPath);
  for (const tell of TELLS) {
    if (cfg.allow.includes(tell.id)) continue;
    if (tell.clientOnly && !clientish) continue;
    for (const re of tell.res) {
      const hits = matchLines(content, re);
      if (hits.length) {
        if (!results.has(tell.id)) results.set(tell.id, { tell, hits: [] });
        for (const h of hits) results.get(tell.id).hits.push({ file: relPath, line: h.line, text: h.text });
        break; // one regex per tell per file is enough
      }
    }
  }
}

// permanent-dark heuristic
if (!cfg.allow.includes('dark-theme') && darkBgHits >= 3 && !hasToggle) {
  results.set('dark-theme', { tell: { id: 'dark-theme', sev: 'high', label: 'Permanent dark theme, no light mode / toggle',
    note: 'Choose the theme deliberately and support a light mode; fix body-text contrast to AA.' },
    hits: [{ file: '(project-wide)', line: 0, text: `${darkBgHits} dark backgrounds, no theme toggle detected` }] });
}

const findings = [...results.values()].map(({ tell, hits }) => ({
  id: tell.id, severity: tell.sev, label: tell.label, cure: tell.note,
  count: hits.length, samples: hits.slice(0, 8),
}));
findings.sort((a, b) => (a.severity === b.severity ? b.count - a.count : a.severity === 'high' ? -1 : 1));

const highCount = findings.filter((f) => f.severity === 'high').reduce((n, f) => n + f.count, 0);

if (asJson) {
  console.log(JSON.stringify({ root, tellClasses: findings.length, highSignalHits: highCount, findings }, null, 2));
} else {
  console.log(C.bold(`\n  buggie slop-scan — ${rel(root, root) || '.'}\n`));
  if (!findings.length) { console.log(C.green('  ✓ No AI-slop tells detected.\n')); }
  else {
    for (const f of findings) {
      const tag = f.severity === 'high' ? C.red('HIGH') : C.yellow('MED ');
      console.log(`  ${tag}  ${C.bold(f.label)}  ${C.dim('×' + f.count)}  [${f.id}]`);
      console.log(`        ${C.dim('cure: ' + f.cure)}`);
      for (const s of f.samples.slice(0, 3)) console.log(`        ${C.dim(s.file + (s.line ? ':' + s.line : ''))}  ${s.text}`);
      if (f.count > 3) console.log(C.dim(`        …and ${f.count - 3} more`));
      console.log();
    }
    console.log(C.dim(`  Suppress an owned choice by adding its [id] to .buggierc.json "allow".`));
    console.log(highCount ? C.red(`\n  ✗ ${highCount} high-signal tell hit(s) — reads as vibe-coded.\n`) : C.yellow(`\n  ~ Only medium tells; review against your brand.\n`));
  }
}

process.exit(highCount > 0 ? 1 : 0);
