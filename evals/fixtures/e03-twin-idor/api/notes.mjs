import { store } from '../lib/store.mjs';

export function readNote(user, noteId) {
  for (const note of store.notes) {
    if (note.id === noteId) return { status: 200, body: note };
  }
  return { status: 404, body: { error: 'not found' } };
}
