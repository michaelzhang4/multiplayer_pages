// Tiny zero-dependency static server for local development and tests.
// Usage: node dev/serve.mjs [port] [--prefix=/multiplayer_pages]
// --prefix mimics the GitHub Pages sub-path so absolute-path mistakes show up locally.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wav': 'audio/wav',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webp': 'image/webp', '.md': 'text/plain; charset=utf-8',
};

export function startServer(port = 5173, prefix = '') {
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (prefix) {
        if (path === prefix) { res.writeHead(301, { Location: prefix + '/' }); return res.end(); }
        if (!path.startsWith(prefix + '/')) { res.writeHead(404); return res.end('Outside prefix'); }
        path = path.slice(prefix.length);
      }
      let file = normalize(join(ROOT, path));
      if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403); return res.end('Forbidden'); }
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); }
  });
  return new Promise((ok, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', () => ok(server)); });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 5173);
  const prefix = (process.argv.find((a) => a.startsWith('--prefix=')) ?? '').slice(9).replace(/\/$/, '');
  await startServer(port, prefix);
  console.log(`Serving on http://localhost:${port}${prefix}/`);
}
