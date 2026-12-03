import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageAt } from '../../scripts/shell/cutscene-shell.mjs';
import { newCutscene } from '../../scripts/engines/cutscene/cutscene-model.mjs';

const cs = (over = {}) => ({ ...newCutscene('Intro'), ...over });

test('token with no keys is left out', () => {
  const c = cs({ tokens: { a: [{ t: 0, x: 0, y: 0 }, { t: 2, x: 100, y: 0 }], b: [] } });
  const stage = stageAt(c, 1, { tokens: new Set(['a', 'b', 'c']) });
  assert.deepEqual(Object.keys(stage.tokens), ['a']);
  assert.deepEqual(stage.tokens.a, { x: 50, y: 0, alpha: 1 });
});

test('a token no longer on the scene is left out', () => {
  const c = cs({ tokens: { gone: [{ t: 0, x: 0, y: 0 }] } });
  assert.deepEqual(stageAt(c, 0, { tokens: new Set() }).tokens, {});
});

test('no camera keys gives camera null', () => {
  assert.equal(stageAt(cs(), 3, {}).camera, null);
});

test('camera comes from the keys at t', () => {
  const c = cs({ camera: [{ t: 0, x: 0, y: 0, scale: 1, take: 1 }, { t: 1, x: 10, y: 20, scale: 2, take: 1 }] });
  assert.deepEqual(stageAt(c, 0.5, {}).camera, { x: 5, y: 10, scale: 1.5 });
});

test('line and title pass through at t', () => {
  const line = { t: 1, d: 2, who: 'Lich', text: 'Too late.' };
  const title = { t: 0, d: 1.5, text: 'CHAPTER III' };
  const c = cs({ lines: [line], titles: [title] });
  const at1 = stageAt(c, 1.2, {});
  assert.deepEqual(at1.line, line);
  assert.deepEqual(at1.title, title);
  const at4 = stageAt(c, 4, {});
  assert.equal(at4.line, null);
  assert.equal(at4.title, null);
});

test('seeking while playing pauses at the new time, so nothing skipped fires', async () => {
  const { seek } = await import('../../scripts/shell/cutscene-shell.mjs');
  const { startsBetween } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const effects = [{ t: 2, d: 1 }, { t: 5, d: 1 }];
  const playing = { t: 1, lastT: 1, playing: true, heldAtBeat: false };
  const after = seek(playing, 7);
  assert.deepEqual(after, { t: 7, lastT: 7, playing: false, heldAtBeat: false });
  assert.deepEqual(startsBetween(effects, after.lastT, after.t + 0.016), []);
  assert.deepEqual(seek({ t: 2, lastT: 2, playing: false, heldAtBeat: true }, 1), { t: 1, lastT: 1, playing: false, heldAtBeat: false });
});

// ---- Presenting: the pure state machine every client runs ----

const presentParts = async () => {
  const { presentReducer, presentTime } = await import('../../scripts/shell/cutscene-shell.mjs');
  const { clockAt, packCutscene } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const ctx = (over = {}) => ({ senderId: 'gm1', senderIsGM: true, gmOnline: true, sceneId: 's1', now: 0, ...over });
  const packed = packCutscene({ ...newCutscene('Intro'), id: 'c1', length: 20, beats: [{ t: 4 }] });
  const present = { type: 'cutscene-present', sceneId: 's1', cs: packed, startedAt: 1000, from: 0 };
  return { presentReducer, presentTime, clockAt, ctx, packed, present };
};

test('ignores present from a non-GM sender', async () => {
  const { presentReducer, ctx, present } = await presentParts();
  assert.equal(presentReducer(null, present, ctx({ senderIsGM: false })), null);
  const running = presentReducer(null, present, ctx());
  assert.equal(presentReducer(running, { type: 'cutscene-stop' }, ctx({ senderIsGM: false })), running);
  assert.equal(presentReducer(running, { type: 'cutscene-hold', at: 2 }, ctx({ senderIsGM: false })), running);
});

test('present starts, hold freezes the clock, go resumes from the new start', async () => {
  const { presentReducer, clockAt, ctx, present } = await presentParts();
  let s = presentReducer(null, present, ctx({ now: 1000 }));
  assert.equal(s.cs.id, 'c1');
  assert.equal(s.ended, undefined);
  assert.equal(clockAt(s, 3000), 2);
  s = presentReducer(s, { type: 'cutscene-hold', at: 2.5 }, ctx({ now: 3500 }));
  assert.equal(s.held, true);
  assert.equal(clockAt(s, 9999), 2.5);
  s = presentReducer(s, { type: 'cutscene-go', startedAt: 10000, from: 2.5 }, ctx({ now: 10000 }));
  assert.equal(s.held, false);
  assert.equal(clockAt(s, 11000), 3.5);
});

