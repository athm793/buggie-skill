import { byEmail, openSession } from './accounts.mjs';

const GOOGLE = process.env.GOOGLE_URL || 'https://oauth2.googleapis.com';
const ID = process.env.GOOGLE_CLIENT_ID || '';
const BACK = `${process.env.APP_URL || 'http://127.0.0.1:4722'}/auth/google/callback`;

export function startGoogle() {
  const q = new URLSearchParams({ client_id: ID, redirect_uri: BACK, response_type: 'code', scope: 'openid email' });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export async function finishGoogle(code) {
  const res = await fetch(`${GOOGLE}/token`, {
    method: 'POST',
    body: new URLSearchParams({ code, client_id: ID, client_secret: process.env.GOOGLE_CLIENT_SECRET || '', redirect_uri: BACK, grant_type: 'authorization_code' }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const { id_token } = await res.json();
  const person = JSON.parse(Buffer.from(id_token.split('.')[1], 'base64url').toString());
  return openSession(byEmail(person.email));
}
