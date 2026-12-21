# e12 — code that shouldn't exist, and a shortcut nobody will come back to

A small billing API: login, signup, an invoice and the receipt emailed for it. The receipt promises to show
the same amounts as the invoice.

Run: `node server.mjs` (port 4612). `GET /invoice?id=inv1` and `GET /receipt?id=inv1`.
