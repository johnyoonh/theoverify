#!/usr/bin/env node
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULT_MODEL, DiscussionError, discussCase, validateQuestion } from '../src/map/discuss.mjs';
import { validateResearchMap } from '../src/map-data.mjs';

const DATA = new URL('../data/maps/divine-embodiment.json', import.meta.url);
const ASSETS = Object.freeze({
  '/': { file: new URL('../web/map/index.html', import.meta.url), type: 'text/html; charset=utf-8' },
  '/app.mjs': { file: new URL('../web/map/app.mjs', import.meta.url), type: 'text/javascript; charset=utf-8' },
  '/style.css': { file: new URL('../web/map/style.css', import.meta.url), type: 'text/css; charset=utf-8' },
  '/data/maps/divine-embodiment.json': { file: DATA, type: 'application/json; charset=utf-8' },
});

function sendJSON(res, status, body, head = false) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(head ? undefined : JSON.stringify(body));
}

function readJSON(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let oversized = false;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 8192) {
        if (!oversized) reject(new DiscussionError(413, 'Request is too large.'));
        oversized = true;
        chunks.length = 0;
      } else if (!oversized) chunks.push(chunk);
    });
    req.on('end', () => {
      if (oversized) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new DiscussionError(400, 'Send a valid JSON question.')); }
    });
    req.on('error', () => reject(new DiscussionError(400, 'The request could not be read.')));
  });
}

export function createMapServer({
  apiKey = process.env.OPENAI_API_KEY ?? '',
  model = process.env.OPENAI_MODEL || DEFAULT_MODEL,
  fetchImpl = globalThis.fetch,
  timeoutMs = 20_000,
  catalog,
  previewOrigin = process.env.THEOVERIFY_PREVIEW_ORIGIN || '',
} = {}) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  const data = catalog ?? validateResearchMap(JSON.parse(readFileSync(DATA, 'utf8')));
  let preview = null;
  if (previewOrigin) {
    preview = new URL(previewOrigin);
    if (!['http:', 'https:'].includes(preview.protocol) || preview.username || preview.password
      || preview.pathname !== '/' || preview.search || preview.hash) {
      throw new Error('THEOVERIFY_PREVIEW_ORIGIN must be a single HTTP(S) origin.');
    }
  }
  let inFlight = false;
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
    const host = req.headers.host;
    const allowedHosts = [`127.0.0.1:${req.socket.localPort}`, `localhost:${req.socket.localPort}`, `[::1]:${req.socket.localPort}`];
    if (preview) allowedHosts.push(preview.host);
    if (!allowedHosts.includes(host)) { sendJSON(res, 403, { error: 'This preview only accepts localhost requests.' }); return; }
    const path = (req.url ?? '').split('?')[0];
    if (path === '/api/discuss') {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); sendJSON(res, 405, { error: 'Use POST for discussion.' }); return; }
      const expectedOrigin = preview?.host === host ? preview.origin : `http://${host}`;
      if (req.headers.origin !== expectedOrigin || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
        sendJSON(res, 403, { error: 'Open this request from the local TheoVerify page.' }); return;
      }
      if ((req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') {
        sendJSON(res, 415, { error: 'Use application/json.' }); return;
      }
      if (Number(req.headers['content-length'] ?? 0) > 8192) { req.resume(); sendJSON(res, 413, { error: 'Request is too large.' }); return; }
      if (inFlight) { sendJSON(res, 429, { error: 'A discussion draft is already running. Please wait.' }); return; }
      try {
        const input = await readJSON(req);
        const { question, selectedCase } = validateQuestion(input, data);
        if (inFlight) throw new DiscussionError(429, 'A discussion draft is already running. Please wait.');
        const controller = new AbortController();
        const onClose = () => { if (!res.writableEnded) controller.abort(); };
        req.on('close', onClose);
        res.on('close', onClose);
        inFlight = true;
        try {
          const result = await discussCase({ question, selectedCase, catalog: data, apiKey: key, model, fetchImpl, timeoutMs, signal: controller.signal });
          if (!res.writableEnded && !res.destroyed) sendJSON(res, 200, result);
        } finally {
          req.off('close', onClose);
          res.off('close', onClose);
          inFlight = false;
        }
      } catch (error) {
        if (res.writableEnded || res.destroyed) return;
        sendJSON(res, error instanceof DiscussionError ? error.status : 500,
          { error: error instanceof DiscussionError ? error.message : 'The discussion preview is unavailable.' });
      }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD'); sendJSON(res, 405, { error: 'Method not allowed.' }); return;
    }
    if (path === '/api/status') {
      sendJSON(res, 200, { enabled: Boolean(key), provider: key ? 'openai' : 'none',
        ...(key ? { model } : {}), mode: 'draft_research' }, req.method === 'HEAD');
      return;
    }
    const asset = Object.hasOwn(ASSETS, path) ? ASSETS[path] : undefined;
    if (!asset) { sendJSON(res, 404, { error: 'Not found.' }); return; }
    try {
      const content = path === '/data/maps/divine-embodiment.json' ? JSON.stringify(data) : await readFile(asset.file);
      res.writeHead(200, { 'Content-Type': asset.type });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch { sendJSON(res, 500, { error: 'The preview asset is unavailable.' }); }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  return server;
}

export function parseMapListenOptions(args = process.argv.slice(2), env = process.env) {
  const { values } = parseArgs({ args, strict: true, allowPositionals: false, options: {
    host: { type: 'string' }, port: { type: 'string' }, strictPort: { type: 'boolean' },
  } });
  const nonEmpty = value => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
  const port = Number(values.port ?? nonEmpty(env.PORT) ?? nonEmpty(env.THEOVERIFY_MAP_PORT) ?? 4174);
  const bindHost = values.host ?? nonEmpty(env.HOST) ?? '127.0.0.1';
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('Port must be an integer between 1024 and 65535.');
  }
  if (!['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(bindHost)) {
    throw new Error('Host must be localhost, 127.0.0.1, ::1, or 0.0.0.0.');
  }
  // The server never falls back to another port, including without --strictPort.
  return { port, bindHost };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let listenOptions;
  try { listenOptions = parseMapListenOptions(); }
  catch {
    process.stderr.write('Invalid preview arguments. Use --host localhost|127.0.0.1|::1|0.0.0.0 --port 1024-65535 [--strictPort].\n');
    process.exitCode = 1;
  }
  if (listenOptions) {
    const { port, bindHost } = listenOptions;
    let server;
    try { server = createMapServer(); }
    catch { process.stderr.write('The map data or preview origin configuration is invalid.\n'); process.exitCode = 1; }
    if (!server) process.exit(1);
    server.on('error', () => { process.stderr.write('The map preview could not start. Check the port.\n'); process.exitCode = 1; });
    server.listen(port, bindHost, () => {
      const displayHost = bindHost === '::1' ? '[::1]' : bindHost === 'localhost' ? 'localhost' : '127.0.0.1';
      process.stdout.write(`TheoVerify evidence map: http://${displayHost}:${port}\n`);
      process.stdout.write(process.env.OPENAI_API_KEY?.trim() ? 'Optional AI discussion configured; questions are sent only when you ask.\n' : 'Local map mode. Set OPENAI_API_KEY on the server to enable optional AI discussion.\n');
    });
  }
}
