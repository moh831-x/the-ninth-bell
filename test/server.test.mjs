import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/server.mjs';
import { loadConfig } from '../src/config.mjs';
import { twilioSignature } from '../src/twilio.mjs';
import { connect, eventually, maskedFrame, SETUP } from './helpers.mjs';

async function appFor(t, env={}, options={}) {
  const config=loadConfig({APP_PORT:'0',...env});
  const app=createApp(config,options);await app.listen();t.after(()=>app.close());return app;
}
const base=app=>`http://127.0.0.1:${app.server.address().port}`;
const liveEnv={APP_MODE:'twilio',LLM_PROVIDER:'openai',OPENAI_API_KEY:'test-only-placeholder',TWILIO_AUTH_TOKEN:'test-only-token',PUBLIC_ORIGIN:'https://keeper.example'};
function upgrade(app,path,headers={}) {
  return new Promise((resolve,reject)=>{
    const req=http.request(base(app)+path,{headers:{Connection:'Upgrade',Upgrade:'websocket','Sec-WebSocket-Version':'13','Sec-WebSocket-Key':'dGhlIHNhbXBsZSBub25jZQ==',...headers}});
    req.on('upgrade',(res,socket,head)=>resolve({status:res.statusCode,socket,head}));
    req.on('response',res=>{res.resume();resolve({status:res.statusCode});});req.on('error',reject);req.end();
  });
}

