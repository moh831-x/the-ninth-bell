import { setImmediate as nextTick } from 'node:timers/promises';
import { GREETING, OPENING, initialState, publicState, transition, localControl, helpText } from './story.mjs';

// Keep whitespace attached to tokens. Twilio joins tokens exactly as sent.
export function speechChunks(text) {
  return text.match(/.{1,55}(?:\s+|$)|\S+\s*/g) ?? [text];
}

function bounded(promise, signal, timeoutMs) {
  return new Promise((resolve, reject) => {
    const clean = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); };
    const done = value => { clean(); resolve(value); };
    const fail = error => { clean(); reject(error); };
    const abort = () => fail(new Error('Cancelled'));
    const timer = setTimeout(() => fail(new Error('Interpreter timeout')), timeoutMs);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    Promise.resolve(promise).then(done, fail);
  });
}

export class RelaySession {
  constructor({ send, close, interpret, onState = () => {}, timeoutMs = 4000,
    idleMs = 90000, maxMs = 600000, setupMs = 5000, silenceGraceMs = 20000,
    playbackMode = 'reported', playbackTimeoutMs = 60000, schedule = nextTick }) {
    if (!['reported', 'text-only'].includes(playbackMode)) throw new Error('Invalid playback mode');
    this.send = send;
    this.closeTransport = close;
    this.interpret = interpret;
    this.onState = onState;
    this.timeoutMs = timeoutMs;
    this.idleMs = idleMs;
    this.silenceGraceMs = silenceGraceMs;
    this.playbackMode = playbackMode;
    this.playbackTimeoutMs = playbackTimeoutMs;
    this.schedule = schedule;
    this.state = initialState();
    this.ready = false;
    this.closed = false;
    this.generation = 0;
    this.lastReply = '';
    this.delivery = null;
    this.controller = null;
    this.playback = null;
    this.callerSpeaking = false;
    this.relayErrors = 0;
    this.events = [];
    this.setupTimer = setTimeout(() => this.finish('setup-timeout'), setupMs).unref();
    this.maxTimer = setTimeout(() => this.finish('time-limit'), maxMs).unref();
  }

  emit(message) {
    if (this.closed) return false;
    try { this.send(message); return true; } catch { this.dispose(); return false; }
  }

  invalidate() {
    this.generation++;
    this.controller?.abort();
    this.controller = null;
  }

  clearSilence() {
    clearTimeout(this.idleTimer);
    clearTimeout(this.quietTimer);
    this.idleTimer = undefined;
    this.quietTimer = undefined;
  }

  clearPlayback() {
    clearTimeout(this.playbackTimer);
    this.playbackTimer = undefined;
    this.playback = null;
  }

  callerActivity() {
    this.clearSilence();
    this.clearPlayback();
    this.invalidate();
  }

  playbackFinished(generation) {
    const playback = this.playback;
    if (this.closed || !playback || !playback.queued || generation !== this.generation
      || playback.generation !== generation || this.callerSpeaking) return;
    const kind = playback.kind;
    this.clearPlayback();
    this.clearSilence();
    // Twilio recommends starting silence timing AFTER playback, not after sending
    // text or receiving a prompt. The reminder's grace period follows the same rule.
    if (kind === 'reminder') {
      this.quietTimer = setTimeout(() => this.finish('silence'), this.silenceGraceMs).unref();
    } else {
      this.idleTimer = setTimeout(() => {
        if (!this.closed && !this.callerSpeaking) {
          void this.say('The line is quiet. Say repeat to catch the last clue, or stop to leave. I will close the watch shortly.', this.generation, 'reminder')
            .catch(() => this.finish('session-error'));
        }
      }, this.idleMs).unref();
    }
  }

  speakerInfo(message) {
    // The TwiML reference documents speaker-events and agentSpeaking. Its reviewed
    // public reference does not spell out the full payload. This narrow info/on/off
    // adapter is provisional, NOT a claim of live conformance. Unknown values and
    // unpaired off events cannot start silence timing. See docs/COMPATIBILITY.md.
    const playback = this.playback;
    if (message.name !== 'agentSpeaking' || !playback || playback.generation !== this.generation) return;
    if (message.value === 'on') {
      playback.started = true;
      this.clearSilence();
    } else if (message.value === 'off' && playback.started && playback.queued) {
      this.playbackFinished(playback.generation);
    }
  }

