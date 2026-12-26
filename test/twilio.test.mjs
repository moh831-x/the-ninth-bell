import test from 'node:test';
import assert from 'node:assert/strict';
import { twilioSignature, validSignature, validTwilioRequest, twiml, relayUrl } from '../src/twilio.mjs';
import { loadConfig } from '../src/config.mjs';

// Published Twilio security documentation fixture; these are public example values.
// https://www.twilio.com/docs/usage/security
const url='https://example.com/myapp.php?foo=1&bar=2';
const params=new URLSearchParams({Digits:'1234',To:'+18005551212',From:'+14158675310',Caller:'+14158675310',CallSid:'CA1234567890ABCDE'});
test('signature matches the official Twilio known-answer example',()=>{
  assert.equal(twilioSignature('12345',url,params),'L/OH5YylLD5NRKLltdqwSvS0BnU=');
  assert.equal(validSignature('L/OH5YylLD5NRKLltdqwSvS0BnU=','12345',url,params),true);
});
test('signature rejects changed URL, form, token, malformed or missing header',()=>{
  const sig=twilioSignature('12345',url,params);
  for(const altered of [url+'/',url.replace('https:','http:'),url.replace('foo=1','foo=2')]) assert.equal(validSignature(sig,'12345',altered,params),false);
  assert.equal(validSignature(sig,'wrong',url,params),false);
  assert.equal(validSignature(sig,'12345',url,new URLSearchParams()),false);
  for(const value of [undefined,'', 'garbage', ['bad']]) assert.equal(validSignature(value,'12345',url,params),false);
});
test('WebSocket signature uses the exact WSS URL and no form parameters',()=>{
  const ws='wss://example.com/relay';
  const signature=twilioSignature('test-only',ws);
  assert.equal(validSignature(signature,'test-only',ws),true);
  assert.equal(validSignature(signature,'test-only',ws.replace('wss:','https:')),false);
});
test('TwiML requests documented speech-start metadata and playback events while retaining interruption settings',()=>{
  const config={publicOrigin:'https://example.com'};
  const xml=twiml(config);
  assert.equal(relayUrl(config),'wss://example.com/relay');
  for(const attribute of ['interruptible="any"','reportInputDuringAgentSpeech="any"','dtmfDetection="true"','partialPrompts="true"','includeInPrompt="turn-state"','events="speaker-events"','preemptible="false"','applicationReconnect="false"','ttsProvider="Google"','transcriptionProvider="Deepgram"']) assert.ok(xml.includes(attribute));
  assert.match(xml, /<Connect action="https:\/\/example.com\/voice\/end" method="POST"><ConversationRelay/);
  assert.doesNotMatch(xml, /<Record|<Stream|welcomeGreeting/);
});
test('configuration is offline and loopback by default; public settings require existing secrets and OpenAI',()=>{
  const defaults=loadConfig({});
  assert.equal(defaults.mode,'offline'); assert.equal(defaults.host,'127.0.0.1'); assert.equal(defaults.provider,'mock');
  assert.equal(defaults.model,'gpt-6-luna');assert.equal(defaults.reasoningEffort,'none');
  for(const env of [{APP_MODE:'bad'},{LLM_PROVIDER:'bad'},{APP_HOST:'0.0.0.0'},{LLM_PROVIDER:'openai'},{APP_MODE:'twilio'},{APP_PORT:'-1'},{LLM_TIMEOUT_MS:'no'},{MAX_SESSIONS:'0'}]) assert.throws(()=>loadConfig(env));
  const live={APP_MODE:'twilio',LLM_PROVIDER:'openai',OPENAI_API_KEY:'test-only',TWILIO_AUTH_TOKEN:'test-only',PUBLIC_ORIGIN:'https://example.com'};
  assert.equal(loadConfig(live).mode,'twilio');
  for(const origin of ['http://example.com','https://example.com/','https://example.com/path','https://user:pass@example.com','https://example.com?x=1']) assert.throws(()=>loadConfig({...live,PUBLIC_ORIGIN:origin}));
});
test('model/reasoning configuration remains explicit and validates unsupported settings',()=>{
  assert.equal(loadConfig({LLM_MODEL:'operator-selected-model',LLM_REASONING_EFFORT:''}).model,'operator-selected-model');
  assert.equal(loadConfig({LLM_REASONING_EFFORT:''}).reasoningEffort,'');
  for(const env of [{LLM_MODEL:''},{LLM_REASONING_EFFORT:'automatic'},{PLAYBACK_TIMEOUT_MS:'0'}])assert.throws(()=>loadConfig(env));
});
test('unsupported signing selection is rejected without falling back to a valid Auth Token signature',()=>{
  const headers={'x-twilio-signature':twilioSignature('12345',url,params)};
  assert.equal(validTwilioRequest(headers,'12345',url,params),true);
  for(const settings of ['key=test-key-id,algorithm=HMAC_SHA256','key=test-key-id,algorithm=HMAC_SHA1','',[]]){
    assert.equal(validTwilioRequest({...headers,'x-twilio-webhooks-signature-settings':settings},'12345',url,params),false);
  }
  assert.equal(validTwilioRequest({},'12345',url,params),false);
});
test('offline configuration never reads credential environment variables',()=>{
  const env=new Proxy({}, {get(_target,key){if(['OPENAI_API_KEY','TWILIO_AUTH_TOKEN'].includes(key))throw new Error('Credential access prohibited');return undefined;}});
  const config=loadConfig(env);assert.equal(config.apiKey,'');assert.equal(config.authToken,'');
});
