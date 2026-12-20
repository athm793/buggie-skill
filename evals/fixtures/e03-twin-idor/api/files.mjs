import { getById } from '../lib/store.mjs';

export function fileDetails(user, id) {
  const file = getById('files', id);
  return file ? { status: 200, body: file } : { status: 404, body: { error: 'not found' } };
}
