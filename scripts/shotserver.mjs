// Dev-only: receives canvas captures from the game page and writes them to /evidence/.
// Usage: node scripts/shotserver.mjs  → POST http://localhost:5198/save?name=foo.png with a data URL body.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(import.meta.dirname, '..', 'evidence');
fs.mkdirSync(dir, { recursive: true });

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.end();
  if (req.method !== 'POST') { res.statusCode = 405; return res.end('POST only'); }
  const name = (new URL(req.url, 'http://x').searchParams.get('name') ?? 'shot.png').replace(/[^\w.-]/g, '_');
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const b64 = body.replace(/^data:image\/\w+;base64,/, '');
    fs.writeFileSync(path.join(dir, name), Buffer.from(b64, 'base64'));
    res.end(`saved ${name} (${b64.length} b64 chars)`);
    console.log(`saved ${name}`);
  });
}).listen(5198, () => console.log('shotserver on :5198'));
