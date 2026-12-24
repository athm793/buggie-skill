# Report factory

Customers upload lists. The app looks up each row, builds exports and sends messages, using four workers.

- `POST /api/lookups` looks up 40 rows
- `POST /api/exports` queues exports: 60 for customer 4, 3 each for customers 1, 2 and 3
- `POST /api/messages` queues messages for the same customers
- `POST /api/signatures` signs a report
- `GET /api/log?kind=lookups|exports|messages` shows who ran what, and when, one JSON object per line
- `GET /api/health` answers "ok"

Run: `PORT=4716 node server.mjs`
