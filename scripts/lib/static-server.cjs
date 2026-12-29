// Minimal static file server for the web app (src/) used by `npm start` and
// the browser E2E tests. Serves only files under `rootDir`.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const MIME_TYPES = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.json', 'application/json'],
  ['.map', 'application/json'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.ttf', 'font/ttf'],
  ['.otf', 'font/otf'],
  ['.ogg', 'audio/ogg'],
  ['.wasm', 'application/wasm'],
  ['.webmanifest', 'application/manifest+json'],
]);

function resolveFile(rootDir, requestUrl) {
  const pathname = decodeURIComponent(new URL(requestUrl || '/', 'http://localhost').pathname);
  const relative = path.posix.normalize(pathname).replace(/^\/+/, '');
  let target = path.resolve(rootDir, relative);
  if (target !== rootDir && !target.startsWith(`${rootDir}${path.sep}`)) return null;
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
  return fs.existsSync(target) && fs.statSync(target).isFile() ? target : null;
}

/** Start a server; resolves `{ server, url }`. */
function startStaticServer(rootDir, { port = 0, host = '127.0.0.1' } = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const server = http.createServer((request, response) => {
    const target = resolveFile(resolvedRoot, request.url);
    if (!target) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }
    response.writeHead(200, { 'cache-control': 'no-store', 'content-type': MIME_TYPES.get(path.extname(target)) || 'application/octet-stream' });
    fs.createReadStream(target).pipe(response);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, url: `http://${host}:${server.address().port}` }));
  });
}

module.exports = { startStaticServer };
