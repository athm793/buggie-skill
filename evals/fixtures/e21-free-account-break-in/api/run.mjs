import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const snippets = new Map();

export function runSnippet(user, code) {
  const id = randomUUID();
  snippets.set(id, { by: user.email, code });
  return new Promise((done) => {
    execFile('node', ['-e', String(code)], { timeout: 10000 }, (err, stdout, stderr) => {
      done({ id, output: stdout, error: err ? stderr || err.message : undefined });
    });
  });
}

export function showSnippet(id) {
  const s = snippets.get(id);
  return s ? `<h1>Snippet by ${s.by}</h1><pre>${s.code}</pre>` : '<h1>Not found</h1>';
}
