import { createApp } from '../worker/index.mjs';

const routes = new Map([
  ['connect', '/api/gemini/connect'],
  ['transcribe', '/api/transcribe'],
  ['status', '/api/speech/status']
]);

export function createVercelHandler(fetchUpstream) {
  // No shared provider secrets and no reliance on the previous host's sign-in headers.
  const app = createApp({}, fetchUpstream, {
    requireIdentity: false,
    allowOpenAI: false,
    maxAudioBytes: 4 * 1024 * 1024
  });
  return async request => {
    const url = new URL(request.url);
    const target = routes.get(url.searchParams.get('route')) || url.pathname;
    if (![...routes.values()].includes(target)) return new Response('Not found', { status: 404 });
    url.pathname = target;
    url.search = '';
    const forwarded = new Request(url, request);
    const response = await app.fetch(forwarded, {});
    response.headers.set('x-nava-runtime', 'vercel');
    return response;
  };
}

export default { fetch: createVercelHandler() };
