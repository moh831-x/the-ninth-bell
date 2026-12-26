const $ = selector => document.querySelector(selector);
const transcript = $('#transcript');
let socket;
let buffer = '';
let currentReply = '';
let replyNode;
let speechPrefix = '';
let activeSpeech;
let state = { consent: false, clues: [] };
let deviceVoice;

function deviceVoices() {
  deviceVoice = globalThis.speechSynthesis?.getVoices().find(v => v.localService && v.lang.startsWith('en'));
  $('#speech').disabled = !deviceVoice;
  if (!deviceVoice) $('#speech').checked = false;
}
deviceVoices();
globalThis.speechSynthesis?.addEventListener('voiceschanged', deviceVoices);

function scroll() { transcript.scrollTop = transcript.scrollHeight; }
function message(who, text, kind = '') {
  const article = document.createElement('article'); article.className = `message ${kind}`;
  const label = document.createElement('span'); label.className = 'who'; label.textContent = who;
  const p = document.createElement('p'); p.textContent = text;
  article.append(label, p); transcript.append(article); scroll(); return article;
}
function system(text) {
  const p = document.createElement('p'); p.className = 'system'; p.textContent = text;
  transcript.append(p); scroll();
}
function ready(enabled) {
  for (const id of ['utterance', 'send', 'interrupt', 'repeat', 'leave']) $('#' + id).disabled = !enabled;
}
function send(event) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event)); }
function cut(manual = false) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  const prefix = activeSpeech ? speechPrefix : '';
  globalThis.speechSynthesis?.cancel(); activeSpeech = null;
  send({ type: 'interrupt', utteranceUntilInterrupt: prefix, durationUntilInterruptMs: 0 });
  buffer = ''; replyNode = null;
  if (manual) system('Interruption simulated. Queued speech stopped; the requested action remains in the story. Repeat replays its narration.');
}
function choose(text) {
  if (socket?.readyState !== WebSocket.OPEN) return;
  cut();
  message('YOU', text, 'caller');
  send({ type: 'prompt', voicePrompt: text, lang: 'en-US', last: true });
  $('#connection').textContent = 'Mara is listening…';
}
function choices() {
  const container = $('#choices'); container.replaceChildren();
  let options = state.consent
    ? [['Logbook', 'read logbook'], ['Listen', 'listen at bell'], ['Lens', 'inspect lens'], ['What we know', 'what do we know']]
    : [['Yes, play', 'yes'], ['Leave', 'stop']];
  if (state.clues.length === 3) options = [['Blue light east', 'send blue light east'], ['Keep the dark', 'keep it dark'], ['Relight north', 'relight north']];
  if (state.pending) options = [['Confirm north', 'confirm'], ['Cancel', 'cancel']];
  if (state.ending) options = [['Hear ending again', 'repeat'], ['Close the watch', 'stop']];
  for (const [label, text] of options) {
    const button = document.createElement('button'); button.textContent = label;
    button.addEventListener('click', () => choose(text)); container.append(button);
  }
  for (const el of document.querySelectorAll('[data-clue]')) el.classList.toggle('found', state.clues.includes(el.dataset.clue));
  $('#watch').textContent = state.ending ? `Watch complete · ${state.ending.replaceAll('-', ' ')}` : `${state.clues.length} of 3 clues discovered. ${state.clues.length === 3 ? 'You have a bearing. Choose how to act.' : 'Listen before you decide.'}`;
}
function speak(text) {
  if (!$('#speech').checked || !deviceVoice) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = deviceVoice; utterance.rate = .94;
  activeSpeech = utterance; speechPrefix = '';
  utterance.onboundary = event => { if (activeSpeech === utterance) speechPrefix = text.slice(0, event.charIndex); };
  utterance.onend = () => { if (activeSpeech === utterance) { speechPrefix = text; activeSpeech = null; } };
  globalThis.speechSynthesis.speak(utterance);
}
function start() {
  if (socket?.readyState === WebSocket.OPEN) socket.close();
  globalThis.speechSynthesis?.cancel();
  state = { consent: false, clues: [] }; buffer = ''; replyNode = null; currentReply = '';
  transcript.replaceChildren(); choices();
  socket = new WebSocket(`ws://${location.host}/rehearsal`);
  $('#connection').textContent = 'Opening the line…';
  socket.onopen = () => {
    ready(true);
    send({ type: 'setup', sessionId: 'VX' + '0'.repeat(32), callSid: 'CA' + '0'.repeat(32) });
  };
  socket.onmessage = event => {
    const data = JSON.parse(event.data);
    if (data.type === 'rehearsal-state') { state = data.state; choices(); return; }
    if (data.type === 'text') {
      if (!replyNode) replyNode = message('MARA VALE · KEEPER', '');
      buffer += data.token; replyNode.querySelector('p').textContent = buffer; scroll();
      if (data.last) {
        currentReply = buffer; speak(currentReply); buffer = ''; replyNode = null;
        $('#connection').textContent = 'Your turn · you can interrupt';
      }
    }
    if (data.type === 'end') system('The watch has ended. This rehearsal made no phone call.');
  };
  socket.onerror = () => system('Could not open the local line. Check that the Lantern server is running.');
  socket.onclose = () => {
    ready(false); globalThis.speechSynthesis?.cancel(); $('#connection').textContent = 'Line closed';
    $('#choices').replaceChildren();
    const again = document.createElement('button'); again.textContent = 'Start a new watch'; again.addEventListener('click', start); $('#choices').append(again);
  };
}
$('#start').addEventListener('click', start);
$('#form').addEventListener('submit', event => { event.preventDefault(); const value = $('#utterance').value.trim(); if (value) { choose(value); $('#utterance').value = ''; } });
$('#interrupt').addEventListener('click', () => cut(true));
$('#repeat').addEventListener('click', () => choose('repeat'));
$('#leave').addEventListener('click', () => choose('stop'));
$('#speech').addEventListener('change', () => { if (!$('#speech').checked) globalThis.speechSynthesis?.cancel(); });
window.addEventListener('pagehide', () => { globalThis.speechSynthesis?.cancel(); socket?.close(); });
