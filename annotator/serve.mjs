// Serves the annotator and lists the photos in streetview-images/ at /api/images (making thumbnails as needed).
// Usage (from the repository root): node annotator/serve.mjs [port]   → http://127.0.0.1:5180/
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preparePhotos } from './tools/prepare-photos.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.argv[2]) || 5180;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};
let listing = null; // one preparation at a time

await preparePhotos();
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/api/images') {
      const list = await (listing ||= preparePhotos().finally(() => (listing = null)));
      res.writeHead(200, { 'content-type': types['.json'], 'cache-control': 'no-store' });
      return res.end(JSON.stringify(list));
    }
    const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) throw new Error('outside');
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': types[extname(file).toLowerCase()] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Annotator: http://127.0.0.1:${port}/`));
