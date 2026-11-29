// Serves the customer web export (npx expo export --platform web) on localhost with SPA fallback.
// Usage: node e2e/v2/serve-customer.mjs <exportDir> [port=8099]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || process.env.CUSTOMER_EXPORT_DIR || '');
const port = Number(process.argv[3] || 8099);
if (!root || !fs.existsSync(path.join(root, 'index.html'))) {
  console.error('serve-customer: pass the export folder (it must hold index.html)');
  process.exit(1);
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webp': 'image/webp', '.mp4': 'video/mp4' };

http
  .createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    let file = path.join(root, path.normalize(url).replace(/^([/\\])+/, ''));
    if (!file.startsWith(root)) file = path.join(root, 'index.html');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      const html = file + '.html';
      file = fs.existsSync(html) ? html : path.join(root, 'index.html');
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, '127.0.0.1', () => console.log(`customer web on http://localhost:${port}`));
