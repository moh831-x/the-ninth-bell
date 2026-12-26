import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { fixture, prompt, tick, eventually, turnText } from './helpers.mjs';

// Synthetic adapter contract, NOT captured Twilio traffic. Official docs name
// speaker-events/agentSpeaking but do not fully specify this on/off envelope.
const agent = value => ({type:'info',name:'agentSpeaking',value});
const started = () => ({...prompt(''),last:false,turnState:'start'});
async function played(f) { await f.session.handle(agent('on')); await f.session.handle(agent('off')); }

test('reported playback does not start silence timing while tokens are queued or the agent is speaking',async t=>{
  const f=fixture(t,{playbackMode:'reported',idleMs:15,playbackTimeoutMs:1000});await f.start();
  assert.equal(f.session.idleTimer,undefined);
  await delay(25);
  assert.equal(f.frames.length,0);
  await f.session.handle(agent('on'));
  await delay(25);
  assert.equal(f.session.idleTimer,undefined);assert.equal(f.frames.length,0);
  await f.session.handle(agent('off'));
  await eventually(()=>turnText(f.frames).includes('line is quiet'));
  assert.equal(f.session.closed,false);
});

test('silence grace starts only after reminder playback is confirmed, and caller input cancels it',async t=>{
  const f=fixture(t,{playbackMode:'reported',idleMs:10,silenceGraceMs:15,playbackTimeoutMs:1000});await f.start();
  await played(f);
  await eventually(()=>turnText(f.frames).includes('line is quiet'));
  await eventually(()=>f.session.playback?.kind==='reminder' && f.session.playback.queued);
  assert.equal(f.session.quietTimer,undefined);
  await delay(25);assert.equal(f.session.closed,false);
  await played(f);assert.ok(f.session.quietTimer);
  const grace=f.session.quietTimer;
  await f.session.handle(started());
  assert.equal(f.session.quietTimer,undefined);assert.equal(grace._destroyed,true);
  await delay(25);assert.equal(f.session.closed,false);
});

test('confirmed reminder playback followed by silence ends once and clears state',async t=>{
  const f=fixture(t,{playbackMode:'reported',idleMs:10,silenceGraceMs:15,playbackTimeoutMs:1000});await f.start();await played(f);
  await eventually(()=>turnText(f.frames).includes('line is quiet'));
  await eventually(()=>f.session.playback?.kind==='reminder' && f.session.playback.queued);
  await played(f);await eventually(()=>f.session.closed);
  assert.equal(f.closes,1);assert.equal(JSON.parse(f.frames.at(-1).handoffData).reason,'silence');
  assert.equal(f.session.playback,null);assert.equal(f.session.playbackTimer,undefined);
});

test('unpaired, unknown or malformed speaker notifications never confirm playback',async t=>{
  const f=fixture(t,{playbackMode:'reported',idleMs:5,playbackTimeoutMs:1000});await f.start();
  for(const value of ['off','finished',false,{state:'off'},null])await f.session.handle(agent(value));
  await f.session.handle({type:'info',name:'tokensPlayed',value:'unverified'});
  assert.equal(f.session.idleTimer,undefined);assert.ok(f.session.playback);
  await played(f);assert.ok(f.session.idleTimer);
});

test('missing playback confirmation uses a resource watchdog, never an early silence timer',async t=>{
  const f=fixture(t,{playbackMode:'reported',idleMs:5,playbackTimeoutMs:20});await f.start();
  assert.equal(f.session.idleTimer,undefined);
  await eventually(()=>f.session.closed);
  assert.equal(JSON.parse(f.frames.at(-1).handoffData).reason,'playback-unconfirmed');
  assert.doesNotMatch(turnText(f.frames),/line is quiet/);
});

test('a stop event from a prior playback cannot finish a new unstarted reply',async t=>{
  const f=fixture(t,{playbackMode:'reported'});await f.start();await f.session.handle(agent('on'));
  await f.turn('listen at bell');
  await f.session.handle(agent('off'));
  assert.equal(f.session.idleTimer,undefined);assert.ok(f.session.playback);
  await played(f);assert.ok(f.session.idleTimer);
  const timer=f.session.idleTimer;
  await f.session.handle(agent('off'));
  assert.equal(f.session.idleTimer,timer);
});

test('playback-end notification before final queued token cannot start silence timing',async t=>{
  let release;let gate=false;
  const f=fixture(t,{playbackMode:'reported',schedule:()=>gate?new Promise(r=>{release=r;}):Promise.resolve()});await f.start();
  gate=true;const work=f.session.handle(prompt('listen at bell'));await tick();
  await played(f);assert.equal(f.session.idleTimer,undefined);
  await f.session.handle(started());release();await work;
  assert.equal(f.session.idleTimer,undefined);
});

