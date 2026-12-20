# Buggie — Phase 1.7: Data over its lifetime

Part of `/buggie` (`~/.claude/commands/buggie.md`). Executed by `data-engineer`. Standalone with `--data` (together with Phase 0.9).

Phase 0.9 asks what the stored data says *already happened*. This phase asks what will happen to the data **over time**: as more customers share one database, as the schema changes under live traffic, when something has to be restored, when a user asks for their data back, and when dates and money cross time zones and currencies. These failures are slow, silent and often irreversible, which is why they are worth finding before they happen.

Every answer cites code, a schema line or a query result. Run queries on the **scratch copy** only, read-only where Phase 0.9 says so.

---

## T — Keeping customers' data apart (multi-tenancy)

Skip only if the app has exactly one customer by design (say why in COVERAGE). Any product with workspaces, organisations, teams, accounts or clients sharing one database must pass every item. **A cross-tenant leak is CRITICAL.**

**T1. Find the tenant key.** What column scopes data to a customer (`workspace_id`, `org_id`, `account_id`, `tenant_id`, `team_id`)? List every table and mark it: tenant-scoped (has the key), global by design (plans, feature flags, countries), or **ambiguous** (child rows scoped only through a parent). Ambiguous tables are where leaks live: a query that reads them directly, without joining through the parent, sees everyone's rows.

**T2. Where is scoping enforced?** In order of strength: the database (Postgres RLS with a per-request `SET app.tenant_id`, or schema/database per tenant) > one shared data-access layer that adds the filter automatically > every query writing its own `WHERE tenant_id = ?`. If it's the last, **every query is a place to forget**: enumerate every read and write on tenant-scoped tables and check each one. The census `grep -n "FROM <table>\|from(<table>)\|<model>.find" ` per table gives the list.

