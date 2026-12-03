import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  presentReducer, presentTime, revealsBetween, keptPositions, hideTokenChrome, fireWindow, FIRE_CATCH_UP_S,
  writesLanded, askAllowed, ASK_REPLY_MS, NO_GM_GRACE_MS, cutsceneHolds, cutsceneHeard, presenting, loadCutscenes,
} from '../../scripts/shell/cutscene-present.mjs';
import { stageAt } from '../../scripts/shell/cutscene-stage.mjs';
import { newCutscene, clockAt, packCutscene, cutsceneNote } from '../../scripts/engines/cutscene/cutscene-model.mjs';

const cs = (over = {}) => ({ ...newCutscene('Intro'), id: 'c1', ...over });
const ctx = (over = {}) => ({ senderId: 'gm1', senderIsGM: true, gmOnline: true, sceneId: 's1', now: 0, ...over });
const send = (c, over = {}) => ({ type: 'cutscene-present', sceneId: 's1', cs: packCutscene(c), startedAt: 1000, from: 0, ...over });

// 20 s long with a wait at 4.
const intro = () => cs({ length: 20, waits: [4] });

test('ignores present from a non-GM sender', () => {
  const present = send(intro());
  assert.equal(presentReducer(null, present, ctx({ senderIsGM: false })), null);
  const running = presentReducer(null, present, ctx());
  assert.equal(presentReducer(running, { type: 'cutscene-stop' }, ctx({ senderIsGM: false })), running);
  assert.equal(presentReducer(running, { type: 'cutscene-hold', at: 2 }, ctx({ senderIsGM: false })), running);
});

test('present starts, hold freezes the clock, go resumes from the new start', () => {
  let s = presentReducer(null, send(intro()), ctx({ now: 1000 }));
  assert.equal(s.cs.id, 'c1');
  assert.equal(s.ended, undefined);
  assert.equal(clockAt(s, 3000), 2);
  s = presentReducer(s, { type: 'cutscene-hold', at: 4 }, ctx({ now: 5000 }));
  assert.equal(s.held, true);
  assert.equal(clockAt(s, 99999), 4);
  s = presentReducer(s, { type: 'cutscene-go', startedAt: 10000, from: 4 }, ctx({ now: 10000 }));
  assert.equal(s.held, false);
  assert.equal(clockAt(s, 12000), 6);
});

test('a screen unpacks what the GM packed: junk in the payload is made safe, nothing is built from editor state', () => {
  const s = presentReducer(null, send(intro(), { cs: { id: 'x', length: 8, cam: [], clips: [{ type: 'bogus', t: 1 }], waits: [2, 'z'], extra: 1 } }), ctx());
  assert.deepEqual(s.cs.clips, []);
  assert.deepEqual(s.cs.waits, [2]);
  assert.equal('extra' in s.cs, false);
  assert.equal(presentReducer(null, send(intro(), { cs: 'nope' }), ctx()), null);
});

test('presentTime stops at the next wait, by itself, before the hold arrives', () => {
  const s = presentReducer(null, send(intro()), ctx({ now: 1000 }));
  assert.equal(presentTime(s, 3000), 2);
  assert.equal(presentTime(s, 7000), 4);
  assert.equal(presentTime(s, 90000), 4);
  assert.equal(presentReducer(s, { type: 'cutscene-stop' }, ctx()).ended, 'stopped');
  const after = presentReducer(s, { type: 'cutscene-go', startedAt: 8000, from: 4 }, ctx({ now: 8000 }));
  assert.equal(presentTime(after, 9000), 5);
  assert.equal(presentReducer(after, { type: 'tick' }, ctx({ now: 8000 + 16000 })).ended, 'done');
});

test('a wait at the length holds before the end; after go it ends done', () => {
  const c = cs({ length: 6, waits: [6] });
  let s = presentReducer(null, send(c), ctx({ now: 1000 }));
  // Well past the length on the clock: still not done, the screen stops at the wait.
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 30000 }));
  assert.equal(s.ended, undefined);
  assert.equal(presentTime(s, 30000), 6);
  s = presentReducer(s, { type: 'cutscene-hold', at: 6 }, ctx({ now: 30000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 60000 }));
  assert.equal(s.ended, undefined, 'held at the length');
  s = presentReducer(s, { type: 'cutscene-go', startedAt: 61000, from: 6 }, ctx({ now: 61000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 61100 }));
  assert.equal(s.ended, 'done');
});

