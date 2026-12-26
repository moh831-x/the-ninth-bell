import { createHmac, timingSafeEqual } from 'node:crypto';

// Documented Twilio HMAC-SHA1 validation, using Node's established crypto library.
// Intentionally limited to form POST webhooks and bodyless WebSocket GET upgrades.
export function twilioSignature(token, url, params = new URLSearchParams()) {
  let value = url;
  for (const key of [...new Set(params.keys())].sort()) {
    for (const entry of [...new Set(params.getAll(key))].sort()) value += key + entry;
  }
  return createHmac('sha1', token).update(value, 'utf8').digest('base64');
}

export function validSignature(signature, token, url, params) {
  if (typeof signature !== 'string' || !token) return false;
  const expected = Buffer.from(twilioSignature(token, url, params));
  const supplied = Buffer.from(signature);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function validTwilioRequest(headers, token, url, params) {
  // Official docs: a shared-key request declares this header. This prototype
  // supports only absent-header Auth Token/HMAC-SHA1 signing. Reject unsupported
  // selection explicitly; never fall back to the account token or another URL.
  if (headers['x-twilio-webhooks-signature-settings'] !== undefined) return false;
  return validSignature(headers['x-twilio-signature'], token, url, params);
}

const escapeXml = value => String(value).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

export function relayUrl(config) { return config.publicOrigin.replace(/^https:/, 'wss:') + '/relay'; }

export function twiml(config) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Connect action="${escapeXml(config.publicOrigin + '/voice/end')}" method="POST"><ConversationRelay url="${escapeXml(relayUrl(config))}" language="en-US" ttsProvider="Google" voice="en-US-Chirp3-HD-Aoede" transcriptionProvider="Deepgram" speechModel="nova-3-general" interruptible="any" reportInputDuringAgentSpeech="any" dtmfDetection="true" partialPrompts="true" includeInPrompt="turn-state" events="speaker-events" preemptible="false" applicationReconnect="false" hints="Mara,Ada,Wren,Bellwether,logbook,lens,east cove,blue light" /></Connect><Hangup /></Response>`;
}

export const GOODBYE = '<?xml version="1.0" encoding="UTF-8"?><Response><Say>The watch has ended. Goodbye.</Say><Hangup /></Response>';
