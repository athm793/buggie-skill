import { outbox } from './db.mjs';

// Pretend email provider: rejects malformed addresses, and is slow (and sometimes times out)
// AFTER it has already accepted the message.
export async function sendEmail(to, subject) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) throw new Error(`invalid recipient ${to}`);
  outbox.push({ to, subject, at: Date.now() });
  await new Promise((r) => setTimeout(r, 20));
  if (Math.random() < 0.3) throw new Error('provider timeout');
}
