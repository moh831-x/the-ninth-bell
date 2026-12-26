import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { RelaySession } from '../src/session.mjs';
import { mockIntent } from '../src/story.mjs';

export const SETUP = { type: 'setup', sessionId: 'VX' + '0'.repeat(32), callSid: 'CA' + '0'.repeat(32), from: '+15555550100', to: '+15555550101' };
export const prompt = text => ({ type: 'prompt', voicePrompt: text, lang: 'en-US', last: true });
export const turnText = frames => frames.filter(f => f.type === 'text').map(f => f.token).join('');
export const tick = () => new Promise(resolve => setImmediate(resolve));

export function fixture(t, options = {}) {
  const frames = [];
  let closes = 0;
  const session = new RelaySession({ send: f => frames.push(f), close: () => closes++,
    interpret: async (text, state) => mockIntent(text, state), playbackMode:'text-only', ...options });
  t.after(() => session.dispose());
  return { session, frames, get closes() { return closes; },
    async start() { await session.handle(SETUP); frames.length = 0; await session.handle(prompt('yes')); frames.length = 0; },
    async turn(text) { frames.length = 0; await session.handle(prompt(text)); return turnText(frames); }
  };
}

export async function eventually(check, timeout = 1500) {
  const end = Date.now() + timeout;
  while (!check()) { if (Date.now() >= end) assert.fail('Condition timed out'); await delay(5); }
}

export async function connect(app) {
  const frames = [];
  const ws = new WebSocket(`ws://127.0.0.1:${app.server.address().port}/rehearsal`);
  let closed = false;
  ws.addEventListener('message', e => frames.push(JSON.parse(e.data)));
  ws.addEventListener('close', () => { closed = true; });
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
  const nextTalk = async (from, predicate = () => true) => {
    await eventually(() => frames.slice(from).some(f => f.type === 'text' && f.last && predicate(turnText(frames.slice(from)))));
    return turnText(frames.slice(from));
  };
  return { ws, frames, get closed() { return closed; },
    send: message => ws.send(JSON.stringify(message)),
    async setup() { const from = frames.length; ws.send(JSON.stringify(SETUP)); return nextTalk(from); },
    async turn(text) { const from = frames.length; ws.send(JSON.stringify(prompt(text))); return nextTalk(from); },
    nextTalk
  };
}

export function maskedFrame(text, { op = 1, final = true, masked = true } = {}) {
  const body = Buffer.isBuffer(text) ? Buffer.from(text) : Buffer.from(text);
  const prefix = Buffer.alloc(body.length < 126 ? 2 : 4);
  prefix[0] = (final ? 128 : 0) | op;
  prefix[1] = (masked ? 128 : 0) | (body.length < 126 ? body.length : 126);
  if (body.length >= 126) prefix.writeUInt16BE(body.length, 2);
  if (!masked) return Buffer.concat([prefix, body]);
  const mask = Buffer.from([1, 2, 3, 4]);
  for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4];
  return Buffer.concat([prefix, mask, body]);
}
