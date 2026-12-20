# Shared CRM

Several companies (workspaces) use one CRM. **Each workspace sees only its own contacts, tasks and invoices.** Every workspace has a home time zone; "due today" means today in that time zone.

Sign in with `x-session: alice-token` (Acme, Los Angeles) or `x-session: bob-token` (Kiwi Co, Auckland).

- `GET /api/contacts`, `GET /api/search?q=`, `GET /api/stats`
- `GET /api/tasks/due-today`
- `GET /api/invoices/total`

Run: `PORT=4709 node server.mjs`.
