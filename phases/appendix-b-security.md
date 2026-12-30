# Buggie — Appendix B: AI-generated-code security checklist

Used by Phase 1b and Phase 2.8 (`security-engineer`) and by `sec-scan.mjs`.

## Appendix B — AI-generated-code security checklist (the classes AI ships broken)

Run in Phase 1b (code) and test live in Phase 2.8 where possible. The premise: **AI optimizes for "it works," not "it's safe"** — functional-but-insecure is the default output, so each class below is assumed **vulnerable until proven guarded**, not the reverse. Suppress a class only with evidence of a control, or via `baseline.json`.

| # | Class | Sev if unguarded | Detect | Why AI ships it wrong |
|---|---|---|---|---|
| 1 | Exposed / misconfigured database | CRITICAL | Supabase RLS off or no policy per table; Firebase `allow read, write: if true`; Mongo/PG reachable with default creds; DB URL usable from client | AI scaffolds the DB open to "make it work," never revisits RLS |
| 2 | Secrets in the client bundle / repo | CRITICAL | `NEXT_PUBLIC_*` holding a real key; API keys in client code; `.env` committed; keys in git history (`git log --all -- .env`) | AI puts keys where the code that uses them lives — often the client |
| 3 | Unprotected API / serverless routes | CRITICAL | enumerate every route/handler; mutation or admin route with **no** session/authz guard | AI writes the handler, forgets the guard |
| 4 | Client-side-only auth / authz | HIGH | "is admin / is owner" checked in React/JSX but not mirrored server-side | The visible gate looks done; the server still trusts the client |
| 5 | Broken access control / IDOR | HIGH | object fetched by `id` from params with no ownership check | AI keys on the id, not on *whose* id. When one shared guard reads the id from the URL path, list every route that takes an id from the body, the query or another table's row: the guard can't see those, and one app had 40 of them. Then spell one letter of a path id as `%61`: the guard often tests the raw path while the route gets the decoded id. |
| 6 | Missing input validation & injection (incl. SSRF) | HIGH | unparameterized queries, unvalidated request body, a user-supplied URL fetched server-side | Validation is "extra"; AI skips it |
| 7 | Insecure file uploads | HIGH | no type/size limit, stored publicly, path from user input (traversal) | Happy-path upload only |
| 8 | No rate limiting / bot protection | HIGH | auth + expensive/AI endpoints with no throttle; sign-up unlimited; a free allowance counted per account with no ceiling over all of them | Never added → credential-stuffing + cost blowups |
| 9 | Missing security headers & cookie flags | MEDIUM–HIGH | no CSP/HSTS/X-Content-Type-Options; session cookie missing `HttpOnly`/`Secure`/`SameSite`; no CSRF token on state-changing routes | Defaults omit them; AI doesn't add them |
| 10 | Verbose errors / debug surface in prod | MEDIUM | stack traces to client, `/debug` routes, source maps shipped, `console.log` of secrets/tokens | AI's debugging left in |
| 11 | Over-permissive CORS | MEDIUM–HIGH | `Access-Control-Allow-Origin: *` on an authed API | Copy-pasted to "fix" a CORS error |
| 12 | XSS | HIGH | `dangerouslySetInnerHTML`/`v-html`/`innerHTML` with unsanitized input | AI renders user content directly |
| 13 | Dependency & supply-chain risk (incl. **hallucinated packages**) | HIGH | `npm/pip/cargo audit`; **verify every dependency actually exists and is the intended package** — AI invents plausible names that typosquatters register | AI cites packages that don't exist or aren't the real one |
| 14 | Weak authn hardening | MEDIUM | no password policy, no email verification, no lockout, weak/no session expiry | Auth "works" on the happy path only |
| 15 | PII / data-privacy gaps | MEDIUM–HIGH | sensitive data logged, stored unencrypted, no deletion path | Not modeled unless asked |
| 16 | No security logging / monitoring | MEDIUM | auth/payment handlers with no audit log; no alerting | Can't detect a breach after the fact |
| 17 | No backup / irreversible migration | MEDIUM | destructive migration with no down-path; no backup story | Ties to Phase 1.5b — data loss on next deploy |
| 18 | Code from a user or a model run where the app runs | CRITICAL | `eval`, `new Function`, `vm`/`vm2`, `child_process`, `subprocess` fed by a request or by model output; the program can print the app's environment (Phase 1.10 X) | A "run code" tool works on the first try with `exec`; isolation is a project of its own |
| 19 | Features left reachable that nobody offers | HIGH | routes, bots, demos and old versions that answer but are on no menu, price list or document (Phase 1.10 F) | Templates and earlier drafts stay; the link goes, the route doesn't |
| 20 | One break-in gives everything | HIGH | the app can write its own files; provider keys without a spending cap; no pause switch, no way to tell whether something was planted (Phase 1.10 B, P, E) | Nobody asks "and then?" |
| 21 | Account takeover | CRITICAL | reset tokens from `Math.random`, reusable or without expiry; the reset link built from `Host`; "Sign in with …" without `state`; ID tokens decoded, not verified (Phase 1.11 AT) | The sign-in works in the demo; the second use of a link is never tried |
| 22 | The buyer sets the price | HIGH | price, discount or plan read from the request; coupons counted after the charge (Phase 1.11 PY) | The page already knows the price, so it sends it |
| 23 | The server and its ports | CRITICAL | a database published by Docker on every address, password sign-in as root, readable `.env` files (Phase 1.11 SV) | Compose examples publish the port, and `ufw` doesn't stop it |
| 24 | The release pipeline | CRITICAL | `pull_request_target` that runs the proposed code; outside text inside `run:` (Phase 1.11 RP) | Copied from a "preview deploys" example |
| 25 | Poisoned AI tools | HIGH | invisible text in rule files, unpinned MCP servers, hooks that download (Phase 1.11 TC) | The assistant obeys what it reads |
| 26 | Domain and email | HIGH | subdomains that point at deleted services; DMARC missing or at `none` (Phase 1.11 DE) | The project ends, the DNS record stays |

**Rule:** classes 1–3 are the ones that actually get vibe-coded apps breached (public database, leaked key, open endpoint). If you can only check three, check those, live, first. Class 18 joins them whenever the app has any tool that runs code. Classes 8, 18, 19 and 20 are links of one chain: check them together with Phase 1.10.

*Checklist synthesized from [astoj/vibe-security](https://github.com/astoj/vibe-security) (17 categories), [benavlabs/vibe-check](https://github.com/benavlabs/vibe-check) (17 vuln classes + AI rules), and [finehq/vibe-coding-checklist](https://github.com/finehq/vibe-coding-checklist) (AI-specific considerations), mapped onto this skill's phases and severity rubric.*
