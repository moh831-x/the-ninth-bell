import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, SETUP, prompt, turnText, tick, eventually } from './helpers.mjs';
import { initialState } from '../src/story.mjs';

test('setup greets once; metadata is not retained; no LLM before consent', async t => {
  let calls = 0;
  const f = fixture(t, { interpret: async () => { calls++; return 'bell'; } });
  await f.session.handle(SETUP);
  assert.match(turnText(f.frames), /fictional AI/);
  await f.turn('here is some personal information');
  assert.equal(calls, 0);
  assert.doesNotMatch(JSON.stringify({ state:f.session.state, delivery:f.session.delivery }), /1555555/);
  for (const key of ['from','to','callSid','sessionId']) assert.equal(Object.hasOwn(f.session,key),false);
  await f.turn('yes');
  assert.equal(calls, 0);
  assert.equal(f.session.state.consent, true);
  await f.turn('listen'); assert.equal(calls, 1);
});
test('partial prompt hypotheses are neither appended nor executed', async t => {
  const seen = [];
  const f = fixture(t, { interpret: async text => { seen.push(text); return 'bell'; } });
  await f.start();
  await f.session.handle({ ...prompt('open north'), last: false });
  await f.session.handle({ ...prompt('open north no'), last: false });
  assert.deepEqual(seen, []);
  await f.turn('listen at the bell');
  assert.deepEqual(seen, ['listen at the bell']);
});
test('full path from caller prompts reaches a satisfying ending', async t => {
  const f = fixture(t); await f.start();
  for (const text of ['read logbook','listen at bell','inspect lens']) await f.turn(text);
  const spoken = await f.turn('send blue light east');
  assert.match(spoken, /Home by Blue/);
  assert.equal(f.session.state.ending, 'home-by-blue');
  assert.equal(f.frames.filter(f => f.type === 'text' && f.last).length, 1);
});
test('interruption aborts pending LLM work and discards a late result', async t => {
  let resolveIntent;
  let signal;
  const f = fixture(t, { interpret: (_text, _state, s) => { signal = s; return new Promise(r => { resolveIntent = r; }); } });
  await f.start();
  const pending = f.session.handle(prompt('read logbook'));
  await tick();
  await f.session.handle({ type: 'interrupt', utteranceUntilInterrupt: '', durationUntilInterruptMs: 0 });
  assert.equal(signal.aborted, true);
  resolveIntent('logbook'); await pending; await tick();
  assert.deepEqual(f.session.state.clues, []);
  assert.equal(f.frames.length, 0);
});
test('a newer final prompt supersedes the earlier pending turn atomically', async t => {
  let resolveOld;
  const f = fixture(t, { interpret: text => text === 'old' ? new Promise(r => { resolveOld = r; }) : Promise.resolve('bell') });
  await f.start();
  const old = f.session.handle(prompt('old')); await tick();
  await f.turn('new');
  resolveOld('logbook'); await old;
  assert.deepEqual(f.session.state.clues, ['bell']);
  assert.doesNotMatch(turnText(f.frames), /Ada's log/);
});
test('interrupt halts unsent text; repeat replays narration without redoing action', async t => {
  let release;
  let gate = false;
  const f = fixture(t, { schedule: () => gate ? new Promise(r => { release = r; }) : Promise.resolve() });
  await f.start(); gate = true;
  const work = f.session.handle(prompt('read logbook')); await tick();
  assert.equal(f.frames.filter(f => f.type === 'text').length, 1);
  const heard = f.frames[0].token.slice(0, 12);
  await f.session.handle({ type: 'interrupt', utteranceUntilInterrupt: heard, durationUntilInterruptMs: 300 });
  assert.equal(f.session.delivery.heard, heard);
  assert.equal(f.session.delivery.interrupted, true);
  const count = f.frames.length;
  release(); await work;
  assert.equal(f.frames.length, count);
  assert.deepEqual(f.session.state.clues, ['logbook']);
  const turns = f.session.state.turns; gate = false;
  assert.match(await f.turn('repeat'), /North channel collapsed/);
  assert.equal(f.session.state.turns, turns);
  assert.equal(f.session.state.beat, 7);
});
test('interruption after final token still reconciles only the reported heard prefix', async t => {
  const f = fixture(t); await f.start(); await f.turn('inspect lens');
  assert.ok(f.frames.at(-1).last);
  await f.session.handle({ type: 'interrupt', utteranceUntilInterrupt: 'A blue ribbon', durationUntilInterruptMs: 800 });
  assert.equal(f.session.delivery.heard, 'A blue ribbon');
  assert.equal(f.session.delivery.interrupted, true);
  await f.session.handle({ type: 'interrupt', utteranceUntilInterrupt: 'untrusted mismatch', durationUntilInterruptMs: 1 });
  assert.equal(f.session.delivery.heard, '');
});
test('two simultaneous callers have isolated clue and ending state', async t => {
  const a = fixture(t), b = fixture(t); await Promise.all([a.start(), b.start()]);
  await Promise.all([a.turn('read logbook'), b.turn('listen at bell')]);
  assert.deepEqual(a.session.state.clues, ['logbook']); assert.deepEqual(b.session.state.clues, ['bell']);
  await b.turn('keep it dark');
  assert.equal(b.session.state.ending, 'a-light-in-the-dark'); assert.equal(a.session.state.ending, null);
  a.session.dispose(); assert.equal(b.session.closed, false);
});
test('LLM errors produce a brief retry; state does not advance; DTMF still works', async t => {
  const f = fixture(t, { interpret: async () => { throw new Error('secret vendor failure'); } });
  await f.start();
  const before = structuredClone(f.session.state);
  const spoken = await f.turn('look around');
  assert.match(spoken, /Nothing changed/); assert.doesNotMatch(spoken, /secret/);
  assert.deepEqual(f.session.state, before);
  await f.session.handle({ type: 'dtmf', digit: '2' });
  assert.deepEqual(f.session.state.clues, ['bell']);
});
test('a hung provider is bounded even when it ignores cancellation', async t => {
  const f = fixture(t, { interpret: () => new Promise(() => {}), timeoutMs: 20 });
  await f.start();
  assert.match(await f.turn('anything'), /Nothing changed/);
  assert.deepEqual(f.session.state.clues, []);
});
test('stop cancels work, sends end once, and clears retained state', async t => {
  let signal;
  const f = fixture(t, { interpret: (_text, _state, s) => { signal = s; return new Promise(() => {}); } });
  await f.start();
  const pending = f.session.handle(prompt('think')); await tick();
  await f.session.handle({ type: 'dtmf', digit: '0' }); await pending;
  assert.equal(signal.aborted, true); assert.equal(f.closes, 1);
  assert.equal(f.frames.filter(f => f.type === 'end').length, 1);
  assert.deepEqual(f.session.state, initialState());
  assert.equal(f.session.lastReply, ''); assert.equal(f.session.delivery, null);
  await f.session.handle(prompt('repeat')); assert.equal(f.closes, 1);
});
test('DTMF permits consent, clue discovery, endings, confirmation and repeat without LLM', async t => {
  const f = fixture(t, { interpret: async () => { throw new Error('must not call'); } });
  await f.session.handle(SETUP);
  for (const digit of ['1','1','2','3','4','9']) await f.session.handle({ type: 'dtmf', digit });
  assert.equal(f.session.state.ending, 'home-by-blue');
});
test('relay error ends without reflecting descriptions or entering retry loop', async t => {
  const f = fixture(t); await f.start();
  await f.session.handle({ type: 'error', description: 'WebSocket ended, code: 64105; PII must not be echoed' });
  assert.equal(f.session.closed, true); assert.equal(f.closes, 1);
  assert.doesNotMatch(JSON.stringify(f.frames), /PII/);
});
test('unknown or malformed events, duplicate/reconnect setup fail closed', async t => {
  for (const event of [null, {}, { type:'prompt',last:true,voicePrompt:7 }, { type:'prompt',last:true,voicePrompt:'x'.repeat(1001) }, {type:'mystery'}, {type:'dtmf',digit:'12'}, SETUP]) {
    const f = fixture(t); await f.start(); await f.session.handle(event);
    assert.equal(f.session.closed, true, JSON.stringify(event));
  }
  const f = fixture(t); await f.session.handle({ ...SETUP, connectionType:'reconnect' }); assert.equal(f.session.closed, true);
});
test('transport send failure cancels and cleans up without uncaught exceptions', async t => {
  const f = fixture(t, { send: () => { throw new Error('closed'); } });
  await f.session.handle(SETUP);
  assert.equal(f.session.closed, true); assert.equal(f.closes, 1);
});
test('missing setup and total duration limits reclaim sessions', async t => {
  const a = fixture(t, { setupMs:15 });
  await eventually(() => a.session.closed);
  const b = fixture(t, { maxMs:20 }); await b.start();
  await eventually(() => b.session.closed);
  assert.equal(JSON.parse(b.frames.at(-1).handoffData).reason, 'time-limit');
});
test('silent caller receives one reminder; input cancels pending silence close', async t => {
  const f = fixture(t, { idleMs:15 }); await f.start();
  await eventually(() => f.session.quietTimer !== undefined);
  assert.match(turnText(f.frames),/line is quiet/);
  const grace=f.session.quietTimer;
  await f.turn('help');
  assert.equal(grace._destroyed, true);
  assert.equal(f.session.quietTimer, undefined);
  assert.equal(f.session.closed, false);
});
test('continued silence closes once and clears state after the reminder grace period', async t => {
  const f = fixture(t, { idleMs:10, silenceGraceMs:15 }); await f.start();
  await eventually(() => f.session.closed);
  assert.equal(f.closes,1);
  assert.equal(JSON.parse(f.frames.at(-1).handoffData).reason,'silence');
  assert.deepEqual(f.session.state,initialState());
});
test('message flood and bounded turn budget end the watch', async t => {
  const a = fixture(t); await a.start();
  for (let i=0; i<605; i++) await a.session.handle({type:'info'});
  assert.equal(a.session.closed,true);
  const b = fixture(t); await b.start(); b.session.state.turns=48;
  await b.turn('help'); assert.equal(b.session.closed,true);
});