test('documented speech-start partial aborts inference without executing hypotheses, then final input executes once',async t=>{
  let resolveOld;let oldSignal;const seen=[];
  const f=fixture(t,{interpret:(text,_state,signal)=>{
    seen.push(text);
    if(text==='old choice'){oldSignal=signal;return new Promise(r=>{resolveOld=r;});}
    return Promise.resolve('bell');
  }});await f.start();
  const old=f.session.handle(prompt('old choice'));await tick();
  await f.session.handle(started());
  const generation=f.session.generation;
  await f.session.handle({...prompt('do not open north'),last:false,turnState:'interim'});
  assert.equal(f.session.generation,generation);assert.equal(oldSignal.aborted,true);
  assert.deepEqual(f.session.state.clues,[]);
  await f.session.handle({...prompt('listen at bell'),turnState:'end'});
  resolveOld('logbook');await old;
  assert.deepEqual(seen,['old choice','listen at bell']);assert.deepEqual(f.session.state.clues,['bell']);
});

test('caller speech start cancels the quiet timer even when TTS is not playing',async t=>{
  const f=fixture(t,{idleMs:15});await f.start();const timer=f.session.idleTimer;
  await f.session.handle(started());assert.equal(timer._destroyed,true);assert.equal(f.session.idleTimer,undefined);
  await delay(25);assert.doesNotMatch(turnText(f.frames),/line is quiet/);
  assert.deepEqual(f.session.state.clues,[]);
});

test('documented nonfatal relay errors preserve state, emit no retry loop, and allow keypad recovery',async t=>{
  const descriptions=[
    'Invalid message received, code: 64107, type: text, error: Invalid field',
    'TTS provider service error, code: 64111',
    'TTS conversion error, code: 64112',
    'Invalid message received, code: 64101, type: text, error: invalid interruptible value',
    'Rejected config update: invalid setting'
  ];
  for(const description of descriptions){
    const f=fixture(t);await f.start();await f.turn('read logbook');const before=structuredClone(f.session.state);f.frames.length=0;
    await f.session.handle({type:'error',description:description+' [private vendor text]'});
    assert.equal(f.session.closed,false);assert.deepEqual(f.session.state,before);assert.deepEqual(f.frames,[]);
    await f.session.handle({type:'dtmf',digit:'2'});assert.deepEqual(f.session.state.clues,['logbook','bell']);assert.equal(f.session.relayErrors,0);
    assert.doesNotMatch(JSON.stringify({frames:f.frames,delivery:f.session.delivery}),/private vendor text/);
  }
});

test('repeated nonfatal errors are bounded and successful caller input resets the budget',async t=>{
  const f=fixture(t);await f.start();const error={type:'error',description:'Invalid message received, code: 64107, type: text, error: bad token'};
  await f.session.handle(error);await f.session.handle(error);assert.equal(f.session.closed,false);
  await f.session.handle({type:'dtmf',digit:'1'});assert.equal(f.session.relayErrors,0);
  f.frames.length=0;
  await f.session.handle(error);await f.session.handle(error);await f.session.handle(error);
  assert.equal(f.session.closed,true);assert.equal(f.closes,1);
  assert.equal(f.frames.length,1);assert.equal(JSON.parse(f.frames[0].handoffData).reason,'relay-error-limit');
});

test('fatal, conditional and unknown coded relay errors still end safely',async t=>{
  for(const code of [64101,64105,64106,64114,64999]){
    const f=fixture(t);await f.start();await f.session.handle({type:'error',description:`Provider error, code: ${code}; private payload`});
    assert.equal(f.session.closed,true);assert.doesNotMatch(JSON.stringify(f.frames),/private payload/);
  }
});

test('a recoverable error after confirmed text delivery does not disable later silence handling',async t=>{
  const f=fixture(t,{idleMs:10});await f.start();
  await f.session.handle({type:'error',description:'Rejected language update'});
  await eventually(()=>turnText(f.frames).includes('line is quiet'));
  assert.equal(f.session.closed,false);
});

test('playback and speech-start cancellation are isolated across concurrent sessions',async t=>{
  const a=fixture(t,{playbackMode:'reported'}),b=fixture(t,{playbackMode:'reported'});await Promise.all([a.start(),b.start()]);
  await played(a);await b.session.handle(started());
  assert.ok(a.session.idleTimer);assert.equal(b.session.idleTimer,undefined);
  assert.equal(a.session.callerSpeaking,false);assert.equal(b.session.callerSpeaking,true);
});