test('offline serves rehearsal and health, never live TwiML or arbitrary project files',async t=>{
  const app=await appFor(t);
  for(const path of ['/','/style.css','/app.js','/healthz']){
    const response=await fetch(base(app)+path);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  }
  for(const path of ['/voice','/.env','/src/server.mjs','/.git/config'])assert.equal((await fetch(base(app)+path)).status,404);
  const response=await fetch(base(app));assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.match(response.headers.get('permissions-policy'),/microphone=\(\)/);
});
test('real local HTTP/WebSocket roundtrip completes the entire mystery',async t=>{
  const app=await appFor(t);const client=await connect(app);t.after(()=>client.ws.close());
  assert.match(await client.setup(),/fictional AI/);assert.match(await client.turn('yes'),/Mara Vale/);
  for(const action of ['read logbook','listen at bell','inspect lens'])await client.turn(action);
  assert.match(await client.turn('send blue light east'),/both come home/);
  assert.equal(client.frames.filter(f=>f.type==='rehearsal-state').at(-1).state.ending,'home-by-blue');
  client.send({type:'dtmf',digit:'0'});await eventually(()=>client.closed);await eventually(()=>app.sessions.size===0);
});
test('local concurrent sockets isolate state and interruption cannot cancel another caller',async t=>{
  const app=await appFor(t);const a=await connect(app),b=await connect(app);t.after(()=>{a.ws.close();b.ws.close();});
  await Promise.all([a.setup(),b.setup()]);await Promise.all([a.turn('yes'),b.turn('yes')]);
  await Promise.all([a.turn('read logbook'),b.turn('listen at bell')]);
  a.send({type:'interrupt',utteranceUntilInterrupt:'',durationUntilInterruptMs:0});
  assert.match(await b.turn('keep it dark'),/kettle/);
  assert.deepEqual(a.frames.filter(f=>f.type==='rehearsal-state').at(-1).state.clues,['logbook']);
  assert.equal(b.frames.filter(f=>f.type==='rehearsal-state').at(-1).state.ending,'a-light-in-the-dark');
});
test('session cap rejects excess sockets and recovers capacity after disconnect',async t=>{
  const app=await appFor(t,{MAX_SESSIONS:'1'});const a=await connect(app);t.after(()=>a.ws.close());
  assert.equal((await upgrade(app,'/rehearsal')).status,503);
  a.ws.close();await eventually(()=>app.sessions.size===0);
  const b=await connect(app);b.ws.close();
});
test('offline rejects foreign Origin, forged Host, and wrong upgrade path',async t=>{
  const app=await appFor(t);
  assert.equal((await upgrade(app,'/rehearsal',{Origin:'https://foreign.example'})).status,403);
  assert.equal((await upgrade(app,'/rehearsal',{Host:'foreign.example'})).status,403);
  assert.equal((await upgrade(app,'/relay')).status,404);
  const response=await new Promise((resolve,reject)=>{const req=http.get(base(app),{headers:{Host:'foreign.example'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);});
  assert.equal(response,403);
});
test('Twilio HTTP endpoints require signatures, return TwiML and authenticate the end callback',async t=>{
  const app=await appFor(t,liveEnv,{interpret:async()=>{throw new Error('No external requests');}});
  const params=new URLSearchParams({CallSid:SETUP.callSid,From:'+15555550100'});
  for(const path of ['/voice','/voice/end']){
    const unsigned=await fetch(base(app)+path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:params});assert.equal(unsigned.status,403);
    const signature=twilioSignature(liveEnv.TWILIO_AUTH_TOKEN,liveEnv.PUBLIC_ORIGIN+path,params);
    const response=await fetch(base(app)+path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Twilio-Signature':signature},body:params});
    assert.equal(response.status,200);const xml=await response.text();
    assert.match(xml,path==='/voice'?/wss:\/\/keeper.example\/relay/:/<Hangup/);
    const tampered=await fetch(base(app)+path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Twilio-Signature':signature},body:params+'&Extra=changed'});assert.equal(tampered.status,403);
  }
  assert.equal((await fetch(base(app)+'/')).status,404);
  assert.equal((await fetch(base(app)+'/voice')).status,405);
  assert.equal((await fetch(base(app)+'/voice',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,415);
});
test('signed relay handshake works locally; raw protocol exposes no rehearsal diagnostics',async t=>{
  const app=await appFor(t,liveEnv,{interpret:async()=> 'bell'});
  assert.equal((await upgrade(app,'/relay')).status,403);
  const signature=twilioSignature(liveEnv.TWILIO_AUTH_TOKEN,'wss://keeper.example/relay');
  const connection=await upgrade(app,'/relay',{'X-Twilio-Signature':signature});assert.equal(connection.status,101);
  const chunks=[];connection.socket.on('data',chunk=>chunks.push(chunk));
  t.after(()=>connection.socket.destroy());
  connection.socket.write(maskedFrame(JSON.stringify(SETUP)));
  await eventually(()=>Buffer.concat(chunks).toString().includes('fictional AI'));
  assert.doesNotMatch(Buffer.concat(chunks).toString(),/rehearsal-state|1555555/);
  connection.socket.destroy();await eventually(()=>app.sessions.size===0);
});
test('invalid JSON and malformed upgrades release session capacity',async t=>{
  const app=await appFor(t);
  assert.equal((await upgrade(app,'/rehearsal',{'Sec-WebSocket-Key':'invalid'})).status,400);
  assert.equal(app.sessions.size,0);
  const client=await connect(app);client.ws.send('{broken');await eventually(()=>client.closed);await eventually(()=>app.sessions.size===0);
});
test('large form body is rejected without retaining or reflecting it',async t=>{
  const app=await appFor(t,liveEnv,{interpret:async()=> 'help'});
  const response=await fetch(base(app)+'/voice',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'x='.padEnd(17000,'a')});
  assert.equal(response.status,413);assert.equal(await response.text(),'Too large');
});
test('phone routes reject unsupported shared-key signing on HTTP and WebSocket, even with an otherwise valid signature',async t=>{
  const app=await appFor(t,liveEnv,{interpret:async()=> 'help'});
  const settings='key=test-key-id,algorithm=HMAC_SHA256';
  const params=new URLSearchParams({CallSid:SETUP.callSid});
  for(const path of ['/voice','/voice/end']){
    const response=await fetch(base(app)+path,{method:'POST',headers:{
      'Content-Type':'application/x-www-form-urlencoded',
      'X-Twilio-Signature':twilioSignature(liveEnv.TWILIO_AUTH_TOKEN,liveEnv.PUBLIC_ORIGIN+path,params),
      'X-Twilio-Webhooks-Signature-Settings':settings
    },body:params});
    assert.equal(response.status,403);
  }
  assert.equal((await upgrade(app,'/relay',{
    'X-Twilio-Signature':twilioSignature(liveEnv.TWILIO_AUTH_TOKEN,'wss://keeper.example/relay'),
    'X-Twilio-Webhooks-Signature-Settings':settings
  })).status,403);
  assert.equal(app.sessions.size,0);
});
