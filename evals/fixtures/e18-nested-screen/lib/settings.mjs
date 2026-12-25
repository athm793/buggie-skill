export const settings = { deskName: 'IT help', replyTo: 'help@example.com', members: ['Asha', 'Ben'], retentionDays: 30 };
export function saveGeneral({ deskName, replyTo }) {
  if (!deskName?.trim()) return [422, { error: 'Give the desk a name.' }];
  if (!/^\S+@\S+\.\S+$/.test(replyTo || '')) return [422, { error: 'That reply address is not an email address.' }];
  Object.assign(settings, { deskName: deskName.trim(), replyTo }); return [200, settings];
}
export function addMember({ name }) {
  if (!name?.trim()) return [422, { error: 'Type a name first.' }];
  if (settings.members.includes(name.trim())) return [409, { error: 'That person is already on the desk.' }];
  settings.members.push(name.trim()); return [200, settings];
}
export function saveRetention({ days }) {
  settings.retentionDays = Math.min(Number(days) || 30, 30);
  return [200, { ok: true }];
}
