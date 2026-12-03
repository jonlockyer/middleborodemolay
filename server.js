import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const mime = {
  html: 'text/html', css: 'text/css', js: 'text/javascript',
  webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml'
};
const files = import.meta.dirname + '/public';
const port = Number(process.env.PORT ?? 3000);

createServer(async (request, response) => {
  const path = request.url.split('?')[0];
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
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404).end('Page not found');
  }
}).listen(port, '0.0.0.0', () => console.log(`Middleboro DeMolay is running on port ${port}`));
