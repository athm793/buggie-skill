import { notes, newId } from '../lib/store.mjs';
import { requireUser, ownedNote } from '../lib/guard.mjs';

export const PAGE_SIZE = 20;

function cleanText(value, max) {
  if (typeof value !== 'string') throw Object.assign(new Error('text expected'), { status: 400 });
  const text = value.trim();
  if (!text || text.length > max) throw Object.assign(new Error(`1 to ${max} characters`), { status: 400 });
  return text;
}

export function list(req, page) {
  const user = requireUser(req);
  const mine = notes.filter((n) => n.ownerId === user);
  const p = Number.isInteger(page) && page > 0 ? page : 1;
  return { items: mine.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE), total: mine.length, page: p, pageSize: PAGE_SIZE };
}

export function get(req, id) {
  return ownedNote(requireUser(req), id);
}

export function create(req, body) {
  const user = requireUser(req);
  const note = { id: newId(), ownerId: user, title: cleanText(body.title, 120), body: cleanText(body.body, 10000) };
  notes.push(note);
  return note;
}

export function remove(req, id) {
  const note = ownedNote(requireUser(req), id);
  notes.splice(notes.indexOf(note), 1);
  return { deleted: note.id };
}
