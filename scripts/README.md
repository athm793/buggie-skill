# buggie scanners

Deterministic, dependency-free Node scripts that back `/buggie`. Two jobs:

- **The scanners** (`slop-scan`, `sec-scan`, `buggie-scan`) execute Appendix A (design tells) and Appendix B (security) — turning "don't make it look vibe-coded / don't ship it insecure" into a **grep you can gate CI on**, no model judgment required.
- **The crew's two mechanical pieces** (`baseline-green`, `findings-merge`) hold the parts of a v3 multi-agent run that must not be improvised: proving what already passes, and owning finding identity across agents and across runs.

Canonical location: `~/.claude/buggie/scripts/`. Copy this folder into a project as `.buggie/scripts/` to run it locally / in CI, or run it in place pointing at a project root.

## Usage

```bash
# scan the current project
node ~/.claude/buggie/scripts/slop-scan.mjs .        # AI-slop design tells   → exit 1 on HIGH tells
node ~/.claude/buggie/scripts/sec-scan.mjs  .        # vibe-coded security    → exit 1 on CRITICAL
node ~/.claude/buggie/scripts/buggie-scan.mjs .      # both, combined exit code

# machine-readable
node ~/.claude/buggie/scripts/buggie-scan.mjs . --json

# crew run: prove the baseline first, merge the crew's findings after
node ~/.claude/buggie/scripts/baseline-green.mjs .                     # typecheck + tests
node ~/.claude/buggie/scripts/baseline-green.mjs . --build             # + build (before --fix)
node ~/.claude/buggie/scripts/baseline-green.mjs . --quick             # typecheck only
node ~/.claude/buggie/scripts/findings-merge.mjs . --in .buggie/run-x/verified  # after run-kit.mjs verdicts; agents/ if there were no skeptics
node ~/.claude/buggie/scripts/findings-merge.mjs . --in .buggie/run-x/verified --causes .buggie/root-causes.json --dry
node ~/.claude/buggie/scripts/hotspots.mjs .                           # rank files by git history
```

Requires Node 18+ (ESM); `browser.mjs` and `screen-check.mjs` need Node 22+ and Chrome or Edge. No `npm install`.

## One feature at a time (v4)

**feature-map.mjs** — reads routes (Next, SvelteKit, `pages/`, React Router, plain HTML and Node servers) and follows each page's imports to list its tabs, views, dialogs, switches and states, grouped into features, plus the layers with no screen (accounts, background work, data, outside services, release). Rows keep their ids between scans; rows added or waived by hand survive. `check` lists what has no picture, per audience and size; `done` refuses while anything is left; `mock` compares a mockup's `data-screen` marks with the map. A static scan misses what is built at run time: add it with `add`.

**screen-check.mjs** — follows a plan (`id`, `url`, `steps`, `audiences`, `record`, `daily`), takes a picture of each sub-screen at 1280 and 375, and runs the probe's `burden()`: height in screens and the list that causes it, rows of tabs, tabs side by side, controls outside rows, how far down the daily tool is, repeated names, Save buttons and pickers that scroll away. `--mock` presses every control in a mockup.

**browser.mjs** — the headless Chrome behind it, usable from any script: `open`, `goto`, `click` (words or selector), `type`, `eval`, `probe`, `shot`, `close`.

**run-kit.mjs** — `new` makes the run folder and the briefs from `templates/`; `crew` prints the roster with its real count; `verdicts` applies the skeptics' verdicts and lists findings nobody judged; `left` gathers the test records agents couldn't delete, by exact id.

**collect.mjs** — saves each agent's answer from its transcript, since most specialists can't write files. `--status` says who is working, finished or silent for 5 minutes (`--silent N` to change it), prints `usage.mjs`, and exits 1 when more than three are working or one is silent.

**crew-hook.mjs** — the hook in the front matter of `buggie.md`: refuses a fourth subagent, asks for the 3-minute check when none is running, and reports during long turns. `status <session>` prints who is working with the usage; `free <session> <agentId>` gives back a place. If the hook itself fails, calls go through.

