// Tiny static server for local testing: node tools/serve.js  →  http://localhost:8642
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const port = Number(process.argv[2]) || Number(process.env.PORT) || 8642;
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  // dev only: POST /__shot/<name>.jpg|png (data URL body) saves a render into tools/shots/ for critic rounds
  if (req.method === 'POST' && p.startsWith('/__shot/')) {
    const name = path.basename(p).replace(/[^\w.-]/g, '_');
    if (!/\.(jpg|png)$/.test(name)) { res.writeHead(400); return res.end(); }
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const b64 = Buffer.concat(chunks).toString('utf8').replace(/^data:image\/\w+;base64,/, '');
      const dir = path.join(__dirname, 'shots');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFile(path.join(dir, name), Buffer.from(b64, 'base64'), (err) => { res.writeHead(err ? 500 : 200); res.end(err ? 'err' : 'ok'); });
    });
    return;
  }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(root, p));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, '127.0.0.1', () => console.log('NOVARA sur http://localhost:' + port));