test('ends after 5 s with no active GM', async () => {
  const { presentReducer, ctx, present } = await presentParts();
  let s = presentReducer(null, present, ctx({ now: 1000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 1000, gmOnline: false }));
  assert.equal(s.ended, undefined);
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 5999, gmOnline: false }));
  assert.equal(s.ended, undefined);
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 6000, gmOnline: false }));
  assert.ok(s.ended);
  // A GM back in time resets the wait.
  let t = presentReducer(null, present, ctx({ now: 1000 }));
  t = presentReducer(t, { type: 'tick' }, ctx({ now: 1000, gmOnline: false }));
  t = presentReducer(t, { type: 'tick' }, ctx({ now: 4000, gmOnline: true }));
  t = presentReducer(t, { type: 'tick' }, ctx({ now: 6500, gmOnline: false }));
  assert.equal(t.ended, undefined);
});

test('ends when the scene changes', async () => {
  const { presentReducer, ctx, present } = await presentParts();
  const s = presentReducer(null, present, ctx({ now: 1000 }));
  assert.ok(presentReducer(s, { type: 'tick' }, ctx({ now: 1100, sceneId: 's2' })).ended);
  // A present for another scene is not for this screen.
  assert.equal(presentReducer(null, present, ctx({ sceneId: 's2' })), null);
});

test('state message joins mid-way at the right time', async () => {
  const { presentReducer, clockAt, ctx, packed } = await presentParts();
  const s = presentReducer(null, { type: 'cutscene-state', sceneId: 's1', cs: packed, startedAt: 0, from: 3, held: false }, ctx({ now: 2000 }));
  assert.equal(clockAt(s, 2000), 5);
  const held = presentReducer(null, { type: 'cutscene-state', sceneId: 's1', cs: packed, startedAt: 0, from: 4, held: true }, ctx({ now: 9000 }));
  assert.equal(clockAt(held, 9000), 4);
});

test('stop ends it, and every screen waits at the next beat on its own', async () => {
  const { presentReducer, presentTime, ctx, present } = await presentParts();
  const s = presentReducer(null, present, ctx({ now: 1000 }));
  assert.equal(presentTime(s, 3000), 2);
  assert.equal(presentTime(s, 7000), 4);
  assert.equal(presentReducer(s, { type: 'cutscene-stop' }, ctx({ now: 2000 })).ended, 'stopped');
  const after = presentReducer(s, { type: 'cutscene-go', startedAt: 8000, from: 4 }, ctx({ now: 8000 }));
  assert.equal(presentTime(after, 9000), 5);
  assert.equal(presentReducer(after, { type: 'tick' }, ctx({ now: 8000 + 16000 })).ended, 'done');
});

test('a reloading director (ask from the presenting GM) ends it; asks from others do not', async () => {
  const { presentReducer, ctx, present } = await presentParts();
  const s = presentReducer(null, present, ctx({ now: 1000, senderId: 'gm1' }));
  assert.equal(s.by, 'gm1');
  assert.equal(presentReducer(s, { type: 'cutscene-ask' }, ctx({ now: 1500, senderId: 'p2', senderIsGM: false })), s);
  assert.equal(presentReducer(s, { type: 'cutscene-ask' }, ctx({ now: 1500, senderId: 'gm1' })).ended, 'no-director');
});

test('ends after 5 s with the presenting GM gone, even with another GM online', async () => {
  const { presentReducer, ctx, present } = await presentParts();
  let s = presentReducer(null, present, ctx({ now: 1000, senderId: 'gm1' }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 1000, gmOnline: true, activeIds: ['gm2'] }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 4000, gmOnline: true, activeIds: ['gm2'] }));
  assert.equal(s.ended, undefined);
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 6000, gmOnline: true, activeIds: ['gm2'] }));
  assert.ok(s.ended);
  let back = presentReducer(null, present, ctx({ now: 1000, senderId: 'gm1' }));
  back = presentReducer(back, { type: 'tick' }, ctx({ now: 1000, activeIds: [] }));
  back = presentReducer(back, { type: 'tick' }, ctx({ now: 3000, activeIds: ['gm1'] }));
  back = presentReducer(back, { type: 'tick' }, ctx({ now: 7000, activeIds: ['gm1'] }));
  assert.equal(back.ended, undefined);
});

test('the director unhides a token at the start of its fade, REVEAL_FADE_S before its visible key, once', async () => {
  const { revealsBetween } = await import('../../scripts/shell/cutscene-shell.mjs');
  const { REVEAL_FADE_S } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const c = cs({ tokens: { g: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 2, x: 10, y: 0 }] } });
  assert.deepEqual(revealsBetween(c, 1.5, 2 - REVEAL_FADE_S - 0.01), []);
  assert.deepEqual(revealsBetween(c, 1.55, 1.62), ['g']);
  assert.deepEqual(revealsBetween(c, 1.62, 2.0), []);
  // A visible key inside the first REVEAL_FADE_S reveals on the first frame, and only then.
  const early = cs({ tokens: { e: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 0.2, x: 10, y: 0 }] } });
  assert.deepEqual(revealsBetween(early, -1e-6, 0.016, true), ['e']);
  assert.deepEqual(revealsBetween(early, 0.016, 0.032), []);
});

