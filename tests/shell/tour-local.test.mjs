import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginTour, endTour } from '../../scripts/shell/tour-session.mjs';
import { installTourLocal, tourSequence, mutedSends } from '../../scripts/shell/tour-local.mjs';

// A world with a real scene and a practice scene; this screen views the practice one (the tour's) unless told otherwise.
const PRACTICE = { id: 'prac', flags: { animater: { practice: true, practiceOwner: 'gm1' } } };
const REAL = { id: 'real', flags: {} };
const world = ({ viewing = PRACTICE } = {}) => {
  const sent = [];
  const scenes = [PRACTICE, REAL];
  const game = { user: { id: 'gm1' }, socket: { emit(...a) { sent.push(a); } }, scenes: { get: (id) => scenes.find((s) => s.id === id) ?? null } };
  globalThis.game = game;
  globalThis.canvas = { scene: viewing };
  const hooks = {};
  const Hooks = { on(name, fn) { hooks[name] = fn; } };
  installTourLocal(game, Hooks);
  return { game, sent, hooks };
};

test('during a tour a message naming a practice scene is dropped; one naming a real scene is sent', () => {
  const { game, sent } = world({ viewing: REAL });
  beginTour('gm1');
  game.socket.emit('module.animater', { type: 'a', sceneId: 'prac' });
  game.socket.emit('module.animater', { type: 'b', sceneId: 'real' });
  endTour();
  assert.deepEqual(sent.map(([, d]) => d.type), ['b']);
});

test('during a tour a message with no scene is dropped only while this screen views a practice scene', () => {
  let w = world({ viewing: PRACTICE });
  beginTour('gm1');
  w.game.socket.emit('module.animater', { type: 'a' });
  endTour();
  assert.equal(w.sent.length, 0);
  w = world({ viewing: REAL });
  beginTour('gm1');
  w.game.socket.emit('module.animater', { type: 'b' });
  endTour();
  assert.deepEqual(w.sent.map(([, d]) => d.type), ['b']);
  w = world({ viewing: null });
  beginTour('gm1');
  w.game.socket.emit('module.animater', { type: 'c' });
  endTour();
  assert.equal(w.sent.length, 1, 'nothing viewed: sent');
});

test('animater socket sends are dropped while touring and pass after', () => {
  const { game, sent } = world();
  const before = mutedSends();
  beginTour('gm1');
  game.socket.emit('module.animater', { type: 'x' });
  endTour();
  assert.equal(sent.length, 0);
  assert.equal(mutedSends(), before + 1);
  game.socket.emit('module.animater', { type: 'y' });
  assert.equal(sent.length, 1);
});

test('a boss-entrance play about the practice scene is muted while touring', () => {
  const { game, sent } = world({ viewing: REAL });
  const before = mutedSends();
  beginTour('gm1');
  game.socket.emit('module.animater', { type: 'boss-entrance', action: 'play', sceneId: PRACTICE.id });
  endTour();
  assert.equal(sent.length, 0, 'not sent');
  assert.equal(mutedSends(), before + 1);
});

test("other modules' socket channels are untouched", () => {
  const { game, sent } = world();
  beginTour('gm1');
  game.socket.emit('module.other', { a: 1 });
  endTour();
  assert.deepEqual(sent, [['module.other', { a: 1 }]]);
});

test('installing twice wraps once', () => {
  const { game, sent } = world();
  installTourLocal(game, { on() {} });
  beginTour('gm1');
  game.socket.emit('module.animater', {});
  endTour();
  assert.equal(sent.length, 0);
});

test('chat made during a tour is whispered to the tourer only', () => {
  const { hooks } = world();
  const calls = [];
  const doc = { updateSource: (d) => calls.push(d) };
  hooks.preCreateChatMessage(doc);
  assert.equal(calls.length, 0);
  beginTour('gm1');
  hooks.preCreateChatMessage(doc);
  endTour();
  assert.deepEqual(calls, [{ whisper: ['gm1'], blind: false }]);
});

function fakeSequence() {
  const locals = [];
  const section = (kind) => ({ locally: (v) => { locals.push([kind, v]); return section(kind); } });
  return { locals, effect: () => section('effect'), sound: () => section('sound'), wait: () => 'w' };
}

test('tourSequence makes effects and sounds local while touring', () => {
  const seq = fakeSequence();
  beginTour('gm1');
  assert.equal(tourSequence(seq), seq);
  seq.effect(); seq.sound();
  endTour();
  assert.deepEqual(seq.locals, [['effect', true], ['sound', true]]);
});

test('tourSequence leaves the sequence untouched outside a tour', () => {
  const seq = fakeSequence();
  const effect = seq.effect;
  assert.equal(tourSequence(seq), seq);
  assert.equal(seq.effect, effect);
  seq.effect();
  assert.deepEqual(seq.locals, []);
});

// A section that behaves like Sequencer's: locally(on) adds or removes this user; forUsers(list) adds each id.
function sequencerLikeSequence() {
  const section = () => ({
    _users: [],
    locally(on = true) {
      const me = globalThis.game.userId;
      if (on) { if (!this._users.includes(me)) this._users.push(me); } else this._users = this._users.filter((u) => u !== me);
      return this;
    },
    forUsers(list) {
      for (const id of [list].flat()) if (!this._users.includes(id)) this._users.push(id);
      return this;
    },
  });
  return { effect: section, sound: section };
}

test('forUsers cannot widen a toured section past this screen', () => {
  globalThis.game = { userId: 'gm1', user: { id: 'gm1' } };
  for (const kind of ['sound', 'effect']) {
    beginTour('gm1');
    const seq = tourSequence(sequencerLikeSequence());
    const section = seq[kind]();
    assert.equal(section.forUsers(['p1', 'p2']), section, `${kind}: forUsers still chains`);
    assert.equal(section.locally(false), section, `${kind}: locally still chains`);
    endTour();
    assert.deepEqual(section._users, ['gm1'], kind);
  }
});

test("outside a tour forUsers works as Sequencer's", () => {
  globalThis.game = { userId: 'gm1', user: { id: 'gm1' } };
  const seq = tourSequence(sequencerLikeSequence());
  const section = seq.sound().forUsers(['p1']);
  assert.deepEqual(section._users, ['p1']);
});

test("a wrapper put on the socket's prototype after the mute was installed is still called", () => {
  const sent = [];
  class Socket { emit(...a) { sent.push(['base', ...a]); } }
  const base = Socket.prototype.emit;
  const game = { user: { id: 'gm1' }, socket: new Socket(), scenes: { get: () => null } };
  globalThis.game = game;
  globalThis.canvas = { scene: REAL };
  installTourLocal(game, { on() {} });
  Socket.prototype.emit = function (...a) { sent.push(['wrapped', a[0]]); return base.apply(this, a); };
  game.socket.emit('module.other', { x: 1 });
  assert.deepEqual(sent.map(([who]) => who), ['wrapped', 'base']);
  // A practice message is still muted while touring.
  globalThis.canvas = { scene: PRACTICE };
  beginTour('gm1');
  sent.length = 0;
  game.socket.emit('module.animater', { type: 'x' });
  endTour();
  assert.deepEqual(sent, []);
});
