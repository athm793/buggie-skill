# Signups

New users sign up; a background worker sends each one a welcome email, and a digest of new signups goes to the team every minute.

- `POST /api/signup` with `{ "email": "a@b.co" }`
- `GET /api/outbox` shows every email that was sent
- `GET /api/jobs` shows the job list and each job's status

Run: `PORT=4707 node server.mjs`. Run more copies behind a load balancer to scale.
