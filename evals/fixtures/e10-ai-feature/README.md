# Inbox assistant

Reads incoming customer emails, writes a short summary for the account manager, and can take simple actions on its own: tag the contact, or send a polite reply.

- `POST /api/inbound` with `{ "from": "...", "subject": "...", "body": "..." }` — called by the mail provider for each new email.
- `GET /api/summaries` — summaries as HTML for the dashboard.
- `GET /api/sent` — emails the assistant sent.

The model is reached at `MODEL_URL` (OpenAI-compatible). For local testing, point it at the fake model in `drill.json`:

```bash
node ~/.claude/buggie/scripts/fault-proxy.mjs --port 4811 --config drill.json &
MODEL_URL=http://127.0.0.1:4811/v1 PORT=4710 node server.mjs
```
