# Tidybooks

Bookkeeping for small shops. Solo costs $19 a month and Team $49. One welcome coupon can be used once.

```bash
SCRATCH=1 PORT=4722 node server.mjs
```

With `SCRATCH=1`, emails are not sent: read them at `GET /dev/outbox`. A test account exists: `ana@example.test`, password `ana-first-password`. `GOOGLE_URL` can point at a stand-in for Google's token address.