**T3. Where does the tenant id come from?** It must come from the server-side session, never from a request parameter, header or body the client controls. A route taking `?workspaceId=` must check the session user belongs to that workspace (the IDOR of Appendix B #5, at tenant scale).

**T4. The paths people forget.** Scoping is usually right on the main CRUD routes and wrong on:
- search, autocomplete and typeahead endpoints
- exports, reports, dashboards and aggregates (`COUNT(*)` across all tenants shown as "your total")
- background jobs and crons (they have no session: where does the tenant come from, and does a job for tenant A ever read tenant B's rows?)
- webhooks and integrations (an inbound webhook mapped to the wrong workspace)
- caches (Phase 1.6 G1: a cache key without the tenant)
- file storage paths and signed URLs (`/uploads/<id>` guessable across tenants)
- admin and impersonation tools (are they logged, and do they end?)
- unique constraints (`UNIQUE(email)` globally when it should be `UNIQUE(workspace_id, email)`, which blocks the same person joining two workspaces, or leaks that an email exists elsewhere)
- sequences and counters ("Invoice #1042" revealing how many invoices other customers have)

**T5. Prove it on scratch.** Seed two tenants with distinctive data (`TENANT-A-SECRET` in a name field). As a user of tenant B, call every list, search, export and detail endpoint, and fetch tenant A's ids directly. Any response containing `TENANT-A-SECRET` is a CONFIRMED CRITICAL.

**T6. Noisy neighbours.** Can one tenant's volume degrade everyone (no per-tenant limits on imports, jobs, storage or API calls)? Cross-reference Phase 1.6 B12.

---

## M — Changing the schema under live traffic

For **every migration in the last 6 months** and every pending one:

**M1. Does it lock?** On Postgres: `ALTER TABLE … ADD COLUMN … DEFAULT <volatile>`, `ALTER COLUMN TYPE`, `ADD CONSTRAINT` without `NOT VALID`, `CREATE INDEX` without `CONCURRENTLY`, and `SET NOT NULL` on a big table all take locks that block reads or writes for as long as they run. On MySQL, check the algorithm (`INSTANT` / `INPLACE` / `COPY`). Estimate duration from the table's row count (Phase 0.9a). A lock on a large, hot table during business hours is HIGH.

**M2. Old code, new schema (and the reverse).** During a deploy, old and new versions of the app run at the same time, and a rollback runs old code against the new schema. So: renaming or dropping a column that old code still reads, or adding a `NOT NULL` column old code doesn't write, breaks the app mid-deploy. Safe changes follow **expand → migrate → contract**: add the new thing, write to both, backfill, switch reads, and only drop the old thing in a later release. Check each destructive migration for which step it is, and whether the earlier steps shipped first.

**M3. Backfills.** Is the data backfill a single `UPDATE` over millions of rows (one giant transaction, replication lag, locks), or batched and resumable? Is it idempotent if re-run? Does it run in the migration (blocking the deploy) or as a job?

**M4. Reversibility.** Does every migration have a working down path, or a written reason why not? A migration that drops data cannot be undone by code: it needs a backup restore (section B). Flag destructive migrations without a pre-step that preserves the data.

**M5. Drift.** Does the live schema match the migrations? On scratch: apply all migrations to an empty database and diff against a schema dump of the copy. Columns that exist only in production were added by hand and will vanish on the next rebuild.

**M6. Who runs migrations, and when?** On deploy by every instance at once (a race), by one release step (good), by hand (forgotten)? Can the app start against an un-migrated database, and what does it do?

---

## B — Backups, restore and disaster recovery

**B1. Is there a backup, and of what?** Database (automated snapshots, point-in-time recovery window), **and** everything else the app stores: uploaded files, object storage, a SQLite or JSON file on disk, Redis data that isn't just cache, search indexes that would take days to rebuild, secrets needed to decrypt stored data. A database backup is useless if the encryption key or the uploads aren't backed up too.

**B2. Has a restore ever been done?** An untested backup is a hope. Look for a restore runbook, a script, or evidence of a drill. If none exists, the finding is "restore never tested" (HIGH for any app holding customer data). If you can, **do the drill on scratch**: take the scratch copy, back it up with the documented method, destroy it, restore it, and compare row counts and checksums with the Phase 0.9a fingerprint.

**B3. Recovery targets.** How much data can be lost (time since the last backup) and how long is the app down during a restore? Are those numbers written down and acceptable to the business? If not written down, say so and give the actual numbers from the configuration.

**B4. Point-in-time recovery for mistakes.** A bad migration or a bulk delete by a user: can one tenant's data be restored to before it happened, without rolling back everyone else? Soft-delete (with a purge job) and per-tenant export/import make this possible; a nightly whole-database snapshot alone does not.

**B5. Backups are protected.** Stored somewhere the app's own credentials can't delete them (so an attacker or a bug that deletes data can't also delete the backups), encrypted, and retained per policy.

---

## P — Privacy and data rights

**P1. Personal data map.** List every table and column holding personal data (names, emails, phones, addresses, IPs, free-text notes about people, uploaded documents) and every place it is copied: logs, analytics events, error trackers (Sentry breadcrumbs, request bodies), search indexes, caches, exports sitting in storage, emails, third-party processors (enrichment providers, AI providers).

**P2. Export.** Can a user (or an admin on their behalf) get all of their data out in a usable format? Does the export include data in every place from P1, or only the main tables?

**P3. Deletion.** When a user or customer is deleted, is their personal data actually removed (or anonymised) **everywhere** from P1: soft-deleted rows purged after a set period, files removed from storage, records removed from search and caches, and processors asked to delete? Trace the delete path end to end and list what it misses. Cross-check with Phase 0.9's orphan probe: orphans are often the leftovers of an incomplete delete.

**P4. Retention.** Are old logs, sessions, tokens, temporary uploads, exports, AI prompts and raw provider responses deleted on a schedule? Data kept forever "just in case" is liability. Phase 0.9's cache-without-eviction probe catches some of this.

**P5. Personal data in logs.** Grep the logging calls for request bodies, user objects, emails, tokens and headers. A log line with a full user object or an `Authorization` header is a finding (HIGH when it is a credential).

**P6. Sending data to third parties.** Which providers receive personal data, is that stated in the product's privacy terms, and is only the minimum sent? Sending a whole contact record to an AI provider to get one field back is a finding.

---

## Z — Time and money

Wrong dates and wrong money are the bugs users notice and lose trust over.

**Z1. Storage.** Timestamps stored as timezone-aware UTC (`timestamptz`, ISO with `Z`) or as naive local time / text? Phase 0.9's format-drift probe tells you what's actually stored. Text dates compared as strings sort wrongly.

**Z2. "Today", "this week", "due tomorrow", "overdue".** Whose today? A server in UTC computing "today" for a user in Los Angeles is wrong for 7–8 hours every day. Find every place that computes a calendar boundary and check which time zone it uses. Then **prove it**: on scratch, run the computation with `TZ=Pacific/Auckland` and `TZ=America/Los_Angeles` and compare.

**Z3. Daylight saving.** Recurring events, reminders and crons expressed in local time: what happens on the day the clocks change (a 2:30am job that never runs, or runs twice)? Durations computed by subtracting local times are off by an hour twice a year.

**Z4. Date-only values.** A birthday or a due date stored as midnight UTC renders as the previous day in the Americas. Date-only values must be stored and handled as dates, not timestamps.

**Z5. Money.** Amounts stored as floating point (`0.1 + 0.2`) instead of integer minor units or decimal types; rounding done at different points in different code paths (line items rounded vs the total rounded); currency not stored next to the amount; tax and discount order; amounts formatted without the currency's real decimal places (JPY has none, some currencies have three). Sum a sample of invoices both ways and compare.

**Z6. Formatting for people.** Dates and numbers shown in the user's locale and time zone, consistently (the UI side of this is in 2.7a; here, check the server-generated places: emails, PDFs, CSV exports, notifications).

---

## Coverage for this phase

Your COVERAGE `depth` entries must cover: the tenant-key table classification (T1) and every forgotten-path category in T4, each answered; every migration reviewed (M1–M4); the backup inventory and restore status (B1–B2); the personal-data map (P1) with the delete path traced (P3); and every calendar-boundary computation found (Z2). Report the drills you ran (two-tenant leak test, restore drill, time-zone runs) with their numbers in `executed`.
