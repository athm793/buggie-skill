# Buggie: a review crew for Claude Code

`/buggie` is a skill for [Claude Code](https://claude.ai/code) that reviews your app one feature at a
time. It maps every feature with all its screens, tabs and dialogs, agrees an order with you, then
takes the first one to the end: it opens every screen, sends the four to six specialists that feature
needs from a roster of 21, and hands each finding to a skeptic who tries to prove it wrong. You see
that one feature, with pictures, decide what to change, and only then does it move to the next.

**Version 4.5.0.** Nothing in your code changes until you agree the changes or pass `--fix`. Apache 2.0.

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
| **Abuse and break-in** | One person making dozens of free accounts, a free allowance with no ceiling across them, tools that run code where the app keeps its keys, old features still reachable, what a break-in would give away, code left behind, and whether you could get someone out |
| **The other ways in** | Reset links and "Sign in with" flaws that give away accounts, buyers setting their own price, open server ports, abandoned subdomains, fake email in your name, pull requests that steal keys, hidden instructions to AI coding tools |
| **AI features** | Text from emails or web pages steering the model into actions, output used without checking, half-finished responses, no token ceilings, retries that ignore rate limits, no eval set |
| **UI and components** | Several components doing one job, copy-pasted variants, raw controls that bypass the shared ones, off-brand styles, text that wraps or clips, missing conveniences (Esc, undo, input kept after an error) |
| **Ease of use** | How many clicks, fields and decisions each main job takes against the fewest possible, typed work that gets lost, vague labels and errors, missing undo, lists that forget your place, jobs you can't finish on a phone |
| **Overcomplication** | Dialogs that open dialogs, tabs inside tabs, menus three levels deep, daily features buried in "More", settings and steps nobody needs. Every finding names the simpler version |
| **Screens that ask too much, and endless pages** | Rows of tabs stacked on tabs, 40 or more controls on one screen, the button people need every day below the first screen, pages many screens tall, a Save button that scrolls away. Measured for each kind of user, on a computer and a phone, with your largest real record and every option switched on |
| **Design principles** | Nielsen's ten heuristics and sixteen laws of UX (Fitts, Hick, Jakob, Miller, Gestalt grouping and others) as pass or fail tests with evidence, plus dark mode, right-to-left, other languages and browsers, charts, checkout, emails and shared links |
| **UX, accessibility, performance** | Dead space, motion, navigation, keyboard traps, contrast, touch targets, slow routes, layout shift |
| **Quiet traps** | A 0 or empty value read as "not given", a shared default that every call changes, a charge made before a check that can still fail, a role check that also matches `admin_pending` |
| **Code that shouldn't exist** | Two copies of a helper that now disagree, dead code and unread options, hand-written built-ins, wrappers with one user, a TODO in login or payment code with no date or condition. It never suggests removing validation, error handling or security checks |
| **Docs and product** | Claims in the README the code no longer supports, flows a user cannot finish, and for a pull request, whether each thing it was meant to do got done |

The production areas are 270 numbered checks, and ease of use, overcomplication and design principles are another 243. Each says how to test it. Suggestions are kept apart from defects and capped, so a long checklist does not turn into a long list of nitpicks.

---

## How it works

1. **The map.** A script reads your routes and components and lists every feature with its screens, tabs, dialogs and states, including the ones no menu or document mentions. Accounts, background work, backups and releases are on it too. You agree the order, and add anything it missed.
2. **A clean start.** It runs your typecheck and tests first and records what already fails, so an old failure is never reported as a new finding, and starts a throwaway copy of the app to test against.
3. **One feature, every screen.** Each screen, tab and dialog of the feature is opened for each kind of user, on a computer and a phone, with a picture and measurements. A script refuses to call the feature done while one is unopened.
4. **A small crew.** Four to six specialists chosen for that feature. The ones not staffed are printed too, so you know which lens is missing. At most three work at once; the rest wait their turn, and a check every three minutes restarts any that died and tells you what is running, with CPU, GPU and memory use. Buggie brings the hook that enforces this, so it works the same in every session; nothing goes in your `settings.json`. A flow tracer follows the feature's main job across every layer (screen, API, logic, database, jobs), because many bugs live between layers.
5. **Adversarial verification.** Each finding goes to a skeptic that gets the claim and the location but not the reasoning, and tries to refute it. Refuted findings are logged with the reason, not hidden. Critical and high findings also get a second skeptic on a different model; if the two disagree, the finding is marked unverified with both reasons. On a pull request, every review-bot comment goes through the same check.
6. **Twins and root causes.** Each confirmed bug is searched for across the whole repo, and findings are grouped by the missing mechanism behind them, so you can fix a cause once.
7. **Your turn.** A short report on that feature: its screens, what is too complex or too long, what is broken, what it suggests. If a screen needs a redesign you get a mockup first, checked so that no sub-screen went missing from it.
8. **Fixes, checked by someone else.** Agreed fixes are made in parallel in files that don't overlap, on a branch, with the least new code. Then agents who didn't write them review every change until a round comes back clean. The round can't end while half of a fix is still promised but not made.
9. **Next feature.** When all are done, one last pass looks for the same job done two ways and for changes in one feature that another doesn't show.

Findings that turned out wrong for a reason true of the whole project are remembered with the code they cite, so the next run doesn't raise them again.

---

## Install

Buggie is a skill file, an agent roster, and a folder of scripts and reference phases. All of it is needed.

**Mac / Linux**
```bash
git clone https://github.com/athm793/buggie-skill && cd buggie-skill
mkdir -p ~/.claude/commands ~/.claude/agents ~/.claude/buggie
cp buggie.md ~/.claude/commands/
cp agents/*.md ~/.claude/agents/
cp -r scripts workflows phases templates evals sources.json CHANGELOG.md ~/.claude/buggie/
```

**Windows (PowerShell)**
```powershell
git clone https://github.com/athm793/buggie-skill; cd buggie-skill
$c = "$env:USERPROFILE\.claude"
New-Item -ItemType Directory -Force "$c\commands", "$c\agents", "$c\buggie" | Out-Null
Copy-Item buggie.md "$c\commands\"
Copy-Item agents\*.md "$c\agents\"
Copy-Item -Recurse scripts, workflows, phases, templates, evals, sources.json, CHANGELOG.md "$c\buggie\"
```

Open a new Claude Code session. `/buggie` works in any project, and the 21 specialists appear in your agent list, where they are useful on their own too.

Do not put the `phases/` files under `~/.claude/commands/`: Claude Code turns every `.md` file there into a slash command.

**Requirements:** Claude Code, Node 22+ and Chrome or Edge (no npm packages), and the `Workflow` tool for `--ultra` only. Code-only scans run on Node 18.

---

## Use

```
/buggie                  Your whole app, one feature at a time
/buggie --feature courses   One feature, to the end
/buggie --whole-app      Everything at once in one report: quicker, and it misses screens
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
/buggie --ease           How hard each job is to do, lost input, overloaded screens, endless pages
/buggie --design         Design principles, conventions, themes, languages, charts, checkout
/buggie --components     Duplicate, copy-pasted and unbranded components
/buggie --perf           Performance
/buggie --a11y           Accessibility and mobile
/buggie --arch           Architecture and tech debt
/buggie --lean           Dead and duplicated code, hand-written built-ins, risky TODOs
```

Crew size:

```
/buggie --ultra          Three skeptics on every finding, and a completeness critic that
                         loops until two rounds find nothing uncovered
/buggie --solo           One agent, in sequence: right for a single file
/buggie --crew N         Set the crew size yourself (three still run at a time)
/buggie --no-verify      Skip the skeptics; what was only read is then capped at PROBABLE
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
| `code-reviewer` | What a specific diff breaks or leaves behind, and every fix buggie makes |
| `technical-writer` | Documentation claims against the code |
| `usability-tester` | How easily people get each job done, and which screens are too complex or too long |
| `product-designer` | Design principles, conventions, and every place people meet the product |
| `product-manager` | Flows that cannot be finished, missing states |
| `flow-tracer` | A feature's main job across every layer |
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
| `feature-map.mjs` | Lists every feature with its screens, tabs, dialogs and states, from the code; tells you which are unopened, and which a mockup left out |
| `screen-check.mjs` | Opens every screen for each kind of user, on a computer and a phone, takes a picture and measures whether it is too complex or too long; also presses every control in a mockup and lists the dead ones |
| `browser.mjs` | A headless Chrome with its own profile, so a review never touches yours |
| `fix-gate.mjs` | Keeps a fix round open until every promised half of a fix is in the code and every change was reviewed by someone who didn't write it |
| `tx-scan.mjs` | Database transactions that wait for a second connection, which freezes an app when the pool is small |
| `run-kit.mjs`, `collect.mjs` | Set up a run, count the crew, gather the agents' results and the test data they left behind |
| `tunnel.mjs` | One ssh tunnel to a private copy that reconnects by itself |
| `baseline-green.mjs` | Runs every package's typecheck and tests, generating framework types first, and records what already fails |
| `findings-merge.mjs` | Fingerprints findings, merges duplicates across agents, diffs runs, checks root-cause groups |
| `hotspots.mjs` | Ranks files by git churn, fix commits, authors and recency |
| `backend-census.mjs` | Lists routes, jobs, schedulers, outbound calls, key lists, fallback chains and in-memory state |
| `fault-proxy.mjs` | A fake provider or model on localhost that returns rate limits, out-of-credit errors, hangs and bad bodies on a script, per key, or enforces a real rate and concurrency limit. Several agents can use it at once, each with its own rules |
| `load-probe.mjs` | Concurrent requests against a local app (refuses any other host by default) |
| `abuse-probe.mjs` | How many free accounts one person can make and whether the free allowance holds, on a local copy only |
| `server-facts.sh`, `server-check.mjs` | A read-only look at your Linux server: open database ports, SSH passwords, risky containers, readable settings files, updates |
| `domain-check.mjs` | From public DNS: subdomains that point at something deleted, and whether strangers can send email as you |
| `work-spread.mjs` | From a log of jobs: skew between workers, idle time while work waited, waits per queue and customer, time against the best possible; also how many CPU cores are used |
| `limit-watch.mjs` | Records a Node app's own outgoing calls while it runs, without changing them or storing keys |
| `limit-check.mjs` | Compares that record with each vendor's limits: peak rate, most at once, share used, refusals, waits not obeyed |
| `component-census.mjs` | Finds duplicate, near-copy, unused and raw-native components |
| `ui-probe.js` | Measures a live page: layout, text fitting, component variants, brand drift, ease of use, nesting, overload and length, design principles |
| `rules-watch.mjs` | First step of every run: checks the repos in `sources.json` for new rules, so buggie can add them before it reviews |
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

The scanners are static heuristics: a clean run means no static hits, not "verified clean". A project-root `.buggierc.json` such as `{ "allow": ["dark-theme", "purple"] }` turns off tells your project chose on purpose. `"guards": ["requireOwner"]` names your own sign-in helpers, `"features"` groups routes, and `"audiences"` says who sees which.

---

## Test apps

`evals/` holds twenty small apps, each with planted bugs and a list of what a review should find,
plus `score.mjs` to grade a run against it. They cover a cross-layer silent cap, a broken promise,
an IDOR with copies, a shared root cause, a clean app that should produce no findings, a provider
fallback chain with a key pool, a job queue, duplicate UI components, tenant isolation with time and
money bugs, an AI feature, session handling, code that shouldn't exist, quiet traps, a hard-to-use client list, a badly designed order page, idle workers, broken vendor limits, a fault three screens deep that nothing mentions, a page that is overloaded only with every option on, and a very long page. The scripts have their own tests: `node --test evals/tests/*.test.mjs`. See [`evals/README.md`](evals/README.md).

Each change to buggie is also run against a plain request with no skill ("audit this repo for bugs and problems"). On the eleven apps compared so far, buggie and the plain request found the same planted problems: apps this small don't tell them apart. The changelog has the scores, and says which checks have none yet.

---

## What is in this repo

| Path | What it is |
|---|---|
| `buggie.md` | The skill: the run order, modes, roster and debrief format |
| `agents/` | The 21 specialist definitions |
| `phases/` | The detailed checklists each specialist reads: API and jobs, work distribution, vendor limits, data lifecycle, production ops, AI features, the UI sweep, ease of use, design principles, the feature-by-feature order of work, fixing, and the two AI-code catalogues |
| `scripts/` | The scanners and probes above |
| `templates/` | The briefs for reviewers and fixers, and a private copy of an app with limits so it can't slow down live sites on the same server |
| `workflows/ultra.mjs` | The `--ultra` run |
| `evals/` | Test apps and the scorer |
| `sources.json` | The outside rule lists buggie checks for updates at the start of every run |
| `CHANGELOG.md` | Version history |

The agent files refer to `~/.claude/commands/buggie.md` and `~/.claude/buggie/`. If you install somewhere else, update those paths.

---

## Safety

- **Report-only by default.** Fixes need your yes for that feature or `--fix`, run on a branch, and ask before touching auth, payments, or anything destructive.
- **Reviews run on a throwaway copy**, on its own port and data folder. Your live app is touched only if you say so: to check a deployed fix that can't run anywhere else, or when there is no other instance to test.
- **It does not spend your money.** Fallback and rate-limit checks use the local fake provider, never a paid API.
- **Your standards win.** UI rules come from your project's own components and documented choices.
- **Refutations are kept.** A finding a skeptic killed is written to `refuted.json` in the run's folder under `.buggie/` with the reason, so you can disagree with the verdict.

---

## Credits

Several 3.5 features adapt ideas from [gstack](https://github.com/garrytan/gstack) (the fix-loop brakes, the second model, project learnings, review-bot triage, the task check, the quiet-traps list) and [Ponytail](https://github.com/DietrichGebert/ponytail) (the smallest-fix ladder and the unnecessary-code and shortcut checks).

The design-tell and AI-code security catalogues build on public work credited in `phases/appendix-a-slop.md` and `phases/appendix-b-security.md`: `vibecoded-design-tells`, `awesome-design-md`, `deslop-ui`, `awesome-ai-tools-for-ui`, `vibe-security`, `vibe-check` and `vibe-coding-checklist`.

The design principles come from Nielsen Norman Group's [ten usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/), Jon Yablonski's [Laws of UX](https://lawsofux.com/), [WCAG 2.2](https://www.w3.org/TR/WCAG22/), Google's [Web Vitals](https://web.dev/articles/vitals) and HEART framework, and Apple's and Android's published guidance. The work-distribution and vendor-limit checks draw on Google's [SRE book](https://sre.google/sre-book/table-of-contents/), the [Amazon Builders' Library](https://aws.amazon.com/builders-library/) and Brendan Gregg's [USE method](https://www.brendangregg.com/usemethod.html).

## Licence

[Apache 2.0](LICENSE).
