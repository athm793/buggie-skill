#!/usr/bin/env node
// buggie-scan.mjs — runs both scanners and returns a combined CI exit code.
// Usage:  node buggie-scan.mjs [projectRoot] [--json]
// Exit:   1 if slop HIGH tells OR security CRITICALs, else 0.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : process.cwd();
const passthru = process.argv.slice(2).filter((a) => a.startsWith('--'));

function run(script) {
  const r = spawnSync(process.execPath, [join(here, script), root, ...passthru], { stdio: 'inherit' });
  return r.status || 0;
}

const slop = run('slop-scan.mjs');
const sec = run('sec-scan.mjs');
const code = slop || sec ? 1 : 0;
if (!passthru.includes('--json')) {
  console.log(code ? '\n  buggie-scan: FAIL (see above)\n' : '\n  buggie-scan: PASS\n');
}
process.exit(code);
