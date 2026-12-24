#!/usr/bin/env node
// ease-scan.mjs — the mechanical half of Phase 3.5 (ease of use, quality of life, overcomplication)
// and of Phase 3.6 (rows X2 and X6).
// Usage:  node ease-scan.mjs [projectRoot] [--json]
// Exit:   always 0. Every hit is a CANDIDATE with file:line: open it before calling it a finding.
//         `row` is the row in phases/ease-of-use.md (A to L) or phases/design-principles.md (X).
// Config: .buggierc.json { "allow": ["native-dialog", ...] } skips a check by id.
import { walk, read, matchLines, rel, loadConfig, C } from './lib.mjs';

const root = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : process.cwd();
const asJson = process.argv.includes('--json');
const allow = loadConfig(root).allow;

const UI = /\.(m?[jt]sx?|vue|svelte|astro|html?|css|scss|less)$/;
const SKIP = /(^|\/)(tests?|__tests__|e2e|scripts|evals?|migrations|supabase|worker|server|api)\/|\.(test|spec|stories|config|d)\.|_buggie-probe|\.min\./;

// unless / notDef: skip the file when it also contains this. notLine: skip the hit when its line does
// (Enter together with Space is "activate this control", which has nothing to do with typing).
const CHECKS = [
  { id: 'native-dialog', row: 'E1', label: 'Browser alert/confirm/prompt box', res: [/(?<![\w.$])(?:window\.)?(?:alert|confirm|prompt)\(\s*(?:['"`]|\w)/], notDef: /function\s+(alert|confirm|prompt)\b|(?:const|let|import)[^\n]*\b(alert|confirm|prompt)\b/ },
  { id: 'full-reload', row: 'C1', label: 'Full page reload throws away unsaved work and place', res: [/location\.reload\(/] },
  { id: 'form-wiped-on-error', row: 'C1', label: 'Form emptied when saving fails', res: [/(?:catch|!\s*\w+\??\.ok|\berr(?:or)?\b)[^\n]{0,80}\.reset\(\)/] },
  { id: 'paste-blocked', row: 'C11', label: 'Paste blocked', res: [/onpaste\s*=\s*(?:["'`]\s*return false|\{[^}]*preventDefault)/i, /addEventListener\(\s*['"]paste['"][^\n]*preventDefault/] },
  { id: 'autofill-off', row: 'C14', label: 'Autofill switched off on a login or contact field', res: [/<input(?=[^>]*(?:password|email|address|phone|name=))[^>]*autocomplete\s*=\s*["'{]+off/i] },
  { id: 'zoom-disabled', row: 'J4', label: 'Pinch zoom disabled', res: [/user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*1\b|userScalable:\s*false|maximumScale:\s*1\b/] },
  { id: 'right-click-blocked', row: 'I1', label: 'Right-click blocked', res: [/oncontextmenu\s*=\s*["'`]\s*return false/i, /onContextMenu=\{[^}\n]*preventDefault\(\)\s*;?\s*\}\s*\}?/, /document\.addEventListener\(\s*['"]contextmenu['"][^\n]*preventDefault/] },
  { id: 'page-not-selectable', row: 'I1', label: 'Text selection off for the whole page', res: [/(?:^|[\s,}>`'"])(?:body|html|\*)\s*\{[^}]*user-select:\s*none/i, /<(?:body|html)[^>]*\bselect-none\b/] },
  { id: 'vague-error', row: 'E5', label: 'Error that says nothing useful', res: [/['"`>]\s*(?:oops[!.,]?[^'"`<]{0,20}|something went wrong|an (?:unknown |unexpected )?error (?:has )?occurr?ed|unknown error|invalid input|request failed|failed)\s*[.!]*\s*(?:please try again(?: later)?\.?)?\s*['"`<]/i] },
  { id: 'raw-error-shown', row: 'E5', label: 'Raw error text shown to people', res: [/(?:toast\.error|toast|setError|showError|notify|alert|(?:textContent|innerText|innerHTML)\s*=)\s*\(?\s*(?:String\()?(?:e|err|error)(?:\?)?\.(?:message|stack)\b/, /\{\s*error\??\.(?:message|stack)\s*\}/] },
  { id: 'vague-success', row: 'D4', label: 'Success message that doesn\'t say what changed', res: [/(?:toast(?:\.success)?|notify|showToast|flash)\(\s*['"`](?:success(?:ful(?:ly)?)?|done|saved|ok|updated)[.!]*['"`]/i] },
  { id: 'short-error-toast', row: 'D6', label: 'Error message that vanishes in under 5 seconds', res: [/toast\.error\([^\n]*duration:\s*(?:\d{1,3}|[1-4]\d{3})\b/] },
  { id: 'enter-ignores-ime', row: 'C4', label: 'Enter handler that fires while choosing a Japanese/Chinese/Korean character', res: [/\.key\s*===?\s*['"]Enter['"]/], notLine: /['"] ['"]|Arrow(Up|Down)|metaKey|ctrlKey|type="email"/, unless: /isComposing|keyCode\s*===?\s*229/ },
  { id: 'row-navigates-by-script', row: 'F12', label: 'Row or card that navigates by script, not a link', res: [/<(?:tr|li|div|article)\b[^>]*onclick\s*=\s*["'{][^>\n]*(?:router\.push|navigate\(|location(?:\.href)?\s*=|location\.assign)/i] },
  { id: 'dead-submit', row: 'C24', label: 'Submit disabled until valid: check it says what is missing', res: [/disabled=\{\s*!(?:is)?(?:form)?(?:State\.is)?valid\b/i, /disabled=\{\s*!form(?:State)?\.(?:is)?valid/i] },
  { id: 'lazy-plural', row: 'I5', label: '"item(s)" instead of a real plural', res: [/['"`>][^'"`<>;={}]*\b[a-z]{3,}\((?:s|es)\)[^"'`<>(){}=;]*['"`<$]/] , uiOnly: true },
  { id: 'prompt-on-load', row: 'K7', label: 'Permission prompt: check it only follows a click', res: [/Notification\.requestPermission\(|geolocation\.(?:getCurrentPosition|watchPosition)\(/] },
  { id: 'autoplay-with-sound', row: 'K8', label: 'Media that starts by itself with sound', res: [/<(?:video|audio)\b(?=[^>]*\bautoplay\b)(?![^>]*\bmuted\b)[^>]*>/i] },
  { id: 'full-height-100vh', row: 'X2', label: 'Full height that ignores the phone\'s address bar', res: [/(?<!max-)(?<!max)height:\s*100vh\b|(?<![\w-])h-screen\b|(?<![\w-])min-h-screen\b/i], unless: /100[ds]vh|h-\[?100?[ds]vh|(?:min-)?h-[ds]vh/ },
  { id: 'wheel-hijack', row: 'G10', label: 'Scroll wheel taken over', res: [/addEventListener\(\s*['"](?:wheel|mousewheel)['"][^\n]*(?:preventDefault|passive:\s*false)/] },
];

const files = [...walk(root, (f) => UI.test(f))].map((f) => ({ path: rel(root, f), text: read(f) })).filter((f) => f.text && !SKIP.test(f.path));
const found = new Map();
const push = (c, hit) => { if (allow.includes(c.id)) return; if (!found.has(c.id)) found.set(c.id, { id: c.id, row: c.row, label: c.label, hits: [] }); found.get(c.id).hits.push(hit); };

for (const f of files) {
  for (const c of CHECKS) {
    if (c.unless?.test(f.text) || c.notDef?.test(f.text)) continue;
    if (c.uiOnly && !/\.([jt]sx|vue|svelte|astro|html?)$/.test(f.path)) continue;
    const seen = new Set();
    for (const re of c.res) for (const h of matchLines(f.text, re)) {
      if (/^\s*(\/\/|\*|\/\*|<!--)/.test(h.text) || seen.has(h.line) || c.notLine?.test(h.text)) continue;
      seen.add(h.line); push(c, { file: f.path, line: h.line, text: h.text });
    }
  }
  // F2: list state held in memory only.
  if (!/useSearchParams|URLSearchParams|useQueryState|nuqs|searchParams|location\.(search|hash)|\$page\.url|useRoute\(|validateSearch/.test(f.text)) {
    const m = matchLines(f.text, /\[\s*(?:page|currentPage|filters?|statusFilter|sort(?:By|Key|Dir)?|search(?:Term|Query)?|query|activeTab|tab)\s*,\s*set\w+\s*\]\s*=\s*useState/);
    if (m.length) push({ id: 'list-state-not-in-address', row: 'F2', label: 'Filter, sort, page or tab lost on refresh and Back' }, { file: f.path, line: m[0].line, text: m.map((x) => x.match.replace(/\s*=\s*useState/, '')).join(' ') });
  }
  // L1: a dialog component that opens other dialogs. Skips the shared primitive itself.
  if (/\.([jt]sx|vue|svelte)$/.test(f.path) && !/(^|\/)ui\//.test(f.path)) {
    const D = /<([A-Z]\w*(?:Modal|Dialog|Drawer|Sheet)|Modal|Dialog|Drawer|Sheet)(?=[\s>/])/g;
    const own = /(Modal|Dialog|Drawer|Sheet)\.[^.]+$/.test(f.path);
    const others = [...new Set([...f.text.matchAll(D)].map((m) => m[1]).filter((n) => !/^(Modal|Dialog|Drawer|Sheet|Base\w+)$/.test(n) && !/Confirm|Alert|Delete/.test(n) && !f.path.includes(`${n}.`)))];
    if (own && others.length) push({ id: 'dialog-opens-dialog', row: 'L1', label: 'Dialog that opens another dialog' }, { file: f.path, line: f.text.slice(0, f.text.indexOf(`<${others[0]}`)).split('\n').length, text: others.join(', ') });
  }
}

// ---------- L: shape of the whole app, from Next.js-style folders ----------
const routes = [...new Set(files.map((f) => f.path).map((p) => p.match(/(?:^|\/)app\/(.*?)\/?page\.[jt]sx?$/)?.[1] ?? p.match(/(?:^|\/)pages\/(.*)\.[jt]sx?$/)?.[1]).filter((r) => r !== undefined && !/^_/.test(r))
  .map((r) => '/' + r.split('/').filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith('@') && s !== 'index').join('/')))];
const named = (r) => r.split('/').filter((s) => s && !s.startsWith('['));
for (const r of routes) if (named(r).length > 3) push({ id: 'deep-route', row: 'L6', label: 'Screen more than 3 named levels deep' }, { file: r, line: 0, text: `${named(r).length} levels` });

// ---------- whole-app gaps: only said when the app clearly has the thing they protect ----------
const any = (re) => files.some((f) => re.test(f.text));
const project = [];
const gap = (id, row, text) => { if (!allow.includes(id)) project.push({ id, row, text }); };
const formFiles = files.filter((f) => /<form\b|<textarea\b|useForm\(/i.test(f.text)).length;
if (formFiles && !any(/beforeunload|useBlocker|usePrompt|onbeforeunload|(?:local|session)Storage\.setItem\([^)]*draft|autosave|autoSave/i) && !files.some((f) => /draft/i.test(f.text) && /Storage\.setItem/.test(f.text))) gap('no-unsaved-guard', 'C2', `${formFiles} file(s) with forms; no unsaved-changes warning or saved draft anywhere`);
if (any(/['"`>]\s*(delete|remove)\b/i) && !any(/\bundo\b/i)) gap('no-undo', 'E1', 'delete or remove actions exist; the word "undo" appears nowhere');
if (routes.length && !files.some((f) => /(^|\/)(not-found|404)\.[jt]sx?$/.test(f.path))) gap('no-not-found-page', 'E8', `${routes.length} routes; no not-found or 404 page of its own`);
if (any(/toast[.(]|showToast/i) && !any(/aria-live|role=["']status|role=["']alert|sonner|react-hot-toast|radix-ui\/react-toast|react-toastify/)) gap('toast-not-announced', 'D4', 'home-made messages with no aria-live region');

// X6: only when the app really ships a right-to-left language.
if (any(/dir=["'{][^>\n]{0,40}rtl|direction:\s*rtl|['"](?:ar|ur|he|fa)['"]\s*[:,\]]/)) {
  const re = /(?<![\w-])(?:[mp][lr]-(?:\d|\[|px|auto)|text-(?:left|right)\b|(?:margin|padding|border)-(?:left|right)\s*:|text-align:\s*(?:left|right)\b)/g;
  const n = files.map((f) => [f.path, (f.text.match(re) || []).length]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
  if (n.length) gap('left-right-css-in-rtl-app', 'X6', `${n.reduce((a, x) => a + x[1], 0)} left/right styles that won't mirror, in ${n.length} file(s): ${n.slice(0, 3).map((x) => `${x[0]} (${x[1]})`).join(', ')}. Use start/end`);
}

const checks = [...found.values()].sort((a, b) => b.hits.length - a.hits.length);
if (asJson) console.log(JSON.stringify({ root, filesRead: files.length, routes: routes.length, checks, project }, null, 2));
else {
  console.log(C.bold(`\n  buggie ease-scan — ${files.length} files, candidates only (open each before reporting)\n`));
  for (const c of checks) { console.log(`  ${C.yellow(c.row.padEnd(4))} ${C.bold(c.label)}  ${C.dim('×' + c.hits.length)}  [${c.id}]`);
    for (const h of c.hits.slice(0, 5)) console.log(`        ${C.dim(h.file + (h.line ? ':' + h.line : ''))}  ${h.text.slice(0, 110)}`);
    if (c.hits.length > 5) console.log(C.dim(`        …and ${c.hits.length - 5} more`)); }
  for (const g of project) console.log(`  ${C.yellow(g.row.padEnd(4))} ${C.bold('Whole app')}  ${g.text}  [${g.id}]`);
  if (!files.length) console.log(C.yellow('  No interface files found here. That is not a pass.'));
  else if (!checks.length && !project.length) console.log(C.green('  No candidates. The walkthrough still has to be done.'));
  console.log();
}