test('with no wait it ends at the length', () => {
  const s = presentReducer(null, send(cs({ length: 6 })), ctx({ now: 1000 }));
  assert.equal(presentReducer(s, { type: 'tick' }, ctx({ now: 6999 })).ended, undefined);
  assert.equal(presentReducer(s, { type: 'tick' }, ctx({ now: 7000 })).ended, 'done');
});

test('a wait ahead keeps the end from coming on its own even past the length on the clock', () => {
  let s = presentReducer(null, send(intro()), ctx({ now: 1000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 1000 + 20000 }));
  assert.equal(s.ended, undefined);
  assert.equal(presentTime(s, 21000), 4);
  s = presentReducer(s, { type: 'cutscene-hold', at: 4 }, ctx({ now: 21000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 30000 }));
  assert.equal(s.ended, undefined);
  s = presentReducer(s, { type: 'cutscene-go', startedAt: 31000, from: 4 }, ctx({ now: 31000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 31100 }));
  assert.equal(s.ended, undefined);
  assert.equal(presentTime(s, 31100), 4.1);
});

test('GM gone for 5 s ends it, and coming back resets the count', () => {
  const present = send(intro());
  let s = presentReducer(null, present, ctx({ now: 1000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 1000, gmOnline: false }));
  assert.equal(s.ended, undefined);
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 1000 + NO_GM_GRACE_MS - 1, gmOnline: false }));
  assert.equal(s.ended, undefined);
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 1000 + NO_GM_GRACE_MS, gmOnline: false }));
  assert.equal(s.ended, 'no-gm');
  assert.equal(NO_GM_GRACE_MS, 5000);
  let t = presentReducer(null, present, ctx({ now: 1000 }));
  t = presentReducer(t, { type: 'tick' }, ctx({ now: 1000, gmOnline: false }));
  t = presentReducer(t, { type: 'tick' }, ctx({ now: 4000, gmOnline: true }));
  t = presentReducer(t, { type: 'tick' }, ctx({ now: 6500, gmOnline: false }));
  assert.equal(t.ended, undefined);
});

test('a scene change ends it, and a present for another scene is not for this screen', () => {
  const s = presentReducer(null, send(intro()), ctx({ now: 1000 }));
  assert.equal(presentReducer(s, { type: 'tick' }, ctx({ now: 1100, sceneId: 's2' })).ended, 'scene');
  assert.equal(presentReducer(null, send(intro()), ctx({ sceneId: 's2' })), null);
});

test('late join at t = 5 paints the text clip that covers 4 to 7', () => {
  const c = cs({
    length: 20,
    clips: [{ id: 'w1', type: 'text', t: 4, d: 3, x: 100, y: 100, text: 'Too late.', font: 'speech', size: 40, color: '#fff', anim: 'fade' }],
  });
  const state = { type: 'cutscene-state', sceneId: 's1', cs: packCutscene(c), startedAt: 0, from: 3, held: false, t: 5 };
  const s = presentReducer(null, state, ctx({ now: 2000 }));
  const at = presentTime(s, 2000);
  assert.equal(at, 5);
  const stage = stageAt(s.cs, at, { tokens: new Set(), screenWidth: 1920 });
  assert.deepEqual(stage.objects.map((o) => o.id), ['w1']);
  assert.equal(stage.objects[0].type, 'text');
  // Held late joiner: paints where the director stopped.
  const held = presentReducer(null, { ...state, from: 4, held: true }, ctx({ now: 90000 }));
  assert.equal(presentTime(held, 90000), 4);
  assert.equal(held.held, true);
});

test('a reloading director (ask from the presenting GM) ends it; asks from others do not', () => {
  const s = presentReducer(null, send(intro()), ctx({ now: 1000, senderId: 'gm1' }));
  assert.equal(presentReducer(s, { type: 'cutscene-ask' }, ctx({ now: 1500, senderId: 'p2', senderIsGM: false })), s);
  assert.equal(presentReducer(s, { type: 'cutscene-ask' }, ctx({ now: 1500, senderId: 'gm1' })).ended, 'no-director');
});