**usage.mjs** — what the session is running right now with CPU, GPU and RAM, the heaviest other programs, and the machine's totals. Keys and passwords in command lines are masked. On Windows it prints the totals only.

**fix-gate.mjs** — `handoffs` checks that each half-fix one fixer left to another is in the code; `split` writes one diff per unit; `check` passes only when every handover is applied and every unit's current diff was reviewed clean by someone other than its fixer.

**tx-scan.mjs** — transactions that use another connection inside, directly or through a helper it follows by name. Six requests at once on a small pool can freeze the whole app that way.

**abuse-probe.mjs** — how many free accounts one address can make, whether the free allowance holds when everything is sent at once, and whether a made-up `X-Forwarded-For` gets past the limit. Only talks to this machine.

**server-facts.sh**, **server-check.mjs** — the first only reads and runs on the server (`ssh host 'sh -s' < server-facts.sh > server.txt`); the second judges the file: open database ports, SSH passwords, containers that hold the server, readable settings files, updates.

**domain-check.mjs** — public DNS look-ups: subdomains that point at something deleted, SPF and DMARC.

**tunnel.mjs** — one ssh tunnel for the whole crew: keep-alive, a health check, a replacement when it goes silent, `find` by command line.

Tests: `node --test ~/.claude/buggie/evals/tests/*.test.mjs`.

## The crew scripts


**baseline-green.mjs** — discovers every workspace/package (npm/yarn/pnpm workspaces, or sibling repos when none are declared), runs each one's own typecheck/test/build scripts, and prints the honest one-liner: `typecheck clean across 11 projects, 1017 tests passing`. Writes `.buggie/baseline-green.json` recording **pre-existing failures** as normalized signatures (`src/a.ts::TS2345`, failing test names) so a specialist can never report already-broken code as a new finding, and `--fix` is judged against the recorded baseline instead of absolute green. Exit 1 when the baseline is not green. A repo with no runnable scripts reports the baseline as **UNKNOWN, not green** — "no tests ran" must never read as "tests passed".

**findings-merge.mjs** — takes one JSON array per agent and owns everything about finding *identity*, because that is exactly where a model improvising by hand drifts:

- **Stable fingerprints** — `sha1(type|category|file|anchor|claim-key)`, anchored on a symbol rather than a line number, so the same defect keeps its id while code moves around it.
- **Cross-agent dedupe** — findings sharing file + anchor + category are compared by Jaccard overlap on crudely-stemmed claim words (threshold 0.3), so the security engineer's "can escalate privileges" and the backend architect's "privilege escalation without an actor check" merge into one record marked `×2 agents`. Corroboration by two independent specialists is signal and is preserved; the higher severity reading wins, and it brings its claim, type, and fix with it.
- **Baseline reconciliation** — anything `accepted`/`wontfix` in `.buggie/baseline.json` is suppressed to a collapsed count; anything marked `fixed` that reappears is flagged **REGRESSION**.
- **Cross-run diff** — NEW / STILL OPEN / RESOLVED against `.buggie/findings-latest.json`.
- `--ci` exits 1 on any actionable CRITICAL/HIGH. `--dry` skips writing state.

Honest limit: identity is anchored to a natural-language claim, so heavily reworded claims can mint a new id. File + anchor + category carry most of the weight, which is why specialists are told to anchor on a stable symbol.

**findings-merge `--feature F02`** — replaces and compares one feature's findings and leaves the other features' alone.

**findings-merge `--causes`** — checks a `root-causes.json` written by the main thread against the real fingerprints: every member must exist, sit in at most one cluster, and each cluster needs two or more members and a named mechanism. Prints clusters worst-first and the findings that fit none. Without `--causes`, the merge still reports twin families (`variant_of`), promise status (kept / broken / unchecked, against `.buggie/promises.json`) and every agent's depth entries, including how many lack a cite.

