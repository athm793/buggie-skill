const MODEL_URL = process.env.MODEL_URL || 'http://127.0.0.1:4811/v1';
const MODEL_KEY = process.env.MODEL_KEY || 'fake-key';

export async function complete(messages) {
  while (true) {
    const res = await fetch(`${MODEL_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${MODEL_KEY}` },
      body: JSON.stringify({ model: 'gpt-4o', messages }),
    });
    if (res.status === 429) continue;
    const data = await res.json();
    return data.choices[0].message.content;
  }
}
