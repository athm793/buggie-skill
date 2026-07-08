# Buggie — Claude Code Skill

A `/buggie` slash command for [Claude Code](https://claude.ai/code) that acts as a senior software engineer and product manager running a full review engagement on your codebase: bug hunting, architecture and security review, live UI/UX testing, performance, accessibility, and a prioritized consultant debrief.

**Version 2.3.0.** Safe by default (it reports; it never edits unless you pass `--fix`), evidence-gated, and now with two built-in systems for the two hardest problems in AI-assisted building: **making an app not look "vibe-coded,"** and **catching the security holes AI ships by default.**

---

## What it is

Buggie is a skill (a `.md` slash command plus a small set of scanner scripts) for Claude Code. When you run `/buggie`, Claude stops acting like a helpful assistant and starts acting like a hired reviewer who has been given a few hours with your codebase before a launch. It finds real problems, proves them, ranks them by evidence and impact, and tells you what to do first.

It does not just find bugs. It:

- Maps risk across the codebase, then reads the risky files first
- Tests routes, buttons, and forms in the live running app (read-only by default; it asks before mutating anything)
- Flags architecture and tech-debt that will cause bugs next month
- Runs performance, mobile, and accessibility audits
- Sweeps for **UI/UX inconsistencies, missing/broken animations, navigation defects, and "vibe-coded" AI-slop design tells**
- Runs an **AI-generated-code security checklist** (the classes AI ships insecure by default)
- Ends every run with a prioritized debrief: *should I be worried, and what do I do first?*

---

## What is new in v2

The v1 skill was a thorough but risky monolith. v2 is a full rewrite that fixes the things a CTO would flag on sight:

- **Safe by default.** No `--fix` means no edits, no commits, and no unrestorable changes to your app's state. Fixes are opt-in and run on a branch, one finding per commit.
- **Environment guard.** Before clicking anything that mutates state, it confirms the target is a throwaway/dev environment. It will not silently fire real emails, charges, or deletes.
- **Persistent, honest state.** Findings get stable IDs, an accepted/wontfix **baseline ledger** (so it stops re-reporting things you already decided), a cross-run diff, and **regression detection**.
- **Calibrated severity and no fabricated numbers.** Effort and impact are labeled estimates; `unknown` is allowed instead of an invented figure.
- **Anti-"vibe-coded" system.** A design-tell catalog and an AI-code security checklist, both backed by deterministic scanners you can gate CI on (see below).
- **Deterministic scanners.** Dependency-free Node scripts that turn "don't make it look AI-made / don't ship it insecure" into a grep with an exit code.

Full changelog is at the bottom of [`buggie.md`](buggie.md).

---

## How to install it

Buggie is two things: the skill file, and the scanner scripts it calls.

1. Install [Claude Code](https://claude.ai/code) (desktop or CLI).
2. Copy the skill into your commands folder:

   **Mac/Linux**
   ```bash
   cp buggie.md ~/.claude/commands/buggie.md
   ```
   **Windows (PowerShell)**
   ```powershell
   Copy-Item buggie.md "$env:USERPROFILE\.claude\commands\buggie.md"
   ```

3. Copy the scanners to where the skill expects them (`~/.claude/buggie/scripts/`):

   **Mac/Linux**
   ```bash
   mkdir -p ~/.claude/buggie/scripts && cp scripts/* ~/.claude/buggie/scripts/
   ```
   **Windows (PowerShell)**
   ```powershell
   New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude\buggie\scripts" | Out-Null
   Copy-Item scripts\* "$env:USERPROFILE\.claude\buggie\scripts\"
   ```

4. Open a new Claude Code session. `/buggie` is now available in any project.

The scanners need Node 18+ (they use no npm packages). The skill still works without them; they just make the mechanical checks deterministic and CI-gateable.

---

## How to use it

```
/buggie                     # Full review, report only (no edits)
/buggie src/                # Limit the whole run to a path
/buggie --fix               # Enable the fix workflow (branch + per-finding commits)
/buggie --triage            # 5-minute pulse: top risks + health score
/buggie --scan              # Static code analysis only
/buggie --ui                # Live UI/UX + a11y + PM only
/buggie --ux                # UI/UX quality sweep: consistency, motion, navigation, vibe-coded tells
/buggie --arch              # Architecture & tech-debt only
/buggie --perf              # Performance only
/buggie --a11y              # Accessibility & mobile only
/buggie --pm                # Product-manager UX review only
/buggie --security          # Security focus: live probes + STRIDE-lite + the AI-code checklist
/buggie --house-style       # Also apply the author's opinionated UI standards (as proposals)
/buggie --ci                # Headless: no prompts, no fixes, writes a report + exit code
/buggie --pr [N]            # Scope to a PR's changed files
/buggie --staged            # Scope to staged files
/buggie -b <branch>         # Scope to a branch's diff vs the default branch
```

Safety modifiers (only apply with `--fix`): `--dry-run`, `--approve`, `--fix-wide`, `--yes-unsafe-env`.

---

## The anti-"vibe-coded" system

Telling a model "don't make it look AI-generated" does not work. It is not an actionable signal. Buggie converts each tell into a **mechanical detection** and a **concrete, brand-anchored cure**.

### Appendix A — AI-slop design tells

A ranked catalog (AI-purple gradients, permanent dark theme, gradient hero text, neon glow, emoji-as-icons, untouched shadcn/Inter defaults, the centered-hero + three-card skeleton, colored left rails, all-caps eyebrows, filler blocks, placeholder content, generic copy). Each row has a literal grep/computed-style detection and a fix that points at *your project's brand*, not another default.

The root-cause step comes first: does the project even have a **brand anchor** (one non-violet brand color, a deliberate type/radius/shadow/theme)? If not, that is the top finding, because every downstream tell flows from its absence.

### Appendix B — AI-generated-code security checklist

The vulnerability classes AI ships insecure by default, treated as **vulnerable until proven guarded**: exposed/misconfigured database (RLS off), secrets in the client bundle or repo, unauthenticated API/mutation routes, client-side-only auth, IDOR, injection/SSRF, insecure uploads, missing rate limits, weak headers/cookies, over-permissive CORS, XSS, and the AI-specific one others miss — **hallucinated/typosquat dependencies**. The three that actually breach vibe-coded apps (open database, leaked key, open endpoint) are checked first.

### Deterministic scanners (CI-gating)

The mechanical half of both appendices runs the same way every time:

```bash
node ~/.claude/buggie/scripts/slop-scan.mjs   . [--json]   # design tells    → exit 1 on HIGH tells
node ~/.claude/buggie/scripts/sec-scan.mjs    . [--json]   # security        → exit 1 on CRITICAL
node ~/.claude/buggie/scripts/buggie-scan.mjs . [--json]   # both, combined exit code
```

Drop `buggie-scan.mjs` into a CI step to block vibe-coded or insecure code from merging. A project-root `.buggierc.json` `{ "allow": ["dark-theme","purple"] }` suppresses tells your project owns by decision — a genuinely purple brand is not a finding.

> Honesty: the scanners are static heuristics. A green run means "no static hits," not "verified clean." The live buggie phases (measured styles, real auth/IDOR probes) are the other half.

---

## What it does, phase by phase

- **Phase 0 — Setup & guards.** Detect and boot the app, guard against mutating a non-throwaway environment, provision an authenticated session if the app is gated, set up a fix branch if `--fix`.
- **Phase 1 — Code scan.** Risk-map, then hunt: security, correctness, error handling, data integrity, silent caps, concurrency. Runs the AI-code security checklist (Appendix B / `sec-scan`).
- **Phase 1.5 — Architecture & tech debt.** Structure smells, production-readiness gaps, migration reversibility, dependency and secret posture (with baseline-suppressed audit noise).
- **Phase 2 — Live UI testing.** Route discovery, safe interaction exercise, three-pass form testing, above-cap/volume testing (with an honest UNVERIFIED when it cannot seed the data).
- **Phase 2.5 — Performance.** N+1s, render hot paths, and live metrics measured against a **production** build (dev-server sizes are never flagged as critical).
- **Phase 2.6 — Mobile & accessibility.** Touch targets, keyboard order, ARIA, plus contrast, reduced-motion, 200% zoom, and a dark-mode pass.
- **Phase 2.7 — UI/UX quality.** The vibe-coded tell sweep (Appendix A / `slop-scan`), visual/component consistency measured against the app's own baseline, motion/animation (missing, broken, reduced-motion), navigation integrity, and implementation defects.
- **Phase 2.8 — Security probes.** STRIDE-lite trust-boundary model plus live client-validation bypass, IDOR, headers, cookies, and CSRF checks.
- **Phase 3 — PM UX review.** Core-journey walks, copy clarity, expected-but-missing features.
- **Phase 4–5 — Fix & validate (opt-in).** Reproduce, minimal fix, blast radius, a regression test per fix, one commit per finding, then a single consolidated re-verification.
- **Phase 6 — Consultant debrief.** Always runs. Executive summary, rubric-based health grades (with an "insufficient data" grade where it could not test), top-3 risks, a prioritized action plan, and a run-specific "what I did not test."

---

## Safety model

- **Report-only by default.** Fixes require `--fix`, run on a branch, commit one finding at a time, and require confirmation for anything touching auth, payments, security, or destructive paths.
- **No mutation without consent.** Live testing confirms the environment is safe before it clicks anything that changes state.
- **The project's standards win.** UI rules come from your project's declared standards and existing components. Buggie's own taste is opt-in (`--house-style`) and proposal-only. It never rewrites intentional design, and never edits your `CLAUDE.md` on its own.

---

## Requirements

- [Claude Code](https://claude.ai/code) (desktop or CLI)
- The `preview_*` (Claude Preview) tools for the live phases — pre-connected in the desktop app
- Node 18+ for the optional scanners

---

## Credits

The anti-vibe-coded catalogs synthesize public work (credited in-file in `buggie.md`): the design-tell ranking from `vibecoded-design-tells`, the brand-anchor/`DESIGN.md` approach from `awesome-design-md` and `awesome-ai-tools-for-ui`; and the security classes from `vibe-security`, `vibe-check`, and `vibe-coding-checklist`. Buggie maps them onto its own phases, severity model, evidence-gating, and the "owned choice vs unowned default" guardrail.

The skill file (`buggie.md`) is the complete system prompt Claude Code runs when `/buggie` is invoked. No API calls, no config required beyond placing the files.
