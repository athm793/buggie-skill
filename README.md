# Buggie: a review crew for Claude Code

`/buggie` is a skill for [Claude Code](https://claude.ai/code) that reviews a codebase the way a
team of senior engineers would before a launch. It reads your repo, picks the specialists it needs
from a roster of 21, runs them in parallel, then hands every finding to a skeptic who tries to prove
it wrong. What reaches your report has survived that attack.

**Version 3.7.0.** It reports and edits nothing unless you pass `--fix`. Apache 2.0.

---

## What it checks

| Area | What it looks for |
|---|---|
| **Security** | Missing authorization and IDOR, injection, secrets in the bundle or in git, unauthenticated routes, an open database, SSRF, CSRF, invented dependencies |
| **Correctness** | Races, missing transactions, swallowed errors, silent caps on "do it to all" actions, broken migrations, client state that goes stale |
| **API and background work** | Input checks, idempotency proven with concurrent requests, stable paging, jobs that run twice or never, retries without limit, work lost on restart, crons that fire once per server copy |
| **Work distribution** | Workers sitting idle while work waits, one worker doing most of it, someone at the screen stuck behind a bulk import, heavy computing on one CPU core or freezing the app, more workers that make nothing faster |
| **Vendor limits** | Your real call rate during a run against each vendor's rate and concurrency limits, limits kept per process instead of shared, `Retry-After` ignored, retries that multiply, one slow vendor clogging or stopping the steps around it |
| **Provider fallback chains and API-key pools** | Whether a fallback to the next provider is seamless when one fails or runs out of credits (including "out of credits" sent inside a normal 200), whether load is spread evenly across keys, whether a used-up key keeps getting called, whether a timeout gets paid for twice, what happens when every key is spent |
| **Data over its lifetime** | One customer seeing another's data, schema changes that lock a live table, backups nobody has restored, deletion that misses copies, time zones, money stored as floats |
| **Running in production** | Errors that are caught and never reported, missing request ids and alerts, rollback, whether logging out or a demotion actually takes effect, secret rotation, spend limits on paid services |
| **AI features** | Text from emails or web pages steering the model into actions, output used without checking, half-finished responses, no token ceilings, retries that ignore rate limits, no eval set |
| **UI and components** | Several components doing one job, copy-pasted variants, raw controls that bypass the shared ones, off-brand styles, text that wraps or clips, missing conveniences (Esc, undo, input kept after an error) |
| **Ease of use** | How many clicks, fields and decisions each main job takes against the fewest possible, typed work that gets lost, vague labels and errors, missing undo, lists that forget your place, jobs you can't finish on a phone |
| **Overcomplication** | Dialogs that open dialogs, tabs inside tabs, menus three levels deep, daily features buried in "More", settings and steps nobody needs. Every finding names the simpler version |
| **Design principles** | Nielsen's ten heuristics and sixteen laws of UX (Fitts, Hick, Jakob, Miller, Gestalt grouping and others) as pass or fail tests with evidence, plus dark mode, right-to-left, other languages and browsers, charts, checkout, emails and shared links |
| **UX, accessibility, performance** | Dead space, motion, navigation, keyboard traps, contrast, touch targets, slow routes, layout shift |
| **Quiet traps** | A 0 or empty value read as "not given", a shared default that every call changes, a charge made before a check that can still fail, a role check that also matches `admin_pending` |
| **Code that shouldn't exist** | Two copies of a helper that now disagree, dead code and unread options, hand-written built-ins, wrappers with one user, a TODO in login or payment code with no date or condition. It never suggests removing validation, error handling or security checks |
| **Docs and product** | Claims in the README the code no longer supports, flows a user cannot finish, and for a pull request, whether each thing it was meant to do got done |

The production areas are 201 numbered checks, and ease of use, overcomplication and design principles are another 235. Each says how to test it. Suggestions are kept apart from defects and capped, so a long checklist does not turn into a long list of nitpicks.

---

## How it works

1. **Intake.** It runs your typecheck and tests first and records what already fails, so an old failure is never reported as a new finding. It ranks files by how often git history shows them being fixed, lists the promises your app makes (in UI copy, docs, names and roles), and starts a throwaway copy of the app to test against.
2. **The crew.** Specialists are chosen from what the repo contains: no data engineer on a project with no database. The ones not staffed are printed too, so you know which lens is missing.
3. **Flow tracers.** One agent per user journey follows it across every layer (screen, API, logic, database, jobs), because many bugs live between layers rather than inside one.
4. **Adversarial verification.** Each finding goes to a skeptic that gets the claim and the location but not the reasoning, and tries to refute it. Verdicts are UPHELD, UNDECIDED or REFUTED. Refuted findings are logged with the reason, not hidden. Critical and high findings also get a second skeptic on a different model; if the two disagree, the finding is marked unverified with both reasons. On a pull request, every review-bot comment (CodeRabbit, Greptile, Copilot and others) goes through the same check.
5. **Twin hunt.** Each confirmed bug is turned into a general pattern and searched for across the whole repo, so you get every copy of a mistake, not just the first.
6. **Root causes.** Findings are grouped by the missing mechanism behind them (one auth guard, one shared key-state store), so you can fix the cause once instead of patching each symptom.
7. **Debrief.** A prioritized report: should you be worried, what to do first, health grades per area, every promise marked kept or broken, and what was not tested.
8. **Learnings.** When a finding turns out wrong for a reason true of the whole project, the reason is kept in `.buggie/learnings.jsonl` with the code it cites, so the next run doesn't raise it again. A learning is dropped once that code is gone.

With `--fix`, confirmed findings are grouped into units whose files do not overlap, fixed in parallel on a branch, verified against the recorded baseline, and committed one finding at a time. Fixers reuse what your code already has before writing anything new. The round re-tests after every 5 fixes, stops after 2 fixes that had to be undone, and never goes past 50; an undone fix keeps its regression test.

---

## Install

Buggie is a skill file, an agent roster, and a folder of scripts and reference phases. All of it is needed.

**Mac / Linux**
```bash
git clone https://github.com/athm793/buggie-skill && cd buggie-skill
mkdir -p ~/.claude/commands ~/.claude/agents ~/.claude/buggie
cp buggie.md ~/.claude/commands/
cp agents/*.md ~/.claude/agents/
cp -r scripts workflows phases evals CHANGELOG.md ~/.claude/buggie/
```

**Windows (PowerShell)**
```powershell
git clone https://github.com/athm793/buggie-skill; cd buggie-skill
$c = "$env:USERPROFILE\.claude"
New-Item -ItemType Directory -Force "$c\commands", "$c\agents", "$c\buggie" | Out-Null
Copy-Item buggie.md "$c\commands\"
Copy-Item agents\*.md "$c\agents\"
Copy-Item -Recurse scripts, workflows, phases, evals, CHANGELOG.md "$c\buggie\"
```

Open a new Claude Code session. `/buggie` works in any project, and the 21 specialists appear in your agent list, where they are useful on their own too.

Do not put the `phases/` files under `~/.claude/commands/`: Claude Code turns every `.md` file there into a slash command.

**Requirements:** Claude Code, Node 18+ for the scripts (no npm packages), browser tools for the live UI checks, and the `Workflow` tool for `--ultra` only.

---

## Use

```
/buggie                  Full review, report only
/buggie src/             Limit the run to a path
/buggie --fix            Fix confirmed findings on a branch, one commit each
/buggie --triage         Five-minute pulse: top risks and a health score
/buggie --pr [N]         Review a pull request's changes
/buggie --staged         Review staged files
/buggie --pr 42 --task "..."   Also check the change against a task you describe
```

Focus on one area:

```
/buggie --security       Security probes and the AI-code checklist
/buggie --api            API, jobs, queues, idle workers, vendor limits, fallback chains, scale
/buggie --data           Queries, migrations, tenant isolation, backups, privacy, time, money
/buggie --ops            Error tracking, alerts, rollback, sessions, secrets, cost limits
/buggie --ai             Features that call language models
/buggie --ui             Live UI, accessibility and product review
/buggie --ux             Consistency, motion, navigation, AI-generated design tells
/buggie --ease           How hard each job is to do, lost input, overcomplication, deep nesting
/buggie --design         Design principles, conventions, themes, languages, charts, checkout
/buggie --components     Duplicate, copy-pasted and unbranded components
/buggie --perf           Performance
/buggie --a11y           Accessibility and mobile
/buggie --arch           Architecture and tech debt
/buggie --lean           Dead and duplicated code, hand-written built-ins, risky TODOs
```

Crew size:

```
/buggie --ultra          The full crew, a three-lens skeptic panel, and a completeness
                         critic that loops until two rounds find nothing uncovered
/buggie --solo           One agent, in sequence: right for a single file
/buggie --crew N         Set the crew size yourself
/buggie --no-verify      Skip the skeptics; every finding is then capped at PROBABLE
/buggie --second-model codex   Use Codex (or gemini) for the second opinion, on your own plan
/buggie --ci             No prompts, no fixes, a report and an exit code
```

---

## The crew

| Agent | Looks at |
|---|---|
| `security-engineer` | Authorization, IDOR, injection, secrets, unauthenticated routes |
| `backend-architect` | Server logic and the API contract |
| `reliability-engineer` | Jobs, queues, concurrency, outbound calls, fallback chains, key pools, caching, webhooks, scale |
| `data-engineer` | Queries, migrations, tenant isolation, backups, privacy |
| `platform-engineer` | Error tracking, alerts, deploys, sessions, secrets, cost limits |
| `ai-engineer` | Prompt injection, output checks, token limits, rate limits, evals |
| `frontend-developer` | Stale state, effects, hydration, loading and error states |
| `ux-auditor` | Measured layout, motion, navigation, text fitting, quality of life |
| `design-system-auditor` | One shared, branded component per job |
| `accessibility-engineer` | Keyboard, focus, contrast, touch targets, zoom |
| `performance-engineer` | Round trips, payload size, render cost, layout shift |
| `code-reviewer` | What a specific diff breaks or leaves behind |
| `technical-writer` | Documentation claims against the code |
| `usability-tester` | How easily people get each job done, and what could be simpler |
| `product-designer` | Design principles, conventions, and every place people meet the product |
| `product-manager` | Flows that cannot be finished, missing states |
| `flow-tracer` | One user journey across every layer |
| `variant-hunter` | Every other copy of a confirmed bug |
| `adversarial-skeptic` | Tries to refute one finding without seeing its reasoning |
| `completeness-critic` | What nobody looked at, and the brief for the next round |
| `surgical-fixer` | Applies one unit of fixes to files no other agent may touch |

Hunting agents have no edit or write tools at all. Read-only is enforced by Claude Code itself, not by asking nicely.

---

## Scripts

Dependency-free Node scripts in `scripts/`. They do the mechanical parts the same way every time, and several can gate CI on their own.

| Script | What it does |
|---|---|
| `baseline-green.mjs` | Runs every package's typecheck and tests and records what already fails |
| `findings-merge.mjs` | Fingerprints findings, merges duplicates across agents, diffs runs, checks root-cause groups |
| `hotspots.mjs` | Ranks files by git churn, fix commits, authors and recency |
| `backend-census.mjs` | Lists routes, jobs, schedulers, outbound calls, key lists, fallback chains and in-memory state |
| `fault-proxy.mjs` | A fake provider or model on localhost that returns rate limits, out-of-credit errors, hangs and bad bodies on a script, per key, or enforces a real rate and concurrency limit |
| `load-probe.mjs` | Concurrent requests against a local app (refuses any other host by default) |
| `work-spread.mjs` | From a log of jobs: skew between workers, idle time while work waited, waits per queue and customer, time against the best possible; also how many CPU cores are used |
| `limit-watch.mjs` | Records a Node app's own outgoing calls while it runs, without changing them or storing keys |
| `limit-check.mjs` | Compares that record with each vendor's limits: peak rate, most at once, share used, refusals, waits not obeyed |
| `component-census.mjs` | Finds duplicate, near-copy, unused and raw-native components |
| `ui-probe.js` | Measures a live page: layout, text fitting, component variants, brand drift, ease of use, nesting, design principles |
| `slop-scan.mjs` | AI-generated design tells, exit 1 on a high one |
| `sec-scan.mjs` | The security classes AI code ships broken, exit 1 on a critical |
| `buggie-scan.mjs` | Both scans, one exit code |
| `ease-scan.mjs` | Vague errors, blocked paste, forms emptied on failure, filters lost on refresh, dialogs that open dialogs, no undo anywhere. Lists candidates to check, always exits 0 |
| `lean-scan.mjs` | Dead exports, one helper defined in several files, identical functions, hand-written built-ins, and every TODO/FIXME/HACK with whether it says when |
| `learnings.mjs` | Lists, adds and checks what buggie has learned about a project; marks a learning stale when its cited code is gone |
| `pr-context.mjs` | A pull request's description, the issues it closes, and every review-bot comment, via the GitHub CLI (read-only) |

```bash
node ~/.claude/buggie/scripts/buggie-scan.mjs .     # drop into CI
```

The scanners are static heuristics: a clean run means no static hits, not "verified clean". A project-root `.buggierc.json` such as `{ "allow": ["dark-theme", "purple"] }` turns off tells your project chose on purpose.

---

## Test apps

`evals/` holds seventeen small apps, each with planted bugs and a list of what a review should find,
plus `score.mjs` to grade a run against it. They cover a cross-layer silent cap, a broken promise,
an IDOR with copies, a shared root cause, a clean app that should produce no findings, a provider
fallback chain with a key pool, a job queue, duplicate UI components, tenant isolation with time and
money bugs, an AI feature, session handling, code that shouldn't exist, quiet traps, a hard-to-use client list, a badly designed order page, idle workers, and broken vendor limits. See [`evals/README.md`](evals/README.md).

Each change to buggie is also run against a plain request with no skill ("audit this repo for bugs and problems"). On the six apps compared so far, buggie and the plain request found the same planted problems: apps this small don't tell them apart. The changelog has the scores, and says which checks have none yet.

---

## What is in this repo

| Path | What it is |
|---|---|
| `buggie.md` | The skill: the run order, modes, roster and debrief format |
| `agents/` | The 21 specialist definitions |
| `phases/` | The detailed checklists each specialist reads: API and jobs, work distribution, vendor limits, data lifecycle, production ops, AI features, the UI sweep, ease of use, design principles, and the two AI-code catalogues |
| `scripts/` | The scanners and probes above |
| `workflows/ultra.mjs` | The `--ultra` run |
| `evals/` | Test apps and the scorer |
| `CHANGELOG.md` | Version history |

The agent files refer to `~/.claude/commands/buggie.md` and `~/.claude/buggie/`. If you install somewhere else, update those paths.

---

## Safety

- **Report-only by default.** Fixes need `--fix`, run on a branch, and ask before touching auth, payments, or anything destructive.
- **Never against your live instance.** Live checks run on a throwaway copy, on its own port and data folder.
- **It does not spend your money.** Fallback and rate-limit checks use the local fake provider, never a paid API.
- **Your standards win.** UI rules come from your project's own components and documented choices.
- **Refutations are kept.** A finding a skeptic killed is written to `.buggie/refuted-<date>.json` with the reason, so you can disagree with the verdict.

---

## Credits

Several 3.5 features adapt ideas from [gstack](https://github.com/garrytan/gstack) (the fix-loop brakes, the second model, project learnings, review-bot triage, the task check, the quiet-traps list) and [Ponytail](https://github.com/DietrichGebert/ponytail) (the smallest-fix ladder and the unnecessary-code and shortcut checks).

The design-tell and AI-code security catalogues build on public work credited in `phases/appendix-a-slop.md` and `phases/appendix-b-security.md`: `vibecoded-design-tells`, `awesome-design-md`, `awesome-ai-tools-for-ui`, `vibe-security`, `vibe-check` and `vibe-coding-checklist`.

The design principles come from Nielsen Norman Group's [ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/), Jon Yablonski's [Laws of UX](https://lawsofux.com/), [WCAG 2.2](https://www.w3.org/TR/WCAG22/), Google's [Web Vitals](https://web.dev/articles/vitals) and HEART framework, and Apple's and Android's published guidance. The work-distribution and vendor-limit checks draw on Google's [SRE book](https://sre.google/sre-book/table-of-contents/), the [Amazon Builders' Library](https://aws.amazon.com/builders-library/) and Brendan Gregg's [USE method](https://www.brendangregg.com/usemethod.html).

## Licence

[Apache 2.0](LICENSE).