test('ends after 5 s with the presenting GM gone, even with another GM online', () => {
  let s = presentReducer(null, send(intro()), ctx({ now: 1000, senderId: 'gm1' }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 1000, gmOnline: true, activeIds: ['gm2'] }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 4000, gmOnline: true, activeIds: ['gm2'] }));
  assert.equal(s.ended, undefined);
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 6000, gmOnline: true, activeIds: ['gm2'] }));
  assert.equal(s.ended, 'no-gm');
});

test('a message with no verified sender cannot present, join, hold, go or stop', () => {
  const present = send(intro());
  assert.equal(presentReducer(null, present, ctx({ senderId: null })), null);
  assert.equal(presentReducer(null, { ...present, by: 'gm1' }, ctx({ senderId: undefined })), null, 'message.by is not trusted');
  const running = presentReducer(null, present, ctx({ senderId: 'gm1' }));
  assert.equal(running.by, 'gm1');
  for (const type of ['cutscene-stop', 'cutscene-hold', 'cutscene-go']) assert.equal(presentReducer(running, { type, at: 1 }, ctx({ senderId: null })), running, type);
  assert.equal(presentReducer(null, { ...present, by: 'p9' }, ctx({ senderId: 'gm2' })).by, 'gm2');
});

test('reveals: a hidden token unhides when its fade starts, once, and a clock standing still checks nothing', () => {
  const c = cs({ tokens: { g: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 2, x: 10, y: 0 }] } });
  assert.deepEqual(revealsBetween(c, 1.0, 1.49), []);
  assert.deepEqual(revealsBetween(c, 1.4, 1.52), ['g']);
  assert.deepEqual(revealsBetween(c, 1.52, 2.5), []);
  assert.deepEqual(revealsBetween(c, 1.5, 1.5), []);
  // A visible key close to a hidden one: the fade starts at the earlier key, and the first frame takes it.
  const early = cs({ tokens: { e: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 0.2, x: 10, y: 0 }] } });
  assert.deepEqual(revealsBetween(early, -1e-6, 0.016, true), ['e']);
  assert.deepEqual(revealsBetween(early, 0.016, 0.032), []);
});

test('reveals over a whole presentation: the first frame of any start takes everything up to it, frames tile', () => {
  const play = (c, from, times) => {
    const got = [];
    let last = from - 1e-6, first = true;
    for (const t of times) { got.push(...revealsBetween(c, last, t, first)); first = false; last = Math.max(last, t); }
    return got;
  };
  const frames = (from, n, dt = 1 / 60) => Array.from({ length: n }, (_, i) => from + i * dt);
  const k = cs({ tokens: { a: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 3.2, x: 0, y: 0 }] } });
  assert.deepEqual(play(k, 0, frames(0, 300)), ['a']);
  assert.deepEqual(play(k, 3, frames(3, 60)), ['a']);
  assert.deepEqual(play(k, 5, frames(5, 10)), ['a'], 'started after the reveal: unhidden at the start');
  assert.deepEqual(play(k, 0, Array(300).fill(0)), []);
});

test('presenting fires at most the last second of a gap (a tab back from the background)', () => {
  assert.deepEqual(fireWindow(2, 2.016), [2, 2.016]);
  assert.deepEqual(fireWindow(1, 30), [30 - FIRE_CATCH_UP_S, 30]);
  assert.deepEqual(fireWindow(5, 5), [5, 5]);
});

test('a late joiner is answered at most once per 2 s per asking user', () => {
  const last = new Map();
  assert.equal(askAllowed(last, 'p1', 1000), true);
  last.set('p1', 1000);
  assert.equal(askAllowed(last, 'p1', 1000 + ASK_REPLY_MS - 1), false);
  assert.equal(askAllowed(last, 'p2', 1001), true);
  assert.equal(askAllowed(last, 'p1', 1000 + ASK_REPLY_MS), true);
});

