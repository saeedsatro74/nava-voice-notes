import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createVercelHandler } from '../api/index.js';
import './build-vercel.mjs';

const api = createVercelHandler();
const types = { 'index.html': 'text/html; charset=utf-8', 'style.css': 'text/css; charset=utf-8', 'app.js': 'text/javascript', 'voice.js': 'text/javascript', 'connection.js': 'text/javascript', 'cloud-config.js':'text/javascript','cloud-merge.js':'text/javascript','cloud.js':'text/javascript','supabase.js':'text/javascript','icon.svg': 'image/svg+xml', 'manifest.webmanifest': 'application/manifest+json' };
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost:4173'));
    if (url.pathname === '/__preview/compact') {
      const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html.replace('<head>', '<head><base href="/">').replace('<script src="app.js">', '<script src="/__preview/fixture.js"></script><script src="app.js">'));
    } else if (url.pathname === '/__preview/fixture.js') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
      res.end(await readFile(new URL('../tests/compact-preview.js', import.meta.url)));
    } else if (url.pathname.startsWith('/api/')) {
      const init = { method: req.method, headers: req.headers };
      if (!['GET', 'HEAD'].includes(req.method)) { init.body = req; init.duplex = 'half'; }
      const response = await api(new Request(url, init));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } else {
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!(file in types)) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'content-type': types[file] });
      res.end(await readFile(new URL('../public/' + file, import.meta.url)));
    }
  } catch { res.writeHead(500); res.end('Preview error'); }
}).listen(4173, '127.0.0.1', () => console.log('Local: http://localhost:4173'));
