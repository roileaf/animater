import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginTour, endTour } from '../../scripts/shell/tour-session.mjs';
import { installTourLocal, tourSequence, mutedSends } from '../../scripts/shell/tour-local.mjs';

const world = () => {
  const sent = [];
  const game = { user: { id: 'gm1' }, socket: { emit(...a) { sent.push(a); } } };
  const hooks = {};
  const Hooks = { on(name, fn) { hooks[name] = fn; } };
  installTourLocal(game, Hooks);
  return { game, sent, hooks };
};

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
