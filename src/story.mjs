export const ACTIONS = Object.freeze([
  'logbook', 'bell', 'lens', 'theory', 'east', 'hold', 'relight',
  'confirm', 'cancel', 'help', 'repeat', 'status', 'unknown'
]);

export const GREETING = 'This is The Ninth Bell, a fictional AI mystery. Twilio processes your voice; after you agree, OpenAI interprets your words. We do not record calls. Avoid personal details. Say yes or press 1 to play; say stop or press 0 to leave.';
export const OPENING = "Mara Vale, Bellwether keeper. My apprentice Ada vanished, and someone shuttered our light. The relief boat Wren is coming. Help me find out why. Shall I read the logbook, listen at the bell, or inspect the lens?";

export const CLUES = Object.freeze({
  logbook: "Ada's log says: North channel collapsed. Wren due at the ninth bell. East cove is safe; use blue light. She crossed out the old north bearing. Why did she leave the tower?",
  bell: "Listen: three low iron strokes from the east cove. That's Ada's all-clear signal. She's alive below the cliff, keeping watch. The bell can guide her home, but it cannot guide Wren through the channel.",
  lens: "A blue ribbon holds the emergency shutter. Ada's knot. Nothing is broken. The lens still points north; its blue filter can be turned east. She darkened a dangerous bearing deliberately. This was protection, not sabotage."
});

export function initialState() {
  return { consent: false, clues: [], beat: 6, pending: null, ending: null, turns: 0 };
}

export function publicState(state) {
  return { ...state, clues: [...state.clues] };
}

export function helpText(state) {
  if (state.ending) return 'Our watch is finished. Say repeat to hear the ending again, or stop to leave.';
  if (state.pending) return 'Opening north risks the reef. Say confirm to open north anyway, or cancel to keep the shutter closed.';
  if (state.clues.length === 3) return 'Choose our ending: send blue light east to guide both home; keep it dark and guide Ada by bell; or relight north despite the reef. Say repeat whenever you need.';
  return 'You can read the logbook, listen at the bell, or inspect the lens. Ask what we know, or tell me your theory. You can interrupt me. Press 1 for logbook, 2 for bell, 3 for lens, 9 to repeat, 0 to leave.';
}

export function transition(current, action) {
  const state = structuredClone(current);
  const result = (text) => ({ state, text });
  if (state.ending) return result(helpText(state));
  if (!ACTIONS.includes(action)) return result("I couldn't place that. " + helpText(state));
  state.turns++;
  if (action === 'cancel') {
    state.pending = null;
    return result('The shutter stays closed. We still have a choice. ' + helpText(state));
  }
  if (action === 'confirm') {
    if (state.pending !== 'north') return result('There is nothing to confirm. ' + helpText(state));
    state.pending = null;
    state.ending = 'false-dawn';
    return result("The north beam flares. Wren touches the reef; her crew escapes ashore, but the boat is lost. Ada returns by the bell. At dawn, I enter our mistake in the log. No more hiding broken bearings. This ending is called False Dawn. Say repeat, or stop.");
  }
  // Any other deliberate action withdraws a pending dangerous choice.
  state.pending = null;
  if (CLUES[action]) {
    const fresh = !state.clues.includes(action);
    if (fresh) { state.clues.push(action); state.beat++; }
    const tail = state.clues.length === 3 ? ' What shall we do: blue light east, or keep the dark and use the bell?' : '';
    return result((fresh ? '' : 'Once more. ') + CLUES[action] + tail);
  }
  if (action === 'east') {
    const missing = ['logbook', 'bell', 'lens'].filter(c => !state.clues.includes(c));
    if (missing.length) return result('I need the whole picture before moving that beam. ' + ({ logbook: 'Read the logbook for a safe bearing.', bell: 'Listen at the bell to find Ada.', lens: 'Inspect the lens to understand the shutter.' }[missing[0]]));
    state.ending = 'home-by-blue';
    return result("I turn the blue filter east. Wren follows it into the cove and brings Ada aboard. She waves her blue scarf: 'I knew you'd listen.' At the ninth bell, both come home. I log you simply as Watchkeeper. Our ending: Home by Blue. Say repeat, or stop.");
  }
  if (action === 'hold') {
    if (!state.clues.includes('bell')) return result("Before we rely on a bell, let's listen for Ada's answer. Say listen at the bell.");
    state.ending = 'a-light-in-the-dark';
    return result("We keep the shutter closed. I answer Ada with three iron strokes; she climbs home. Wren waits safely offshore until dawn, so the village goes without supplies tonight. Ada puts the kettle on. You chose a person over a timetable. Our ending: A Light in the Dark. Say repeat, or stop.");
  }
  if (action === 'relight') {
    state.pending = 'north';
    return result('The lens points north, toward a collapsed channel. Opening it could wreck Wren. This choice needs your confirmation. Say confirm to open north anyway, or cancel. Blue light east may be a better bearing.');
  }
  if (action === 'theory') {
    if (state.clues.length === 3) return result("You're right: Ada shuttered a false north bearing to protect Wren. The bell proves she's alive. We can guide them with blue light east, or keep the light dark and call Ada home by bell. Your choice.");
    return result("I won't call it sabotage without evidence. " + helpText(state));
  }
  if (action === 'status') {
    const known = state.clues.map(c => ({logbook:'the north channel is broken',bell:'Ada is alive in the east cove',lens:'Ada shuttered the north beam deliberately'}[c]));
    return result((known.length ? 'We know ' + known.join('; ') + '. ' : 'We have no evidence yet. ') + helpText(state));
  }
  return result(helpText(state));
}

export function localControl(text, state) {
  const value = text.toLowerCase().trim().replace(/[.!?,]+$/g, '');
  if (/^(?:(?:please|can you|could you) )?(stop|quit|exit|goodbye|hang up|stop the game|stop please|end the call|end the game|delete my data|forget me|i withdraw consent)$/.test(value)) return 'stop';
  if (!state.consent) {
    if (/^(yes|yes please|i agree|i consent|let's play|start|play)$/.test(value)) return 'consent';
    if (/^(no|no thanks|i decline)$/.test(value)) return 'stop';
    return 'consent-needed';
  }
  if (/^(repeat|say that again|again|what did you say|repeat that)$/.test(value)) return 'repeat';
  return null;
}

// Explicitly a limited, offline stand-in. Live phone mode always uses OpenAI.
export function mockIntent(text, state) {
  const s = text.toLowerCase();
  if (/\b(cancel|never mind|keep it closed)\b/.test(s)) return 'cancel';
  if (/^(confirm|yes|do it)[.!\s]*$/.test(s) && state.pending) return 'confirm';
  if (/\b(blue|east)\b/.test(s) && /\b(light|beam|signal|turn|send|guide)\b/.test(s)) return 'east';
  if (/\b(keep.*dark|hold|wait|guide.*bell|ring.*bell|call.*home)\b/.test(s)) return 'hold';
  if (/\b(relight|open.*shutter|open.*beam|north beam)\b/.test(s)) return 'relight';
  if (/\b(log|logbook|book|diary|journal)\b/.test(s)) return 'logbook';
  if (/\b(bell|listen|sound|hear)\b/.test(s)) return 'bell';
  if (/\b(lens|ribbon|mechanism|inspect|shutter)\b/.test(s)) return 'lens';
  if (/\b(theory|sabotage|protect|why|ada did)\b/.test(s)) return 'theory';
  if (/\b(know|status|recap|clues)\b/.test(s)) return 'status';
  if (/\b(help|options|choices)\b/.test(s)) return 'help';
  return 'unknown';
}
