import { createHash } from 'node:crypto';
import { TextDecoder } from 'node:util';

const MAX_MESSAGE = 16384;
const decoder = new TextDecoder('utf-8', { fatal: true });

export function serverFrame(opcode, payload) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const header = Buffer.alloc(body.length < 126 ? 2 : 4);
  header[0] = 0x80 | opcode;
  header[1] = body.length < 126 ? body.length : 126;
  if (body.length >= 126) header.writeUInt16BE(body.length, 2);
  return Buffer.concat([header, body]);
}

// Small, bounded RFC6455 text server, because this project installs no packages.
// Supports masked client frames, fragmentation, ping/pong, and close. No compression.
export function acceptWebSocket(req, socket, head, { onMessage, onClose }) {
  const key = req.headers['sec-websocket-key'];
  if (req.method !== 'GET' || req.headers.upgrade?.toLowerCase() !== 'websocket'
    || !req.headers.connection?.toLowerCase().split(/\s*,\s*/).includes('upgrade')
    || req.headers['sec-websocket-version'] !== '13'
    || typeof key !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(key)) {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    onClose(); return null;
  }
  const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  let buffer = Buffer.alloc(0);
  let fragments = [];
  let fragmentBytes = 0;
  let fragmented = false;
  let closed = false;
  let closeNotified = false;
  const notifyClose = () => { if (!closeNotified) { closeNotified = true; onClose(); } };
  const write = (op, data) => {
    if (closed || socket.destroyed) throw new Error('Socket closed');
    if (socket.writableLength > 65536) { socket.destroy(); throw new Error('Backpressure limit'); }
    socket.write(serverFrame(op, data));
  };
  const close = (code = 1000) => {
    if (closed) return;
    const payload = Buffer.alloc(2); payload.writeUInt16BE(code);
    try { write(8, payload); } catch { /* Already closed. */ }
    closed = true;
    socket.end();
    // Ensure peers that never complete a close cannot retain resources forever.
    const timer = setTimeout(() => socket.destroy(), 1000).unref();
    socket.once('close', () => clearTimeout(timer));
    notifyClose();
  };
  const consume = chunk => {
    if (closed) return;
    // Individual chunks from net are bounded separately from assembled messages.
    if (buffer.length + chunk.length > 131072) { close(1009); return; }
    buffer = Buffer.concat([buffer, chunk]);
    while (!closed && buffer.length >= 2) {
      const first = buffer[0], second = buffer[1];
      const final = Boolean(first & 0x80), op = first & 15;
      let length = second & 127, offset = 2;
      if ((first & 0x70) || !(second & 0x80) || ![0, 1, 8, 9, 10].includes(op)) { close(1002); return; }
      if (length === 127) { close(1009); return; }
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2); offset = 4;
        if (length < 126) { close(1002); return; }
      }
      if (op >= 8 && (!final || length > 125)) { close(1002); return; }
      if (length + (op < 8 ? fragmentBytes : 0) > MAX_MESSAGE) { close(1009); return; }
      if (buffer.length < offset + 4 + length) return;
      const mask = buffer.subarray(offset, offset + 4);
      offset += 4;
      const payload = Buffer.from(buffer.subarray(offset, offset + length));
      for (let i = 0; i < length; i++) payload[i] ^= mask[i % 4];
      buffer = buffer.subarray(offset + length);
      if (op === 8) {
        if (length === 1) { close(1002); return; }
        if (length >= 2) {
          const code = payload.readUInt16BE(0);
          if (!((code >= 1000 && code <= 1014 && ![1004, 1005, 1006].includes(code)) || (code >= 3000 && code <= 4999))) { close(1002); return; }
          try { decoder.decode(payload.subarray(2)); } catch { close(1007); return; }
        }
        close(); return;
      }
      if (op === 9) { try { write(10, payload); } catch { close(); } continue; }
      if (op === 10) continue;
      if ((op === 0 && !fragmented) || (op === 1 && fragmented)) { close(1002); return; }
      fragments.push(payload); fragmentBytes += payload.length;
      if (!final) { fragmented = true; continue; }
      let text;
      try { text = decoder.decode(Buffer.concat(fragments)); } catch { close(1007); return; }
      fragments = []; fragmentBytes = 0; fragmented = false;
      try { onMessage(text); } catch { close(1011); return; }
    }
  };
  socket.on('data', consume);
  // Upgraded sockets can remain half-open after the peer sends TCP FIN.
  // Treat that as a disconnect too, so abandoned calls release state immediately.
  socket.on('end', () => close());
  socket.on('error', () => { closed = true; notifyClose(); });
  socket.on('close', () => { closed = true; fragments = []; buffer = Buffer.alloc(0); notifyClose(); });
  // Defer bytes already read with the handshake until the caller attaches session.
  if (head.length) queueMicrotask(() => consume(head));
  return { send: object => write(1, JSON.stringify(object)), close };
}
