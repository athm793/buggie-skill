const BASE = process.env.VENDOR_URL || 'http://127.0.0.1:4820';

export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export const call = (path) => fetch(BASE + path, { headers: { 'x-api-key': 'K1' }, signal: AbortSignal.timeout(5000) });