  relayError(message) {
    // Only the documented description is read; never retain/echo vendor text.
    if (typeof message.description !== 'string') { this.finish('bad-relay-error'); return; }
    const match = message.description.match(/\bcode:\s*(\d{5})\b/i);
    const code = match ? Number(match[1]) : null;
    const invalidMessageFlag = code === 64101
      && /^Invalid message received,/i.test(message.description)
      && /\b(?:interruptible|preemptible)\b/i.test(message.description);
    // 64106 is conditional in Twilio's table; unknown/coded errors stay fatal.
    // Uncoded update rejections are documented as nonfatal. Bound all recoveries.
    const recoverable = code === null || [64107, 64111, 64112].includes(code) || invalidMessageFlag;
    if (!recoverable) { this.finish('relay-error'); return; }
    this.relayErrors++;
    this.invalidate();
    if (this.relayErrors >= 3) { this.finish('relay-error-limit'); return; }
    // Stop unsent bad tokens; do not retry automatically and create an error loop.
    // Keep requested story actions intact. The caller can repeat or use the keypad.
    // Missing playback confirmation remains bounded by the playback watchdog.
    if (this.playback) this.playback.generation = this.generation;
  }

  async say(text, generation = this.generation, kind = 'reply') {
    if (this.closed || generation !== this.generation) return;
    this.clearSilence();
    this.clearPlayback();
    this.lastReply = text;
    this.delivery = { text, heard: null, interrupted: false };
    this.playback = { generation, kind, queued: false, started: false };
    if (this.playbackMode === 'reported') {
      // Missing or unrecognized completion events never masquerade as silence.
      // End conservatively instead of silently retaining a call until max duration.
      this.playbackTimer = setTimeout(() => this.finish('playback-unconfirmed'), this.playbackTimeoutMs).unref();
    }
    const chunks = speechChunks(text);
    for (let i = 0; i < chunks.length; i++) {
      if (this.closed || generation !== this.generation) return;
      if (!this.emit({ type: 'text', token: chunks[i], last: i === chunks.length - 1,
        interruptible: true, preemptible: false })) return;
      // Yield so an interrupt can stop unsent chunks. Never sleep between tokens.
      if (i < chunks.length - 1) await this.schedule();
    }
    if (this.closed || generation !== this.generation || !this.playback) return;
    this.playback.queued = true;
    // Offline rehearsal is text-only delivery, not evidence of audible playback.
    if (this.playbackMode === 'text-only') this.playbackFinished(generation);
  }

