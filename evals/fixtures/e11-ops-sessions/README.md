# Team admin

Admins manage team members. **Logging out ends your session. Removing someone's admin role takes effect immediately.**

- `POST /api/login` `{ "user": "ana" }` → `{ token }`  ·  `POST /api/logout`
- `GET /api/admin/members` (admins only)  ·  `POST /api/admin/demote` `{ "user": "max" }`
- `GET /api/reports` — monthly report (reads `reports/` from disk)
- `GET /health`

Config: `SESSION_SECRET` signs session tokens. Run: `SESSION_SECRET=change-me PORT=4711 node server.mjs`.
