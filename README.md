# Buggie — Claude Code Skill

A Claude Code slash command that acts as a 30-year senior software engineer and product manager running a full QA engagement on your codebase. One command. Full scan, live UI testing, architecture review, performance analysis, accessibility audit, and a prioritized consultant debrief.

---

## What it is

Buggie is a skill (`.md` slash command) for [Claude Code](https://claude.ai/code). When you run `/buggie`, Claude stops acting like a helpful assistant and starts acting like a hired consultant who's been given 2 hours with your codebase before a launch.

It does not just find bugs. It:

- Maps risk across the entire codebase before reading a line of code
- Tests every button, form, and route in the live running app
- Flags architecture problems that aren't bugs today but will be next month
- Runs mobile and accessibility audits
- Evaluates the app from a product manager's perspective
- Ends every run with a prioritized debrief that answers: *should I be worried, and what do I do first?*

---

## How to install it

1. Install [Claude Code](https://claude.ai/code) (desktop or CLI)
2. Copy `buggie.md` to your Claude Code commands folder:

   **Mac/Linux:**
   ```bash
   cp buggie.md ~/.claude/commands/buggie.md
   ```

   **Windows:**
   ```powershell
   Copy-Item buggie.md "$env:USERPROFILE\.claude\commands\buggie.md"
   ```

3. Restart Claude Code or open a new session
4. The `/buggie` command is now available in any project

---

## How to use it

Open any project in Claude Code and run:

```
/buggie                        # Full run: all phases + consultant debrief
/buggie src/                   # Scan a specific directory
/buggie lib/auth.ts            # Scan a specific file
/buggie --triage               # 5-min fast assessment — top 3 risks + health score only
/buggie --scan-only            # Code scan only, no live UI testing
/buggie --ui-only              # Live UI test only, no code scan
/buggie --arch                 # Architecture and technical debt review only
/buggie --perf                 # Performance analysis only
/buggie --a11y                 # Accessibility and mobile audit only
/buggie --pm                   # PM-level UX flow review only
/buggie --security             # Security-focused scan with threat modeling
/buggie --no-fix               # Find and report, do not attempt fixes
/buggie --dry-run              # Preview proposed fixes without editing files
/buggie --approve              # Confirm each fix before it's applied
/buggie --pr                   # Scan only files changed in the current PR
/buggie --staged               # Scan only staged files
/buggie -b feature-xyz         # Scan files changed in branch vs main
```

---

## What it actually does

Buggie runs in six sequential phases. Each phase builds on the previous one.

### Phase 0 — App launch

Detects and boots your app (`npm run dev`, `make run`, Django, Cargo, etc.), takes a screenshot, and reads the initial console log. If the app crashes on boot, that's flagged immediately as a critical finding before anything else runs.

### Phase 1 — Code scan

Maps the codebase by risk level before reading any full files:

- **Critical:** auth, payments, session management, SQL/query construction, file I/O, crypto
- **High:** API route handlers, RLS/permission logic, state mutation
- **Medium:** data transformation, pagination, hooks with side effects
- **Low:** pure UI components, utilities

Reads files in risk order and applies a full checklist covering security (injection, broken auth, data exposure, CORS), correctness (race conditions, stale closures, null checks), error handling (swallowed errors, unhandled rejections), and UI-level code issues (dead buttons, missing handlers, loading states with no `finally` block).

Every finding is classified as **CONFIRMED** (>= 75% confidence), **PROBABLE** (40–74%), or **UNVERIFIED** (< 40%). Nothing is suppressed. Doubt is stated inline, not used as a reason to hide a finding.

Every finding includes: severity, category, owner (frontend/backend/database/devops/product), effort estimate, and business impact in plain English.

### Phase 1.5 — Architecture review

Looks for structural problems that aren't bugs today:

- God files (> 500 lines doing multiple things)
- God components (> 10 props, missing composition)
- Duplicated fetch/transform logic that should be abstracted
- Dead code with zero imports
- Missing production-readiness pieces: error tracking, structured logging, health check endpoints, rate limiting, DB connection pooling, `.env.example`
- Dependency vulnerabilities (`npm audit`, `pip-audit`, `cargo audit`)
- Hardcoded secrets and `.env` files committed to git history

### Phase 2 — Live UI testing

Navigates every route in the running app. For each route:

1. Screenshots and reads the DOM snapshot
2. Clicks every button — logs console errors and network failures
3. Fills and submits every form — three passes: happy path, empty required fields, invalid data
4. Tests auth-gated routes directly (can you access protected pages without logging in?)
5. Tests empty states, long inputs, back navigation, and rapid double-clicks

No element is skipped. 20 buttons on a page means 20 rows in the interaction log.

### Phase 2.5 — Performance analysis

- Detects N+1 queries (fetches inside `.map()` or loops)
- Flags `useEffect` with no dependency array, expensive unmemorized computations, large unvirtualized lists
- Measures real load times and JS bundle size in the live app
- Flags: DOM load > 3s (HIGH), full load > 5s (CRITICAL), JS > 500KB (HIGH), JS > 1MB (CRITICAL)

### Phase 2.6 — Mobile and accessibility audit

- Resizes to 375×812 (iPhone) and 768×1024 (iPad) and screenshots both
- Detects touch targets under 44×44px (WCAG minimum)
- Audits keyboard tab order across all routes
- Checks for icon-only buttons without `aria-label`, inputs without labels, modals without ARIA roles, and divs used as buttons

### Phase 3 — PM-level UX review

Walks the app's core user journeys as a first-time user. Flags:

- Vague CTAs ("Submit" instead of "Save changes")
- Error messages with no recovery path
- Empty states with no guidance
- Missing features that will generate support tickets: password reset, email confirmation, progress indicators on slow actions, confirmation before destructive actions, 404 page with navigation

### Phase 4 — Fix

For every CONFIRMED bug, proposes the minimal targeted fix: resolves the root cause, matches existing code style, includes blast-radius check (what else imports this?). In `--dry-run` mode, shows the diff but doesn't apply it. In `--approve` mode, asks for confirmation before each change.

Verifies every fix in the live app immediately after applying it.

### Phase 6 — Consultant debrief

The most important output. Runs at the end of every run, even if no bugs were found. Includes:

```
EXECUTIVE SUMMARY
  3 sentences: what the app does, the single most critical finding, overall health

OVERALL HEALTH SCORE
  Security, Correctness, User experience, Performance, Maintainability
  Each rated A–F with a one-line reason

TOP 3 RISKS RIGHT NOW
  Ranked by business impact, with trigger conditions

PRIORITIZED ACTION PLAN
  Quick wins (< 30 min)
  Sprint items (1 hr – 3 days)
  Strategic (1+ week)

WHAT I'D DO FIRST TOMORROW MORNING
  One specific action, one sentence, with reasoning

PRODUCT ROADMAP INPUTS
  Non-bug findings that belong on the product backlog

WHAT I DIDN'T TEST
  Mandatory. Always lists coverage gaps honestly.
```

---

## Finding format

Every finding across all phases uses the same structure:

```
[TYPE]-N   (BUG | UI-BUG | SMELL | ARCH-GAP | MOBILE-BUG | A11Y | PERF | PM-GAP)
Severity:         CRITICAL | HIGH | MEDIUM | LOW
Classification:   CONFIRMED | PROBABLE | UNVERIFIED
Category:         security | logic | error-handling | ui | performance | arch-smell | ux-gap
Owner:            frontend | backend | database | devops | product
Effort:           < 30 min | 1–4 hours | 1–3 days | 1+ week
Business impact:  one sentence — what does this cost a real user or the business?
File/Route:       path or /route
Lines:            if code-level
Claim:            one sentence — what is wrong
Evidence:         code snippet or screenshot reference
Trigger:          the condition that causes this to fire / who hits this
```

Effort and business impact are mandatory on every finding. Those two fields are what separate a senior consultant's output from a linter's.

---

## Hard rules built into the skill

1. Never skip an interaction — every button gets clicked, every form gets filled
2. Never suppress a finding — UNVERIFIED with a stated reason, not removed
3. Never fix what can't be reproduced — document reproduction steps first
4. Check blast radius before every fix — list what else imports the changed code
5. Effort and business impact on every finding — not optional
6. The debrief always runs — even if zero bugs were found
7. "What I didn't test" is mandatory — honest about coverage gaps
8. A clean report is a good result — zero bugs means the run was successful, not that it was skipped

---

## Triage mode

When you need a fast pulse check rather than a full run:

```
/buggie --triage
```

Reads only `package.json`, the main entry file, and the auth handler. Runs `npm audit`. Boots the app and takes one screenshot. Outputs the consultant debrief only, with health scores marked as approximate. Takes about 5 minutes. Not a substitute for a full run.

---

## Requirements

- [Claude Code](https://claude.ai/code) (desktop app or CLI)
- A Claude Code subscription (Max plan recommended for full-run depth)
- The `preview_*` MCP tools (Claude Preview) must be available for live UI testing phases — these come pre-connected in Claude Code desktop

---

## About

Built as a personal Claude Code skill for deep QA and architecture review across multiple projects. The goal was to replace the shallow "looks good" pass with something that actually catches the bugs that ship to production and the structural issues that compound over time.

The skill file (`buggie.md`) is the complete system prompt that Claude Code runs when `/buggie` is invoked. No external dependencies, no API calls, no configuration files needed beyond placing the `.md` file in your commands folder.
