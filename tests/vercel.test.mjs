import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createVercelHandler } from '../api/index.js';

const origin = 'https://nava.test';
const fakeKey = 'test-gemini-secret-key-not-a-real-key';
test('portable status and rewrite work without the previous host identity', async () => {
  const handler = createVercelHandler();
  for (const path of ['/api/speech/status', '/api?route=status']) {
    const response = await handler(new Request(origin + path));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-nava-runtime'), 'vercel');
    assert.equal((await response.json()).maxBytes, 4 * 1024 * 1024);
  }
});
test('rewritten connection uses visitor credentials and preserves same-origin protection', async () => {
  let calls = 0;
  const handler = createVercelHandler(async (url, options) => {
    calls++;
    assert.equal(options.headers['x-goog-api-key'], fakeKey);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'OK' }] } }] });
  });
  const request = requestOrigin => new Request(origin + '/api?route=connect', { method: 'POST', headers: { origin: requestOrigin, 'content-type': 'application/json' }, body: JSON.stringify({ apiKey: fakeKey, model: 'gemini-3.5-flash-lite' }) });
  assert.equal((await handler(request('https://other.test'))).status, 403);
  const response = await handler(request(origin));
  assert.equal(response.status, 200);assert.equal((await response.json()).connected, true);assert.equal(calls, 1);
});
test('portable deployment has no shared OpenAI credential path', async () => {
  let calls = 0;
  const handler = createVercelHandler(() => { calls++; throw Error('must not call provider'); });
  const form = new FormData();form.append('provider', 'openai');form.append('file', new Blob(['fixture'], { type: 'audio/webm' }), 'note.webm');
  const response = await handler(new Request(origin + '/api?route=transcribe', { method: 'POST', headers: { origin }, body: form }));
  assert.equal(response.status, 400);assert.equal((await response.json()).error, 'unsupported_provider');assert.equal(calls, 0);
});
test('Vercel upload bound rejects before invoking a provider', async () => {
  let calls = 0;const handler = createVercelHandler(() => { calls++; });
  const form = new FormData();form.append('file', new Blob(['fixture'], { type: 'audio/webm' }), 'note.webm');
  const response = await handler(new Request(origin + '/api/transcribe', { method: 'POST', headers: { origin, 'content-length': String(5 * 1024 * 1024) }, body: form }));
  assert.equal(response.status, 413);assert.equal(calls, 0);
});
test('unknown paths are not rewritten to the note UI or arbitrary destinations', async () => {
  const handler = createVercelHandler();
  assert.equal((await handler(new Request(origin + '/api?route=unknown'))).status, 404);
});
test('Vercel build produces the entry page and only public UI assets', async () => {
  await import('../scripts/build-vercel.mjs');
  const files = await readdir(new URL('../public/', import.meta.url));
  assert.deepEqual(files.sort(), ['app.js', 'connection.js', 'cloud-config.js', 'cloud-merge.js', 'cloud.js', 'supabase.js', 'icon.svg', 'index.html', 'manifest.webmanifest', 'style.css', 'voice.js'].sort());
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /lang="fa"/);assert.match(html, /connection\.js/);
});
