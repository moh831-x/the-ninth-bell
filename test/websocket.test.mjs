import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { acceptWebSocket } from '../src/websocket.mjs';
import { maskedFrame, tick } from './helpers.mjs';

function transport(overrides={}, head=Buffer.alloc(0)) {
  const messages=[], writes=[];
  const socket=new EventEmitter(); socket.writableLength=0; socket.destroyed=false;
  socket.write=data=>writes.push(data);
  socket.end=data=>{if(data)writes.push(data);};
  socket.destroy=()=>{socket.destroyed=true;socket.emit('close');};
  let closes=0;
  const ws=acceptWebSocket({method:'GET',headers:{upgrade:'websocket',connection:'Upgrade','sec-websocket-version':'13','sec-websocket-key':'dGhlIHNhbXBsZSBub25jZQ==',...overrides}},socket,head,{onMessage:m=>messages.push(m),onClose:()=>closes++});
  return {messages,writes,socket,ws,get closes(){return closes;},code(){return writes.at(-1).readUInt16BE(2);}};
}
test('RFC6455 handshake matches its standard acceptance vector',()=>{
  const t=transport(); assert.match(t.writes[0],/s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/); t.ws.close();
});
test('text frames survive TCP splitting and multiple frames in one packet',()=>{
  const t=transport();
  const frame=maskedFrame('hello'); t.socket.emit('data',frame.subarray(0,3)); t.socket.emit('data',frame.subarray(3));
  t.socket.emit('data',Buffer.concat([maskedFrame('a'),maskedFrame('b')]));
  assert.deepEqual(t.messages,['hello','a','b']); t.ws.close();
});
test('fragmented UTF-8 messages allow interleaved ping and generate pong',()=>{
  const t=transport();
  const bytes=Buffer.from('the storm 🌊');
  t.socket.emit('data',maskedFrame(bytes.subarray(0,11),{final:false}));
  t.socket.emit('data',maskedFrame('ping',{op:9}));
  assert.equal(t.writes.at(-1)[0],0x8a);
  t.socket.emit('data',maskedFrame(bytes.subarray(11),{op:0}));
  assert.deepEqual(t.messages,['the storm 🌊']);t.ws.close();
});
test('bytes following upgrade are processed after handler attachment',async()=>{
  const t=transport({},maskedFrame('early')); await tick(); assert.deepEqual(t.messages,['early']);t.ws.close();
});
test('invalid handshake rejects and releases capacity',()=>{
  for(const headers of [{'sec-websocket-version':'12'},{'sec-websocket-key':'bad'},{connection:'close'}]) {
    const t=transport(headers); assert.equal(t.ws,null);assert.equal(t.closes,1);assert.match(t.writes[0],/400/);
  }
});
test('unmasked, binary, invalid continuation and reserved bits fail closed',()=>{
  const reserved=maskedFrame('x');reserved[0]|=64;
  for(const frame of [maskedFrame('x',{masked:false}),maskedFrame('x',{op:2}),maskedFrame('x',{op:0}),reserved]) {
    const t=transport();t.socket.emit('data',frame);assert.equal(t.code(),1002);assert.equal(t.closes,1);
  }
});
test('invalid UTF-8 and oversized messages are rejected before JSON parsing',()=>{
  const a=transport();a.socket.emit('data',maskedFrame(Buffer.from([0xff])));assert.equal(a.code(),1007);
  const b=transport();b.socket.emit('data',maskedFrame('x'.repeat(16385)));assert.equal(b.code(),1009);
});
test('oversized fragmented messages and invalid close payloads are rejected',()=>{
  const a=transport();a.socket.emit('data',maskedFrame('x'.repeat(10000),{final:false}));a.socket.emit('data',maskedFrame('x'.repeat(7000),{op:0}));assert.equal(a.code(),1009);
  const b=transport();b.socket.emit('data',maskedFrame('x',{op:8}));assert.equal(b.code(),1002);
});
test('outbound backpressure is bounded and transport closure notifies once',()=>{
  const t=transport();t.socket.writableLength=65537;assert.throws(()=>t.ws.send({type:'text',token:'x'}));assert.equal(t.closes,1);
  t.socket.emit('close');assert.equal(t.closes,1);
});
test('TCP FIN closes a half-open upgraded socket and releases state immediately',()=>{
  const t=transport();t.socket.emit('end');assert.equal(t.closes,1);assert.equal(t.code(),1000);
});