test('keptPositions: moved tokens are written, a token that ends hidden is written hidden: true', () => {
  const c = cs({
    length: 4,
    tokens: {
      walker: [{ t: 0, x: 0, y: 0 }, { t: 4, x: 100.4, y: 50.6 }],
      stays: [{ t: 0, x: 10, y: 10 }],
      ghost: [{ t: 0, x: 0, y: 0 }, { t: 2, x: 30, y: 30, hidden: true }],
      always: [{ t: 0, x: 5, y: 5, hidden: true }, { t: 4, x: 60, y: 60, hidden: true }],
      still: [{ t: 0, x: 7, y: 7, hidden: true }],
    },
  });
  const docs = {
    walker: { x: 0, y: 0, hidden: false }, stays: { x: 10, y: 10, hidden: false }, ghost: { x: 0, y: 0, hidden: false },
    always: { x: 5, y: 5, hidden: true }, still: { x: 7, y: 7, hidden: true },
  };
  const scene = { tokens: { get: (id) => docs[id] } };
  const out = keptPositions(c, 4, null, scene);
  assert.deepEqual(out.find((u) => u._id === 'walker'), { _id: 'walker', x: 100, y: 51 });
  assert.equal(out.find((u) => u._id === 'stays'), undefined);
  assert.deepEqual(out.find((u) => u._id === 'ghost'), { _id: 'ghost', x: 30, y: 30, hidden: true });
  assert.deepEqual(out.find((u) => u._id === 'always'), { _id: 'always', x: 60, y: 60 }, 'hidden all through: only moved');
  assert.equal(out.find((u) => u._id === 'still'), undefined);
  assert.deepEqual(keptPositions(c, 4, new Set(['walker']), scene).map((u) => u._id), ['walker']);
  assert.deepEqual(keptPositions(c, 4, null, null), []);
});

test('writesLanded: matches near enough, or changed since the start; hidden writes count by hidden', () => {
  const start = new Map([['a', { x: 0, y: 0, hidden: false }], ['b', { x: 0, y: 0, hidden: false }]]);
  const docs = { a: { x: 100, y: 50 }, b: { x: 0, y: 0, hidden: false } };
  const get = (id) => docs[id];
  assert.equal(writesLanded([{ _id: 'a', x: 102, y: 50 }], start, get), true);
  assert.equal(writesLanded([{ _id: 'b', x: 100, y: 0 }], start, get), false);
  assert.equal(writesLanded([{ _id: 'b', x: 0, y: 0, hidden: true }], start, get), false);
  docs.b = { x: 0, y: 0, hidden: true };
  assert.equal(writesLanded([{ _id: 'b', x: 0, y: 0, hidden: true }], start, get), true);
  assert.equal(writesLanded([{ _id: 'gone', x: 1, y: 1 }], start, get), true);
});

test('hideTokenChrome hides border and tooltip, and ignores missing or destroyed tokens', () => {
  const t = { border: { visible: true }, tooltip: { visible: true } };
  hideTokenChrome(t);
  assert.equal(t.border.visible, false);
  assert.equal(t.tooltip.visible, false);
  hideTokenChrome(null);
  hideTokenChrome({ destroyed: true, border: { visible: true } });
});

test('importable under node with no Foundry: nothing is presenting, holds nothing, hears nothing', () => {
  assert.equal(presenting(), false);
  assert.equal(cutsceneHolds({ id: 'x' }), false);
  cutsceneHeard({ type: 'cutscene-ask' }, 'p1');
  cutsceneHeard({ type: 'cutscene-stop' }, 'p1');
  cutsceneHeard({ type: 'cutscene-state', to: 'other', cs: {} }, 'p1');
  assert.equal(presenting(), false);
});

test('storage is quiet: loadCutscenes unpacks the flag', () => {
  const scene = { flags: { animater: { cutscenes: { a: packCutscene(cs({ id: 'a', name: 'A' })), bad: 5 } } } };
  assert.deepEqual(Object.keys(loadCutscenes(scene)), ['a']);
  assert.equal(loadCutscenes(null) instanceof Object, true);
  assert.deepEqual(cutsceneNote(), { animater: { cutscenes: true } });
});