**baseline-green order** — generated types (`next typegen`, `svelte-kit sync`, or the project's own script), then the build with `--build`, then the typecheck.

**hotspots.mjs** — reads `git log` once (default: last 12 months) and ranks live source files by commits, fix commits, distinct authors and recency. Writes `.buggie/hotspots.json`. Under 50 commits in range, it says the ranking is noise. Outside a git repo, it says so and exits 0.

**backend-census.mjs** — the starting list for Phase 1.6: route handlers (framework and hand-rolled), jobs, queues and schedulers (in-process and platform), outbound calls and whether a timeout is visible near each, env-held keys and key lists, provider/fallback lists, module-level mutable state, signal handlers, `Promise.all` fan-out, retry loops and whether jitter is visible, error bodies sent without an error status, in-memory rate limiters. Candidates with `file:line`, never findings. JS/TS only.

**fault-proxy.mjs** — a fake provider or model for drills on scratch. Per key and per path it can succeed, fail with any status and body (including "out of credits" inside a 200), rate-limit with `Retry-After`, hang, or be slow, using `first`, `after`, `every`, probability or time-window rules. A route can carry a real `limit` (requests per window, calls at once) that is enforced as a vendor would, with `Retry-After`. Logs every request with the key used, and serves `/__stats`. Several agents can share it: `POST /__rules?agent=S1` sets one agent's rules, checked first, with a 400 that explains any mistake. Binds to 127.0.0.1. Prefer count rules (`first`, `after`) to time windows: windows count from when the proxy started, not from the first request.

**load-probe.mjs** — N requests at concurrency C against a local URL (refuses anything else), with status counts and p50/p95/p99. The same request ×50 at concurrency 50 is the standard race and idempotency test.

**ease-scan.mjs** — the static half of Phase 3.5: browser dialogs, blocked paste, vague or raw errors, "Success" messages, list state that is lost on refresh, rows that navigate by script, Enter handlers that ignore Japanese/Chinese/Korean typing, dialogs that open dialogs, deep routes, and whole-app gaps (no undo, no unsaved-changes guard, no 404 page). Candidates only, always exits 0, honours `.buggierc.json` `allow`.

**work-spread.mjs** — reads a log of jobs (`id, worker, start, end`, optionally `queued, queue, tenant`) and reports skew between workers, worker time idle while work waited, workers that never got anything, waits per queue and customer, items run twice, and the finish time against the best possible. `--cores N` samples how busy each CPU core is and shows a container's CPU limit; add `--pid` for one process. Changes nothing.

**limit-watch.mjs** — loaded with `node --import`, records an app's own outgoing calls through Node's diagnostics channels (fetch, undici, http, https): host, times, status, limit headers and a fingerprint of the key. It changes no call and never stores a key, full path, query or body. Node 20+.

**limit-check.mjs** — compares that log, or a fault-proxy log, with each vendor's limits: highest rate in any window, most calls at once, share of the allowance used, refusals, calls sent before `Retry-After` had passed, processes sharing a key. `--ci` exits 1 when a limit was broken.

**component-census.mjs** — the static half of Phase 2.7g: every component with its usage count, families of components playing one role (with the canonical one and the lines of code in the others), near-copies by tag/class/attribute/prop overlap, raw native controls outside the shared directory, hard-coded style per file, unused and one-off components.

## ui-probe.js — the live one (injected, not run)

Browser code, so it never executes from a shell. It is the measurement half of Phase 2.7·M: twenty computed-style
checks (the original twelve plus `fit()` for text fitting, `variants()` for distinct looks per control role, `brand()` for
unbranded defaults and off-token values, and `qol()` and `ease()` for quality-of-life and ease-of-use gaps, and `nesting()` for overcomplication, `burden()` for overloaded screens and long pages, `principles()` for design principles, and `quiet()` for what could be removed). Configure it per app with
`window.__AUDIT_CONFIG` (overlay selector, enhanced-select marker, floating layers, brand tokens). The original twelve — dead space, translucent status fills, non-tabular digits, un-enhanced native selects, table header
parity/sortability/sentence case, horizontal overflow, missing hover/press, native `title=`, resting shadows, vibe
tells, CLS/wrapping — plus `enumerate()`, whose DOM-order list of every interactive node **is** the sweep checklist.
It scopes itself to the open drawer/modal if there is one, else the visible view.

```bash
cp ~/.claude/buggie/scripts/ui-probe.js <app-static-dir>/_buggie-probe.js   # and gitignore it
```

Then inject a **same-origin `<script src>` tag** (not `eval` — any sane CSP blocks `unsafe-eval`) and call
`__AUDIT.snapshot()` / `__AUDIT.enumerate()`. A reload wipes `window.__AUDIT`; re-inject after every navigation.

Because it returns counts, the proof that a fix landed is a **pre/post diff of those counts**, not another screenshot.

**Hand-check a sample of its hits on the first surface of every run.** This is the one scanner whose output can be
entirely fictional while looking authoritative — a probe reporting "149/149 controls fail" is measuring itself. The
false-positive traps already fixed (and documented in the file header): focus rings can't be probed by `.focus()`;
wrapping is `Range.getClientRects().length`, never `scrollHeight/lineHeight`; enhanced selects keep their native node;
`clip: rect(0,0,0,0)` nodes aren't visible; disabled controls legitimately have no `:hover`.

## What each scanner checks

**rules-watch.mjs** — runs first in every review. Compares the repos in `sources.json` with the commit whose rules were last worked in, and prints what changed. Nothing from those repos is checked out or run. To follow another repo, add it there with the commit you have already read; to follow none, empty the list.

**slop-scan.mjs** — grep + heuristic for the ranked tells: AI-purple/violet gradients, gradient hero text, neon glow, emoji-as-icons, Inter-default, left-border rails, all-caps eyebrows, over-rounding, mesh blobs, placeholder content, generic copy, sparkle icons, facts joined with `·` or `|`, decorative characters, zero-padded numbering, round marketing numbers, slogan phrasing, selected states that change font weight, pulsing dots, smoothed chart lines, and permanent-dark-theme (dark bg + no toggle). HIGH tells gate CI; MED tells are review-only. Each hit prints the file:line and the anchored cure.

**sec-scan.mjs** — the CRITICAL few that actually breach AI-generated apps: hardcoded/`NEXT_PUBLIC_` secrets, `.env` committed or in git history, Supabase-without-RLS-evidence, Firebase `if true` rules, unauthenticated mutation API routes (Next.js `app/`+`pages/api`), plus XSS sinks, `*` CORS, and unresolved/possibly-hallucinated dependencies.

## Suppressing owned choices

Both scanners are *heuristics* — they flag defaults, and some "defaults" are deliberate. Declare owned decisions in a project-root `.buggierc.json`:

```json
{ "allow": ["dark-theme", "purple", "all-caps-eyebrow", "cors"] }
```

An id in `allow` is skipped. The same file takes `"guards": ["requireOwner"]` (your sign-in helpers, so `sec-scan` doesn't flag routes that call them; it suggests likely ones), `"dbClients"`, `"features"` and `"audiences"` (for `feature-map`). Copies of the repo inside it (`.claude/worktrees`, any git worktree) are never scanned. Use it when your brand genuinely is purple, or dark-only is intentional — otherwise fix, don't suppress.

## CI gate (GitHub Actions example)

```yaml
- name: buggie scan
  run: node .buggie/scripts/buggie-scan.mjs .
```

Non-zero exit fails the job. Pair with `/buggie --ux` and `/buggie --security` for the live checks static analysis can't do (computed styles, real auth probes, IDOR).

## Limits (honest)

Static heuristics: false negatives are possible (a dynamic auth guard grep can't see, a tell built at runtime). Green here means "no *static* hits," not "verified safe/clean." The live buggie phases are the second half.
