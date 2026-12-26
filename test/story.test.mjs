import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, CLUES, GREETING, OPENING, initialState, transition, localControl, mockIntent } from '../src/story.mjs';
import { speechChunks } from '../src/session.mjs';

const allClues = () => { let state = initialState(); for (const c of ['logbook', 'bell', 'lens']) state = transition(state, c).state; return state; };

test('exploration order cannot change the truth; all six permutations unlock blue', () => {
  const orders = [['logbook','bell','lens'],['logbook','lens','bell'],['bell','logbook','lens'],['bell','lens','logbook'],['lens','bell','logbook'],['lens','logbook','bell']];
  for (const order of orders) {
    let state = initialState();
    for (const clue of order) state = transition(state, clue).state;
    const result = transition(state, 'east');
    assert.equal(result.state.ending, 'home-by-blue');
    assert.equal(result.state.beat, 9);
    assert.match(result.text, /both come home/);
  }
});
test('state is immutable and clues/clock are idempotent', () => {
  const start = initialState();
  const first = transition(start, 'bell');
  const again = transition(first.state, 'bell');
  assert.deepEqual(start.clues, []);
  assert.deepEqual(again.state.clues, ['bell']);
  assert.equal(again.state.beat, 7);
});
test('blue rescue requires every clue, even if a model suggests the ending early', () => {
  let state = initialState();
  for (const c of ['logbook','bell','lens']) {
    assert.equal(transition(state, 'east').state.ending, null);
    state = transition(state, c).state;
  }
  assert.equal(transition(state, 'east').state.ending, 'home-by-blue');
});
test('bell rescue has a distinct cost and requires locating Ada', () => {
  assert.equal(transition(initialState(), 'hold').state.ending, null);
  const result = transition(transition(initialState(), 'bell').state, 'hold');
  assert.equal(result.state.ending, 'a-light-in-the-dark');
  assert.match(result.text, /without supplies/);
});
test('north beam never opens without separate confirmation', () => {
  assert.equal(transition(initialState(), 'confirm').state.ending, null);
  const warned = transition(initialState(), 'relight');
  assert.equal(warned.state.pending, 'north');
  assert.equal(warned.state.ending, null);
  assert.match(warned.text, /wreck Wren/);
  assert.equal(transition(warned.state, 'confirm').state.ending, 'false-dawn');
});
test('cancel or a new action withdraws a pending north choice', () => {
  const state = transition(initialState(), 'relight').state;
  for (const action of ['cancel', 'bell', 'help', 'unknown']) {
    assert.equal(transition(transition(state, action).state, 'confirm').state.ending, null);
  }
});
test('endings are terminal and cannot be rewritten by further choices', () => {
  const state = transition(allClues(), 'east').state;
  for (const action of ACTIONS) assert.deepEqual(transition(state, action).state, state);
});
test('unknown input adds no clue or ending', () => {
  const result = transition(initialState(), 'invented_action');
  assert.equal(result.state.ending, null); assert.deepEqual(result.state.clues, []);
});
test('theory and recap reveal only evidence already found', () => {
  assert.doesNotMatch(transition(initialState(), 'status').text, /Ada is alive/);
  assert.doesNotMatch(transition(initialState(), 'theory').text, /Ada shuttered a false/);
  assert.match(transition(allClues(), 'theory').text, /protect Wren/);
});
test('consent and stop are local and explicit', () => {
  const state = initialState();
  assert.equal(localControl('yes', state), 'consent');
  assert.equal(localControl('inspect the lens', state), 'consent-needed');
  assert.equal(localControl('no', state), 'stop');
  state.consent = true;
  for (const word of ['stop', 'goodbye', 'delete my data', 'i withdraw consent', 'please stop', 'can you hang up']) assert.equal(localControl(word, state), 'stop');
});
test('offline mock translates its advertised vocabulary', () => {
  for (const [text, action] of [['read logbook','logbook'],['listen at bell','bell'],['inspect lens','lens'],['send blue light east','east'],['keep it dark','hold'],['relight north','relight'],['help','help']]) {
    assert.equal(mockIntent(text, initialState()), action);
  }
});
test('spoken chunks preserve all text and whitespace', () => {
  const outputs = [GREETING, OPENING, ...Object.values(CLUES), ...ACTIONS.map(a => transition(allClues(), a).text)];
  for (const text of outputs) {
    assert.equal(speechChunks(text).join(''), text);
    assert.ok(text.split(/\s+/).length <= 60, `Overlong spoken response: ${text}`);
    assert.ok(!/[<>]/.test(text), 'No SSML or caller-generated markup');
  }
});
