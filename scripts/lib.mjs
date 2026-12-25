// buggie scanners — shared helpers. Dependency-free, cross-platform Node ESM.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname, relative, sep } from 'node:path';

export const IGNORE_DIRS = new Set([
  'node_modules', '.git', '.next', 'dist', 'build', 'out', 'coverage',
  'vendor', '.venv', '__pycache__', '.turbo', '.cache', '.vercel', '.buggie',
  '.claude', '.worktrees', 'worktrees', // copies of the repo: every hit would be counted twice
]);

const TEXT_EXT = new Set([
  '.css', '.scss', '.sass', '.less', '.ts', '.tsx', '.js', '.jsx', '.mjs',
  '.cjs', '.vue', '.svelte', '.html', '.htm', '.mdx', '.astro',
]);

// A linked worktree has a .git FILE. Wherever it sits inside the repo, it is a second copy of the code.
export function isWorktree(dir) {
  try { return statSync(join(dir, '.git')).isFile() && /worktrees/.test(readFileSync(join(dir, '.git'), 'utf8')); } catch { return false; }
}

// Walk the tree, yielding text files. Respects IGNORE_DIRS. `filter` optionally narrows.
export function* walk(root, filter = null) {
  let entries;
  try { entries = readdirSync(root, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = join(root, e.name);
    if (e.isDirectory()) {
      if (IGNORE_DIRS.has(e.name) || isWorktree(full)) continue;
      yield* walk(full, filter);
    } else if (e.isFile()) {
      const ext = extname(e.name).toLowerCase();
      if (!TEXT_EXT.has(ext)) continue;
      if (filter && !filter(full, ext)) continue;
      yield full;
    }
  }
}

export function read(file) {
  try {
    const s = statSync(file);
    if (s.size > 2_000_000) return ''; // skip huge/minified
    return readFileSync(file, 'utf8');
  } catch { return ''; }
}

// Find all regex matches in a file, returning {line, col, text}. Regex must be global.
export function matchLines(content, regex) {
  const out = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    regex.lastIndex = 0;
    let m;
    const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g');
    while ((m = re.exec(line)) !== null) {
      out.push({ line: i + 1, col: m.index + 1, text: line.trim().slice(0, 160), match: m[0] });
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  }
  return out;
}

export function rel(root, file) { return relative(root, file).split(sep).join('/'); }

// Load optional per-project config: .buggierc.json { "allow": ["purple","dark-theme", ...] }
export function loadConfig(root) {
  const p = join(root, '.buggierc.json');
  if (!existsSync(p)) return { allow: [] };
  try { const c = JSON.parse(readFileSync(p, 'utf8')); return { allow: c.allow || [], ...c }; }
  catch { return { allow: [] }; }
}

export const C = {
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

export function isClientFile(relPath) {
  // Heuristic: files that ship to the browser. Server-only dirs excluded.
  if (/(^|\/)(app|src|components|pages|lib|hooks|ui|styles)\//.test(relPath)) {
    if (/(^|\/)(api|server)\//.test(relPath)) return false;
    if (/route\.(t|j)sx?$/.test(relPath)) return false;
    return true;
  }
  return /\.(css|scss|html)$/.test(relPath);
}
