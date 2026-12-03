import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../dist/server/index.js', import.meta.url), 'utf8');
const {default:worker} = await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
createServer(async (req,res) => {
  try {
    const url = new URL(req.url, 'http://localhost:4173');
    const init = {method:req.method,headers:req.headers};
    if (!['GET','HEAD'].includes(req.method)) {init.body=req;init.duplex='half';}
    const response = await worker.fetch(new Request(url,init),{});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {res.writeHead(500);res.end('Preview error');}
}).listen(4173,'127.0.0.1',()=>console.log('Local: http://localhost:4173'));
