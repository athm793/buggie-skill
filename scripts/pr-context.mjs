#!/usr/bin/env node
// pr-context.mjs — what a pull request was for, and what review bots already said about it.
// Usage:  node pr-context.mjs [<PR number or URL>] [--repo owner/name] [--json]
//         (no number = the PR for the current branch)
// Needs the GitHub CLI (`gh`), signed in. Read-only: it never comments, approves or labels.
//
// Output:
//   pr         number, title, body, url, base, head, changed files
//   issues     issues the PR closes (title + body): the task the change was meant to do
//   botClaims  every comment from a review bot, as a candidate finding for the skeptic panel:
//              {source: "bot:<login>", file, line, claim, url}. A bot claim is never reported as is.
//   humans     how many human review comments exist (they are read by the code reviewer, not scored)
import { spawnSync } from 'node:child_process';

const argv = process.argv.slice(2);
const asJson = argv.includes('--json');
const ri = argv.indexOf('--repo');
const repoArg = ri >= 0 ? argv[ri + 1] : null;
const target = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--repo') || '';

function gh(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) { console.error('pr-context: the GitHub CLI (gh) is not installed'); process.exit(2); }
  if (r.status !== 0) { console.error(`pr-context: gh ${args.slice(0, 3).join(' ')} failed: ${(r.stderr || '').trim()}`); process.exit(2); }
  return r.stdout;
}
const repoFlag = repoArg ? ['--repo', repoArg] : [];

const view = JSON.parse(gh(['pr', 'view', ...(target ? [target] : []), ...repoFlag, '--json',
  'number,title,body,url,baseRefName,headRefName,files,closingIssuesReferences']));
const [, owner, name] = view.url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\//) || [];
const api = (path) => JSON.parse(gh(['api', '--paginate', '--slurp', path])).flat();

const issues = (view.closingIssuesReferences || []).map((i) => {
  const full = JSON.parse(gh(['issue', 'view', String(i.number), '--repo', `${owner}/${name}`, '--json', 'number,title,body,url']));
  return { number: full.number, title: full.title, body: full.body, url: full.url };
});

// Review bots: GitHub marks app accounts as type "Bot" and their logins end in [bot]. Some
// review services post from ordinary-looking accounts, so known names are matched too.
const KNOWN = /coderabbit|greptile|sourcery|sonar|deepsource|codacy|copilot|cursor|bugbot|qodo|codeant|ellipsis|graphite|korbit|snyk|semgrep|codecov/i;
const isBot = (u) => !!u && (u.type === 'Bot' || /\[bot\]$/.test(u.login) || KNOWN.test(u.login));

// Strip what bots wrap around the claim: HTML comments, collapsed sections, badges, suggestion fences.
const clean = (s) => String(s || '')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<details>[\s\S]*?<\/details>/g, '')
  .replace(/<[^>]+>/g, '')
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/```[\s\S]*?```/g, '[code]')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

// The bot's own label ("Major", "Nitpick") is kept as a hint only: the skeptic panel decides severity.
const botSeverity = (s) => (String(s || "").match(/\b(critical|major|minor|nitpick|trivial|high|medium|low)\b/i) || [])[1]?.toLowerCase() || null;
// Drop leading badge lines (only bold labels, dots and symbols) so the claim starts with its first sentence.
const claimText = (s) => {
  const lines = clean(s).split("\n");
  while (lines.length && /^[^A-Za-z0-9]*(\*\*[^*]+\*\*[^A-Za-z0-9*]*)*$/.test(lines[0].trim())) lines.shift();
  return lines.join("\n").trim().slice(0, 1200);
};

const inline = api(`repos/${owner}/${name}/pulls/${view.number}/comments`);
const general = api(`repos/${owner}/${name}/issues/${view.number}/comments`);
const reviews = api(`repos/${owner}/${name}/pulls/${view.number}/reviews`);

const botClaims = [];
for (const c of inline) if (isBot(c.user)) botClaims.push({ source: `bot:${c.user.login}`, file: c.path, line: c.line || c.original_line || null, bot_severity: botSeverity(clean(c.body).slice(0, 200)), claim: claimText(c.body), url: c.html_url });
for (const c of [...general, ...reviews]) {
  if (!isBot(c.user) || !clean(c.body)) continue;
  // Summary comments ("Walkthrough", "No issues found") are context, not claims; keep them short and fileless.
  botClaims.push({ source: `bot:${c.user.login}`, file: null, line: null, claim: clean(c.body).slice(0, 1200), url: c.html_url, summary: true });
}
const humans = [...inline, ...general, ...reviews].filter((c) => c.user && !isBot(c.user) && clean(c.body)).length;

const out = {
  pr: { number: view.number, title: view.title, body: view.body, url: view.url, base: view.baseRefName, head: view.headRefName, files: (view.files || []).map((f) => f.path) },
  issues, botClaims, humans,
};

if (asJson) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }
console.log(`\nPR #${out.pr.number}  ${out.pr.title}\n  ${out.pr.url}  (${out.pr.files.length} files, ${out.pr.head} → ${out.pr.base})`);
console.log(`\nTASK\n  ${(out.pr.body || '(no description)').split('\n').slice(0, 12).join('\n  ')}`);
for (const i of issues) console.log(`\n  closes #${i.number}: ${i.title}`);
console.log(`\nBOT CLAIMS (${botClaims.filter((b) => !b.summary).length} inline, ${botClaims.filter((b) => b.summary).length} summary)`);
for (const b of botClaims.filter((b) => !b.summary).slice(0, 40)) console.log(`  ${b.source}  ${b.file}:${b.line}  [${b.bot_severity || "-"}] ${b.claim.split('\n')[0].slice(0, 100)}`);
console.log(`\n${humans} human review comment(s)\n`);