test('revealWindow: the first frame of any start takes everything up to it, later frames tile, a still clock checks nothing', async () => {
  const { revealWindow, revealsBetween } = await import('../../scripts/shell/cutscene-shell.mjs');
  const { REVEAL_FADE_S: F } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const play = (c, from, times) => {
    const got = [];
    let last = from - 1e-6;
    let first = true;
    for (const t of times) {
      got.push(...revealsBetween(c, last, t, first));
      first = false;
      last = Math.max(last, t);
    }
    return got;
  };
  const frames = (from, n, dt = 1 / 60) => Array.from({ length: n }, (_, i) => from + i * dt);
  // Fresh start from 0, key at 0.2: once.
  const k02 = cs({ tokens: { a: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 0.2, x: 0, y: 0 }] } });
  assert.deepEqual(play(k02, 0, frames(0, 120)), ['a']);
  // Fresh start from 3, key at 3.2 (inside the first fade): revealed on the first frame.
  const k32 = cs({ tokens: { b: [{ t: 0, x: 0, y: 0, hidden: true }, { t: 3.2, x: 0, y: 0 }] } });
  assert.deepEqual(revealsBetween(k32, 3 - 1e-6, 3, true), ['b']);
  assert.deepEqual(play(k32, 3, frames(3, 120)), ['b']);
  // Started after the reveal already happened: the token is shown at the start, so it is unhidden then.
  assert.deepEqual(play(k32, 5, frames(5, 10)), ['b']);
  // Held at 0 for many frames: once.
  assert.deepEqual(play(k02, 0, Array(300).fill(0)), ['a']);
  // Consecutive windows tile: each lo is the previous hi.
  const ts = [0, 0.016, 0.016, 0.05, 1, 1.2];
  let prev = revealWindow(ts[0] - 1e-6, ts[0], true);
  assert.equal(prev[0], -Infinity);
  for (let i = 1; i < ts.length; i++) {
    const w = revealWindow(ts[i - 1], ts[i], false);
    assert.equal(w[0], prev[1]);
    assert.ok(w[1] >= w[0]);
    prev = w;
  }
  assert.deepEqual(revealWindow(2, 2, false), [2 + F, 2 + F]);
});

test('a message with no verified sender cannot present, join, hold, go or stop', async () => {
  const { presentReducer, ctx, present, packed } = await presentParts();
  assert.equal(presentReducer(null, present, ctx({ senderId: null })), null);
  assert.equal(presentReducer(null, { ...present, by: 'gm1' }, ctx({ senderId: undefined })), null, 'message.by is not trusted');
  assert.equal(presentReducer(null, { type: 'cutscene-state', sceneId: 's1', cs: packed, startedAt: 0, from: 0 }, ctx({ senderId: null })), null);
  const running = presentReducer(null, present, ctx({ senderId: 'gm1' }));
  assert.equal(running.by, 'gm1');
  for (const type of ['cutscene-stop', 'cutscene-hold', 'cutscene-go']) assert.equal(presentReducer(running, { type, at: 1 }, ctx({ senderId: null })), running, type);
  // by comes from the verified sender only, never the message.
  assert.equal(presentReducer(null, { ...present, by: 'p9' }, ctx({ senderId: 'gm2' })).by, 'gm2');
});

test('presenting fires at most the last second of a gap (a tab back from the background)', async () => {
  const { fireWindow, FIRE_CATCH_UP_S } = await import('../../scripts/shell/cutscene-shell.mjs');
  assert.deepEqual(fireWindow(2, 2.016), [2, 2.016]);
  assert.deepEqual(fireWindow(1, 30), [30 - FIRE_CATCH_UP_S, 30]);
  assert.deepEqual(fireWindow(5, 5), [5, 5]);
});

test('a late joiner is answered at most once per 2 s per asking user', async () => {
  const { askAllowed, ASK_REPLY_MS } = await import('../../scripts/shell/cutscene-shell.mjs');
  const last = new Map();
  assert.equal(askAllowed(last, 'p1', 1000), true);
  last.set('p1', 1000);
  assert.equal(askAllowed(last, 'p1', 1000 + ASK_REPLY_MS - 1), false);
  assert.equal(askAllowed(last, 'p2', 1001), true, 'another user is not held up');
  assert.equal(askAllowed(last, 'p1', 1000 + ASK_REPLY_MS), true);
});
