import { startPush } from './lib/push.js';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { api } from './lib/api.js';
import { openDatabase } from './lib/database.js';

const mime = {
  png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2', txt: 'text/plain', html: 'text/html', css: 'text/css', js: 'text/javascript',
  webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml'
};
const files = import.meta.dirname + '/public';
const port = Number(process.env.PORT ?? 3000);
const db = openDatabase();
startPush(db);

createServer(async (request, response) => {
  if (process.env.TRUST_LOCAL_TUNNEL === '1' && request.headers['x-forwarded-proto'] === 'http') {
    response.writeHead(308, {Location: process.env.APP_ORIGIN + '/'});
    response.end();
    return;
  }
  if (process.env.NODE_ENV === 'production') response.setHeader('Strict-Transport-Security','max-age=86400');
  const path = request.url.split('?')[0];
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if (path==='/sw.js') response.setHeader('Service-Worker-Allowed','/');
  if (path.startsWith('/api/')) {
    await api(db, request, response, path);
    return;
  }
  if (!['GET', 'HEAD'].includes(request.method) || !/^\/[\w./-]*$/.test(path) || path.split('/').includes('..')) {
    response.writeHead(404).end();
    return;
  }
  const asset = path === '/' ? '/index.html' : path;
  try {
    const body = await readFile(files + asset);
    const extension = asset.split('.').pop();
    response.writeHead(200, {
      'Content-Type': mime[extension] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404).end('Page not found');
  }
}).listen(port, process.env.HOST ?? '127.0.0.1', () => console.log(`Middleboro DeMolay is running on port ${port}`));
