#!/usr/bin/env node
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ASSETS = Object.freeze({
  '/': { file: new URL('../web/index.html', import.meta.url), type: 'text/html; charset=utf-8' },
  '/app.mjs': { file: new URL('../web/app.mjs', import.meta.url), type: 'text/javascript; charset=utf-8' },
  '/style.css': { file: new URL('../web/style.css', import.meta.url), type: 'text/css; charset=utf-8' },
  '/src/intake/parse.mjs': { file: new URL('../src/intake/parse.mjs', import.meta.url), type: 'text/javascript; charset=utf-8' },
  '/src/intake/report.mjs': { file: new URL('../src/intake/report.mjs', import.meta.url), type: 'text/javascript; charset=utf-8' },
});

export function createIntakeServer() {
  return http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('Method not allowed');
      return;
    }
    const route = (req.url ?? '').split('?')[0];
    const asset = Object.hasOwn(ASSETS, route) ? ASSETS[route] : undefined;
    if (!asset) { res.writeHead(404); res.end('Not found'); return; }
    try {
      const file = await readFile(fileURLToPath(asset.file));
      res.writeHead(200, { 'Content-Type': asset.type });
      if (req.method === 'HEAD') res.end();
      else res.end(file);
    } catch {
      res.writeHead(500);
      res.end('Preview unavailable'); // no file names, stack traces, or pasted data in responses/logs
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = createIntakeServer();
  server.listen(4173, '127.0.0.1', () => {
    process.stdout.write('Local-only TheoVerify intake: http://127.0.0.1:4173\n');
  });
}