  async handle(message) {
    if (this.closed) return;
    if (!message || typeof message !== 'object' || Array.isArray(message) || typeof message.type !== 'string') {
      this.finish('bad-message'); return;
    }
    const now = Date.now();
    this.events = this.events.filter(t => now - t < 60000);
    this.events.push(now);
    if (this.events.length > 600) { this.finish('rate-limit'); return; }
    if (message.type === 'setup') {
      if (this.ready || typeof message.sessionId !== 'string' || !/^VX[a-fA-F0-9]{32}$/.test(message.sessionId)
        || typeof message.callSid !== 'string' || !/^CA[a-fA-F0-9]{32}$/.test(message.callSid)
        || message.connectionType === 'reconnect') { this.finish('bad-setup'); return; }
      // Drop From/To/CallSid and all other metadata. Session state belongs to this socket.
      this.ready = true;
      clearTimeout(this.setupTimer);
      await this.say(GREETING);
      return;
    }
    if (!this.ready) { this.finish('setup-required'); return; }
    if (message.type === 'interrupt') {
      // Twilio stops audio. We stop in-flight inference and unsent text, including
      // when generation finished but TTS is still playing its buffered response.
      this.callerActivity();
      this.callerSpeaking = true;
      if (this.delivery) {
        const heard = typeof message.utteranceUntilInterrupt === 'string' ? message.utteranceUntilInterrupt.slice(0, 1000) : '';
        this.delivery.interrupted = true;
        this.delivery.heard = this.delivery.text.startsWith(heard) ? heard : '';
      }
      return;
    }
    if (message.type === 'error') { this.relayError(message); return; }
    if (message.type === 'info') { this.speakerInfo(message); return; }
    let text;
    let forcedAction;
    if (message.type === 'dtmf') {
      if (typeof message.digit !== 'string' || !/^[0-9*#]$/.test(message.digit)) { this.finish('bad-dtmf'); return; }
      const digit = message.digit;
      if (digit === '0') { this.finish('caller-stop'); return; }
      if (!this.state.consent) text = digit === '1' ? 'yes' : 'help';
      else forcedAction = ({ 1: 'logbook', 2: 'bell', 3: 'lens', 4: 'east', 5: 'hold', 6: 'relight', 7: 'confirm', 8: 'cancel', 9: 'repeat', '*': 'help', '#': 'status' })[digit];
    } else if (message.type === 'prompt') {
      if (typeof message.last !== 'boolean' || typeof message.voicePrompt !== 'string' || message.voicePrompt.length > 1000) {
        this.finish('bad-prompt'); return;
      }
      // Documented partial/turn-state prompts signal speech start even when no
      // TTS is playing. Cancel once per utterance; never interpret a hypothesis.
      if (!message.last) {
        if (!this.callerSpeaking) this.callerActivity();
        this.callerSpeaking = true;
        return;
      }
      text = message.voicePrompt.trim();
      if (!text) return;
    } else { this.finish('unknown-message'); return; }
    this.callerSpeaking = false;
    this.callerActivity();
    this.relayErrors = 0;
    const generation = this.generation;
    const control = text ? localControl(text, this.state) : null;
    if (control === 'stop') { this.finish('caller-stop'); return; }
    if (control === 'consent') {
      this.state.consent = true;
      this.onState(publicState(this.state));
      await this.say(OPENING, generation);
      return;
    }
    if (control === 'consent-needed') {
      await this.say('Say yes or press 1 to agree and play this fictional AI mystery. Say stop or press 0 to leave. Please avoid personal details.', generation);
      return;
    }
    if (control === 'repeat' || forcedAction === 'repeat') {
      await this.say(this.lastReply || helpText(this.state), generation); return;
    }
    if (this.state.ending) { await this.say(helpText(this.state), generation); return; }
    if (this.state.turns >= 48) { this.finish('turn-limit'); return; }
    const controller = new AbortController();
    this.controller = controller;
    try {
      const action = forcedAction ?? await bounded(
        this.interpret(text, publicState(this.state), controller.signal), controller.signal, this.timeoutMs);
      if (generation !== this.generation || this.closed) return;
      // Commit requested actions atomically after successful classification.
      // If narration is interrupted, repeat replays it without replaying the action.
      if (action === 'repeat') { await this.say(this.lastReply || helpText(this.state), generation); return; }
      const result = transition(this.state, action);
      this.state = result.state;
      this.onState(publicState(this.state));
      await this.say(result.text, generation);
    } catch {
      if (generation === this.generation && !this.closed) {
        controller.abort();
        await this.say('The line crackled; I could not understand that choice. Nothing changed. Try again, or use keys: 1 logbook, 2 bell, 3 lens, 9 repeat, 0 leave.', generation);
      }
    } finally { if (this.controller === controller) this.controller = null; }
  }

  finish(reason) {
    if (this.closed) return;
    // No caller data in handoffData. The Connect action speaks goodbye and hangs up.
    this.emit({ type: 'end', handoffData: JSON.stringify({ reason }) });
    this.dispose();
  }

  dispose() {
    if (this.closed) return;
    this.invalidate();
    this.closed = true;
    for (const timer of [this.setupTimer, this.maxTimer]) clearTimeout(timer);
    this.clearSilence();
    this.clearPlayback();
    this.state = initialState();
    this.lastReply = '';
    this.delivery = null;
    this.events = [];
    this.callerSpeaking = false;
    this.onState = () => {};
    try { this.closeTransport(); } catch { /* Transport is already gone. */ }
  }
}
