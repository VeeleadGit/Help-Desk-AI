/**
 * Hosts the demo on this computer while you work on the design: `node dev.mjs [port]` (default: 4599).
 * Every saved change in ../app/src or ./src is built again and the open pages reload. Only this computer can open the address.
 */
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, createConfig, modules, root } from './tools/config.mjs';

const webpack = createRequire(join(app, 'package.json'))('webpack');
const port = Number(process.argv[2] ?? 4599);
const out = join(dirname(fileURLToPath(import.meta.url)), '.live');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
// A file of its own: the page allows no script inside the HTML.
const LIVE = `(() => {
  let box;
  const events = new EventSource('/__live');
  events.addEventListener('reload', () => location.reload());
  events.addEventListener('problem', event => {
    box = box || document.body.appendChild(document.createElement('pre'));
    box.style.cssText = 'position:fixed;inset:auto 0 0 0;z-index:9999999;max-height:45vh;overflow:auto;margin:0;padding:16px;background:#7f1d1d;color:#fff;font:13px/1.5 Consolas,monospace;white-space:pre-wrap';
    box.textContent = 'The last change could not be built. The page still shows the version before it.\\n\\n' + JSON.parse(event.data);
  });
})();`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(modules, '@fluentui', 'font-icons-mdl2', 'fonts'), join(out, 'fonts'), { recursive: true });

const pages = new Set();
let problem;
let isReady = false;
const send = (page, name, data) => page.write(`event: ${name}\ndata: ${JSON.stringify(data ?? '')}\n\n`);
const time = () => new Date().toLocaleTimeString();

webpack({ ...createConfig(out, { hasBar: false }), mode: 'development' }).watch({ aggregateTimeout: 200 }, (error, stats) => {
  problem = error ? String(error) : stats.hasErrors() ? stats.toString({ all: false, errors: true, colors: false }) : undefined;
  if (problem) {
    console.error(`${time()} Not built:\n${problem}`);
    pages.forEach(page => send(page, 'problem', problem));
    return;
  }
  console.log(`${time()} ${isReady ? 'Built again, pages reload' : `Ready: http://localhost:${port}/`}`);
  isReady = true;
  pages.forEach(page => send(page, 'reload'));
});

createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname)).replace(/^([/\\]|\.\.)+/, '');
  if (path === '__live') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    response.write('\n');
    pages.add(response);
    if (problem) send(response, 'problem', problem);
    request.on('close', () => pages.delete(response));
    return;
  }
  if (path === '__live.js') {
    response.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
    response.end(LIVE);
    return;
  }
  try {
    const isPage = !path || path === 'index.html';
    const body = isPage ? readFileSync(join(root, 'src', 'index.html'), 'utf8').replace("connect-src 'none'", "connect-src 'self'").replace('</body>', () => '<script src="/__live.js"></script></body>') : await readFile(join(out, path));
    response.writeHead(200, { 'Content-Type': isPage ? 'text/html; charset=utf-8' : TYPES[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end();
  }
}).listen(port, 'localhost', () => console.log(`${time()} Building, the first time takes a little longer ...`));
