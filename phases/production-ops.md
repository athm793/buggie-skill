# Buggie — Phase 1.8: Running in production

Part of `/buggie` (`~/.claude/commands/buggie.md`). Executed by `platform-engineer`. Standalone with `--ops`.

The other phases ask whether the app works. This one asks whether **the people running it can keep it working**: will they know when it breaks before a customer tells them, can they find out why, can they ship a fix safely and undo a bad one, do access and secrets stay under control over time, and does a runaway process cost money before anyone notices. An app can pass every other phase and still be one bad night away from a long outage.

Each answer cites code, config or a measurement. Where the answer depends on a dashboard or service you can't see (Sentry, Datadog, the hosting console), say so and mark it `unknown — needs <what>`: never assume it exists.

---

## O — Knowing it's broken, and finding out why (observability)

**O1. Errors reach a place a human reads.** Is there an error tracker (Sentry, Bugsnag, Rollbar, the platform's runtime errors) wired on the **server, the client and the workers**? Many apps track only one of the three. Are errors captured with context (route, user or tenant id, job id, release version), and are expected errors (404s, validation) filtered out so real ones stand out? **Prove it on scratch:** trigger a server error, a client error and a job failure, and check each one was captured (or, without access to the tracker, that the capture call runs).

**O2. Swallowed errors.** Grep for `catch` blocks that do nothing, only `console.log`, or return a default (`catch { return [] }`). Each one is a failure nobody will ever see. List them with what they hide.

**O3. Structured logs with a request id.** Are logs structured (JSON with fields) rather than free text, and does every log line for one request or job carry the same id, so one failure can be followed across the web request, the job it enqueued and the provider call it made? Is that id passed into enqueued jobs and outbound calls?

**O4. Metrics that answer "is it healthy?"** For requests: rate, errors, duration (p95/p99) per route. For jobs: queue depth, age of the oldest job, failure rate, retries. For dependencies: per-provider success rate, latency, credits remaining (Phase 1.6 E). If none exist, the team can't tell "slow" from "broken" from "fine".

**O5. Alerts on symptoms, routed to a person.** Is anyone told when: the error rate jumps, the queue backs up, the oldest job is hours old, a provider's credits run out, a cron didn't run (a dead-man's switch: an alert when an expected heartbeat is **missing**), the disk or database fills? Alerts on causes (CPU at 80%) without alerts on symptoms (users getting errors) miss most real incidents.

**O6. Health and readiness.** Is there a health endpoint, and does it check what matters (database reachable, migrations applied, required config present), not just return 200? Is readiness (ready for traffic) separate from liveness (the process is alive)? A health check that calls a paid provider on every probe is its own finding.

**O7. Audit trail of sensitive actions.** Role changes, permission grants, data exports, deletions, impersonation, billing changes, API key creation: is each recorded with who, what, when and from where, somewhere the actor can't edit? Needed for security investigations and most compliance asks.

---

## R — Shipping safely and undoing quickly (release)

**R1. What stops a broken change reaching production?** Read the CI config: does it run typecheck, lint, tests and build on every change, and does a failure block the merge and the deploy? A deploy that happens on push regardless of CI status is a finding.

**R2. Environments.** Is there a place to try a change before production (preview deployments, staging)? Does it differ from production in ways that hide bugs (a different database engine, mocked providers with no failure modes, different env vars)? List the differences.

**R3. Rollback.** How long does it take to put the previous version back, and has it been done? Is it one action (redeploy previous build, instant rollback) or a rebuild? **Does rollback work with the database migrations already applied** (Phase 1.7 M2)? A rollback that crashes on the new schema is not a rollback.

**R4. Feature flags and kill switches.** Can a risky feature or an expensive integration be turned off without a deploy? Are there flags left on 100% for months (dead code paths that still need maintaining)? Is flag evaluation server-side for anything security- or cost-relevant (a client-side flag hiding a paid feature is not a control)?

**R5. Config validated at boot.** Is every required environment variable checked when the app starts (a schema, `envalid`, zod), so a missing key fails the deploy rather than the first customer request at 3am? Are defaults safe (a missing `NODE_ENV` defaulting to development mode in production; a missing webhook secret disabling signature checks)? Fail-closed for every secret-gated feature.

**R6. Background work during deploys.** What happens to running jobs, open WebSocket connections and in-flight requests when a new version rolls out? (Phase 1.6 I4 tests shutdown; here, check the platform config: drain time, `terminationGracePeriodSeconds`, Vercel function `maxDuration` vs job length.)

---

## S — Access, sessions and secrets over time

**S1. Logout really logs out.** After logout, does the old session token or cookie stop working **on the server**? With stateless JWTs and no deny-list, a stolen token works until it expires. Prove it on scratch: log in, copy the token, log out, replay the token.

**S2. Changes take effect immediately.** After a password change, are other sessions ended? After a role is lowered or a user is deactivated, do their existing sessions and tokens lose the access at once, or keep it until expiry because permissions are baked into a JWT or cached? Prove it on scratch: demote a user while their session is open, then make an admin request with it.

**S3. Session lifetime.** Absolute and idle timeouts that fit the data's sensitivity; refresh tokens rotated on use and revocable; "remember me" scoped.

**S4. API keys issued by the app.** Stored hashed (shown once at creation), scoped (read vs write, one workspace), revocable, with a last-used time, and rotatable without downtime (two keys valid at once during rotation).

**S5. The app's own secrets.** Can each secret (database password, provider keys, webhook signing secrets, encryption keys, session secret) be rotated without downtime and without code changes? Is there a record of which secrets exist and who can read them? Are production secrets readable from preview or development environments? Rotating the session secret logs everyone out: is that known and accepted?

**S6. Least privilege.** Does the app's database user own the schema (it can drop tables), or have only the rights it needs? Do provider keys have the narrowest scope the provider offers? Do CI tokens have write access they don't need?

**S7. Admin and support access.** Is there an admin or impersonation tool? Who can use it, is each use logged (O7), is it time-limited, and can it be used against the app's own staff and other admins?

---

## D — Dependencies and supply chain

**D1. Reproducible installs.** A lockfile is committed and used in CI (`npm ci`, `pnpm install --frozen-lockfile`). No dependency is pulled from a git branch or an unpinned URL.

**D2. Install-time scripts.** Dependencies with `postinstall` scripts run code on every developer machine and in CI. List them; each new one deserves a look.

**D3. Stale and abandoned dependencies.** Major versions far behind (especially the framework, the ORM, auth libraries), packages unmaintained for years, and runtime versions (Node, Python) past end of life. Triage `npm audit` per Phase 1.5c, respecting `baseline.json`.

**D4. Licences.** A copyleft (GPL/AGPL) dependency in a closed-source product that is distributed or offered as a service may oblige the owner to publish source. List any, with how they're used.

---

## C — Cost and runaway protection

**C1. Every metered thing.** List each paid service the app calls (AI, enrichment, email, SMS, maps, scraping, hosting functions, database compute and egress) and what drives its cost: per call, per token, per row, per GB.

**C2. Limits that stop a runaway.** For each: a per-user or per-tenant quota, a per-run budget, a global daily cap, and an alert at a spend threshold. A bug that loops (Phase 1.6 B4's retry storm, an unbounded waterfall, a webhook ping-pong) is limited only by these.

**C3. Who decides to spend.** Does any code path spend money the user didn't explicitly ask for (automatic retries on a paid API, falling back to a pricier provider, re-enriching rows already enriched, regenerating cached AI output)? Check the project's own rules on spending and treat a violation as HIGH.

**C4. Cost visible to the user.** For products that pass costs on (credits, usage billing), does the user see the cost before confirming a large action, and is the charge computed from the same numbers as the provider's bill?

---

## I — When it goes wrong anyway

**I1. Runbooks.** For the three most likely incidents (database down, a key provider down or out of credits, a bad deploy): is there a written "what to do", and does it match the current system?

**I2. Telling customers.** Is there a status page or an in-app banner mechanism that works when the app itself is degraded?

**I3. Data incident readiness.** If personal data leaked (Phase 1.7 T or P), could the team tell which records and which customers were affected (O7, O3)?

---

## Coverage for this phase

Your COVERAGE `depth` entries must answer O1–O7, R1–R6, S1–S7, D1–D4, C1–C4 and I1–I3, each with a citation or `unknown — needs <what>`. Report what you ran on scratch (the error-capture test, the logout replay, the demotion test) in `executed`.
