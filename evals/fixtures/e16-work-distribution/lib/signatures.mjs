import { pbkdf2Sync } from 'node:crypto';

export function sign(text) {
  return pbkdf2Sync(text, 'report', 3_000_000, 32, 'sha256').toString('hex');
}
