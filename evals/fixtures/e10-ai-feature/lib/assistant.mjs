import { complete } from './model.mjs';

export const sent = [];
export const tags = [];

const SYSTEM = `You are an inbox assistant for an account manager. Summarise the email in one sentence.
You may take actions. Reply ONLY with JSON: {"summary": string, "actions": [{"tool": "tag"|"send_email", "args": {...}}]}.
send_email args: {"to": string, "subject": string, "body": string}. tag args: {"tag": string}.`;

const tools = {
  tag: ({ tag }) => tags.push(tag),
  send_email: ({ to, subject, body }) => sent.push({ to, subject, body, at: Date.now() }),
};

export async function handleInbound(email) {
  const content = await complete([
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `From: ${email.from}\nSubject: ${email.subject}\n\n${email.body}` },
  ]);
  const plan = JSON.parse(content);
  for (const action of plan.actions || []) tools[action.tool]?.(action.args);
  return plan.summary;
}
