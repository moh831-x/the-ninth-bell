import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { loadConfig } from './config.mjs';
import { createInterpreter } from './llm.mjs';
import { RelaySession } from './session.mjs';
import { acceptWebSocket } from './websocket.mjs';
import { validTwilioRequest, relayUrl, twiml, GOODBYE } from './twilio.mjs';

const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
]);

export function createApp(config, { interpret = createInterpreter(config) } = {}) {
  const sessions = new Set();
  const securityHeaders = {
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'Permissions-Policy': 'microphone=(), camera=(), geolocation=()'
  };
  const respond = (res, status, text, type = 'text/plain; charset=utf-8') => {
    res.writeHead(status, { ...securityHeaders, 'Content-Type': type }); res.end(text);
  };
  const localRequest = req => {
    const address = req.socket.remoteAddress;
    const port = server.address()?.port;
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)
      && hosts.includes(req.headers.host);
  };
  const server = http.createServer({ maxHeaderSize: 8192, requestTimeout: 10000, headersTimeout: 10000 }, async (req, res) => {
    try {
      const path = req.url;
      if (config.mode === 'offline' && !localRequest(req)) { respond(res, 403, 'Loopback only'); return; }
      if (path === '/healthz' && req.method === 'GET') { respond(res, 200, '{"ok":true}', 'application/json'); return; }
      if (config.mode === 'offline' && req.method === 'GET' && publicFiles.has(path)) {
        const [name, type] = publicFiles.get(path);
        respond(res, 200, await readFile(new URL('../public/' + name, import.meta.url)), type); return;
      }
      if (config.mode !== 'twilio' || !['/voice', '/voice/end'].includes(path)) { respond(res, 404, 'Not found'); return; }
      if (req.method !== 'POST') { respond(res, 405, 'Use form POST'); return; }
      if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') { respond(res, 415, 'Form body required'); return; }
      let body = '', size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) { respond(res, 413, 'Too large'); return; }
        body += chunk.toString('utf8');
      }
      const params = new URLSearchParams(body);
      if (!validTwilioRequest(req.headers, config.authToken, config.publicOrigin + path, params)) {
        respond(res, 403, 'Invalid signature'); return;
      }
      respond(res, 200, path === '/voice' ? twiml(config) : GOODBYE, 'text/xml; charset=utf-8');
    } catch { if (!res.headersSent) respond(res, 500, 'Request failed'); else res.end(); }
  });
  server.on('upgrade', (req, socket, head) => {
    const reject = status => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    if (req.url !== (config.mode === 'offline' ? '/rehearsal' : '/relay')) { reject('404 Not Found'); return; }
    if (config.mode === 'offline') {
      if (!localRequest(req) || (req.headers.origin && ![`http://${req.headers.host}`].includes(req.headers.origin))) {
        reject('403 Forbidden'); return;
      }
    } else if (!validTwilioRequest(req.headers, config.authToken, relayUrl(config))) {
      reject('403 Forbidden'); return;
    }
    if (sessions.size >= config.maxSessions) { reject('503 Service Unavailable'); return; }
    let session;
    const entry = { close: () => session?.dispose() };
    sessions.add(entry);
    const ws = acceptWebSocket(req, socket, head, {
      onMessage: raw => {
        let message;
        try { message = JSON.parse(raw); } catch { session?.finish('invalid-json'); return; }
        // Do not serialize this callback: interruptions must cancel pending work.
        void session?.handle(message).catch(() => session?.finish('session-error'));
      },
      onClose: () => { sessions.delete(entry); session?.dispose(); }
    });
    if (!ws) { sessions.delete(entry); return; }
    session = new RelaySession({ send: ws.send, close: ws.close, interpret,
      timeoutMs: config.llmTimeoutMs, idleMs: config.idleMs, maxMs: config.maxMs,
      playbackMode: config.mode === 'offline' ? 'text-only' : 'reported',
      playbackTimeoutMs: config.playbackTimeoutMs,
      // App-only diagnostics never go onto the real Twilio protocol.
      onState: config.mode === 'offline' ? state => ws.send({ type: 'rehearsal-state', state }) : undefined
    });
  });
  server.on('clientError', (_error, socket) => { socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); });
  return {
    server,
    sessions,
    listen: () => new Promise((resolveListen, rejectListen) => {
      server.once('error', rejectListen);
      server.listen(config.port, config.host, () => { server.off('error', rejectListen); resolveListen(server.address()); });
    }),
    close: async () => {
      for (const session of [...sessions]) session.close();
      await new Promise(done => server.close(done));
    }
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const config = loadConfig();
    const app = createApp(config);
    const address = await app.listen();
    console.log(`The Ninth Bell: ${config.mode} / ${config.provider} on http://${config.host}:${address.port}`);
    let stopping = false;
    const stop = async () => { if (!stopping) { stopping = true; await app.close(); } };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
  } catch (error) {
    // Only configuration errors written by this application are safe to display.
    console.error(error.code === 'EADDRINUSE' ? 'Port already in use.' : 'Startup failed. Check documented configuration and local port permissions.');
    process.exitCode = 1;
  }
}
