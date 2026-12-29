#!/usr/bin/env node
// buggie — domain-check: subdomains that lead nowhere, and whether strangers can send email as this domain (Phase 1.11 DE).
//
//   node domain-check.mjs example.com [--hosts www,app,old] [--json]
//
// Ordinary public DNS look-ups only: it contacts no website and claims nothing. Give it the names from the owner's own DNS
// list; names it isn't given can't be judged. Exit 1 on a HIGH, 2 when DNS can't be read.
import { Resolver } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; }; const domain = args.find((a, i) => !a.startsWith('--') && !['--hosts', '--records'].includes(args[i - 1]))?.toLowerCase().replace(/\.$/, '');
if (!/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(domain || '')) { console.error('usage: domain-check.mjs <domain> [--hosts a,b,c] [--json]'); process.exit(2); }
const canned = opt('--records') && JSON.parse(readFileSync(opt('--records'), 'utf8')); // for the tests: { "TXT example.com": [...], "CNAME www.example.com": [...] }
const dns = new Resolver({ timeout: 4000, tries: 2 }); const NONE = new Set(['ENOTFOUND', 'ENODATA']);
const ask = async (type, name) => { if (canned) return canned[`${type} ${name}`] || []; try { const r = await dns.resolve(name, type); return type === 'TXT' ? r.map((x) => x.join('')) : r; } catch (e) { if (NONE.has(e.code)) return []; throw new Error(`${type} ${name}: ${e.code}`); } };
// Hosts where an abandoned name can be claimed by a new customer.
const CLAIMABLE = /\.(github\.io|herokuapp\.com|herokudns\.com|vercel-dns(-\d+)?\.com|vercel\.app|netlify\.(app|com)|pages\.dev|azurewebsites\.net|cloudapp\.net|cloudapp\.azure\.com|trafficmanager\.net|blob\.core\.windows\.net|s3[\w.-]*\.amazonaws\.com|elasticbeanstalk\.com|myshopify\.com|ghost\.io|readme\.io|surge\.sh|bitbucket\.io|zendesk\.com|webflow\.io|fly\.dev|onrender\.com|up\.railway\.app)\.?$/i;
const found = [], notes = [], add = (severity, id, text, fix) => found.push({ severity, id, text, fix });
try {
  const hosts = [...new Set((opt('--hosts') || 'www').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean).map((h) => (h === domain || h.endsWith(`.${domain}`) ? h : `${h}.${domain}`)))];
  for (const h of hosts) { const [to] = await ask('CNAME', h); if (!to) continue; const lands = (await ask('A', to)).length + (await ask('AAAA', to)).length; if (!lands) add('HIGH', 'dangling-name', `${h} points to ${to}, which no longer exists`, 'delete the DNS record, unless the service is coming back'); else if (CLAIMABLE.test(to)) notes.push(`${h} is served by ${to}: open it. A "no such site" page there means a stranger can claim the name.`); }
  const ns = await ask('NS', domain); if (!ns.length) notes.push(`${domain} has no name servers of its own: is it the main domain?`);
  const spf = (await ask('TXT', domain)).filter((t) => /^v=spf1\b/i.test(t)), mx = await ask('MX', domain); const dmarc = (await ask('TXT', `_dmarc.${domain}`)).find((t) => /^v=DMARC1\b/i.test(t)), policy = dmarc?.match(/;\s*p\s*=\s*(\w+)/i)?.[1]?.toLowerCase();
  if (!spf.length) add('MEDIUM', 'no-spf', 'no SPF record: nothing says who may send email for this domain', mx.length ? 'list the real senders, ending in ~all' : 'it receives no email either, so publish "v=spf1 -all"'); else if (spf.length > 1) add('MEDIUM', 'two-spf', 'two SPF records: receivers treat that as an error', 'merge them into one'); else if (/\s\+?all\b/i.test(spf[0])) add('HIGH', 'spf-allows-all', 'SPF ends in +all: anybody may send as this domain', 'end it in ~all or -all'); else if (!/[~-]all\b|redirect=/i.test(spf[0])) add('MEDIUM', 'spf-open-end', 'SPF names senders but refuses nobody', 'end it in ~all or -all');
  if (!dmarc) add('MEDIUM', 'no-dmarc', 'no DMARC record: fake email in this name isn\'t refused', 'start with p=none and a report address, then move to quarantine and reject'); else if (policy === 'none') add('MEDIUM', 'dmarc-none', 'DMARC only watches (p=none): fake email still arrives', 'read the reports, then move to quarantine and reject'); else if (!['quarantine', 'reject'].includes(policy)) add('MEDIUM', 'dmarc-broken', 'the DMARC record has no valid policy', 'add p=quarantine or p=reject');
  notes.push('DKIM is not judged here: its name depends on the sender. Send yourself a message and look for dkim=pass.');
} catch (e) { console.error(`domain-check: DNS could not be read (${e.message}). Nothing is proven either way.`); process.exit(2); }
if (args.includes('--json')) console.log(JSON.stringify({ domain, found, notes }, null, 2)); else { console.log(found.length ? found.map((f) => `${f.severity.padEnd(7)}${f.text}  [${f.id}]\n       fix: ${f.fix}`).join('\n') : 'Nothing wrong in what was looked up.'); for (const n of notes) console.log(`NOTE   ${n}`); }
process.exitCode = found.some((f) => f.severity === 'HIGH') ? 1 : 0;
