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
  const { clockAt, packTimeline, compileShots, newShot } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const ctx = (over = {}) => ({ senderId: 'gm1', senderIsGM: true, gmOnline: true, sceneId: 's1', now: 0, ...over });
  // Two shots, 4 s (wait for me at the end) and 16 s: a 20 s timeline with a beat at 4, as the director compiles it.
  const first = { ...newShot({ x: 0, y: 0, scale: 1 }), dur: 4, wait: true };
  const second = { ...newShot({ x: 500, y: 0, scale: 1 }), dur: 16 };
  const packed = packTimeline(compileShots({ ...newCutscene('Intro'), id: 'c1', shots: [first, second] }, {}));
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

test('the packed compiled timeline arrives as the shots made it', async () => {
  const { presentReducer, ctx, present } = await presentParts();
  const s = presentReducer(null, present, ctx({ now: 1000 }));
  assert.equal(s.cs.length, 20);
  assert.deepEqual(s.cs.beats, [{ t: 4 }]);
  assert.deepEqual(s.cs.camera.map((k) => k.t), [0, 4, 5.5, 20]);
});

// ---- Editing: undo and where the tokens start ----

test('undoStack gives back the last snapshot first, and forgets the oldest past its limit', async () => {
  const { undoStack } = await import('../../scripts/shell/cutscene-shell.mjs');
  const u = undoStack(3);
  assert.equal(u.size, 0);
  assert.equal(u.pop(), null);
  for (const s of ['a', 'b', 'c', 'd']) u.push(s);
  assert.equal(u.size, 3);
  assert.equal(u.pop(), 'd');
  assert.equal(u.pop(), 'c');
  assert.equal(u.pop(), 'b');
  assert.equal(u.pop(), null, 'a fell off the bottom');
  u.push('x');
  u.clear();
  assert.equal(u.size, 0);
  assert.equal(u.pop(), null);
  const big = undoStack();
  for (let i = 0; i < 60; i++) big.push(String(i));
  assert.equal(big.size, 50, 'the default depth is 50');
});

test('startPositions reads token documents, from an array or a Collection', async () => {
  const { startPositions } = await import('../../scripts/shell/cutscene-shell.mjs');
  const docs = [{ id: 'a', x: 100, y: 200, hidden: false }, { id: 'b', x: 0, y: 50, hidden: true }, { id: 'c', x: 5, y: 6 }];
  const want = { a: { x: 100, y: 200, hidden: false }, b: { x: 0, y: 50, hidden: true }, c: { x: 5, y: 6, hidden: false } };
  assert.deepEqual(startPositions(docs), want);
  assert.deepEqual(startPositions({ contents: docs }), want);
  assert.deepEqual(startPositions(null), {});
  assert.deepEqual(startPositions([{ id: 'n', x: NaN, y: 0 }, null]), {}, 'a document with no position is left out');
});

test('clampShot keeps dur at least 0.5 and the glide between 0.5 and dur', async () => {
  const { clampShot } = await import('../../scripts/shell/cutscene-shell.mjs');
  assert.deepEqual(clampShot({ dur: 0.1, glide: 3 }), { dur: 0.5, glide: 0.5 });
  assert.deepEqual(clampShot({ dur: 4, glide: 6 }), { dur: 4, glide: 4 });
  assert.deepEqual(clampShot({ dur: 4, glide: 0 }), { dur: 4, glide: 0.5 });
  assert.deepEqual(clampShot({ dur: NaN, glide: NaN }), { dur: 3, glide: 1.5 });
});

test('wideCam frames the whole scene, clamped to the zoom limits', async () => {
  const { wideCam } = await import('../../scripts/shell/cutscene-shell.mjs');
  const rect = { x: 100, y: 100, w: 4000, h: 2000 };
  assert.deepEqual(wideCam(rect, { w: 2000, h: 1000 }, 0.1, 3), { x: 2100, y: 1100, scale: 0.5 });
  assert.deepEqual(wideCam(rect, { w: 2000, h: 1000 }, 0.6, 3), { x: 2100, y: 1100, scale: 0.6 });
  assert.equal(wideCam({ x: 0, y: 0, w: 100, h: 100 }, { w: 1000, h: 1000 }, 0.1, 3).scale, 3);
});

test('keepEnd writes hidden for a token that vanished, with its end position', async () => {
  const { keptPositions } = await import('../../scripts/shell/cutscene-shell.mjs');
  const { compileShots, newShot } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const docs = { a: { x: 0, y: 0, hidden: false }, b: { x: 300, y: 0, hidden: false }, h: { x: 50, y: 50, hidden: true } };
  const one = { ...newShot({ x: 0, y: 0, scale: 1 }), moves: { a: { x: 200, y: 100 } } };
  const two = { ...newShot({ x: 0, y: 0, scale: 1 }), show: { b: false } };
  const tl = compileShots({ id: 'c', name: 'c', keepEnd: true, shots: [one, two] }, docs);
  const scene = { tokens: { get: (id) => docs[id] } };
  const out = keptPositions(tl, tl.length, null, scene);
  assert.deepEqual(out, [{ _id: 'a', x: 200, y: 100 }, { _id: 'b', x: 300, y: 0, hidden: true }]);
});

test('writesLanded counts a hidden write that lands with the position unchanged', async () => {
  const { writesLanded } = await import('../../scripts/shell/cutscene-shell.mjs');
  const doc = { x: 300, y: 0, hidden: false };
  const updates = [{ _id: 'b', x: 300, y: 0, hidden: true }];
  const start = new Map([['b', { x: 300, y: 0, hidden: false }]]);
  const get = () => doc;
  assert.equal(writesLanded(updates, start, get), false);
  doc.hidden = true;
  assert.equal(writesLanded(updates, start, get), true);
  const moved = [{ _id: 'b', x: 500, y: 0 }];
  const doc2 = { x: 300, y: 0, hidden: false };
  assert.equal(writesLanded(moved, new Map([['b', { x: 300, y: 0, hidden: false }]]), () => doc2), false);
  doc2.x = 499;
  assert.equal(writesLanded(moved, new Map([['b', { x: 300, y: 0, hidden: false }]]), () => doc2), true);
});

test('shotAt follows the playhead, and held at a wait beat stays on the shot that just ended', async () => {
  const { shotAt } = await import('../../scripts/shell/cutscene-shell.mjs');
  const starts = [0, 4, 7];
  assert.equal(shotAt(starts, 0), 0);
  assert.equal(shotAt(starts, 3.9), 0);
  assert.equal(shotAt(starts, 4), 1);
  assert.equal(shotAt(starts, 8), 2);
  assert.equal(shotAt(starts, 4, true), 0, 'held at the beat that ends shot 1');
  assert.equal(shotAt(starts, 7, true), 1);
  assert.equal(shotAt(starts, 5, true), 1);
  assert.equal(shotAt([], 3), 0);
});

test('an undo entry brings back the shots and the selection, with the playhead at that shot', async () => {
  const { undoEntry, readUndo } = await import('../../scripts/shell/cutscene-shell.mjs');
  const shots = [{ dur: 3 }, { dur: 2 }, { dur: 5 }];
  assert.deepEqual(readUndo(undoEntry(shots, 2)), { shots, cur: 2, t: 5 });
  assert.deepEqual(readUndo(undoEntry(shots, 9)), { shots, cur: 2, t: 5 }, 'selection clamped to the shots');
  assert.deepEqual(readUndo(undoEntry([], 3)), { shots: [], cur: 0, t: 0 });
  assert.equal(readUndo('not json'), null);
  assert.equal(readUndo('{"cur":1}'), null);
});

test('frameOf is the world rectangle a camera shows, centred on it', async () => {
  const { frameOf } = await import('../../scripts/shell/cutscene-shell.mjs');
  assert.deepEqual(frameOf({ x: 1000, y: 500, scale: 2 }, { w: 1600, h: 900 }), { x: 600, y: 275, w: 800, h: 450 });
  assert.deepEqual(frameOf({ x: 0, y: 0, scale: 0.5 }, { w: 100, h: 50 }), { x: -100, y: -50, w: 200, h: 100 });
});

test('camFromBox centres on the box at the zoom that fits it, clamped both ends, any corner order', async () => {
  const { camFromBox } = await import('../../scripts/shell/cutscene-shell.mjs');
  const screen = { w: 1600, h: 900 }, zoom = { min: 0.25, max: 3 };
  assert.deepEqual(camFromBox({ x: 0, y: 0 }, { x: 800, y: 900 }, screen, zoom), { x: 400, y: 450, scale: 1 });
  assert.deepEqual(camFromBox({ x: 800, y: 900 }, { x: 0, y: 0 }, screen, zoom), { x: 400, y: 450, scale: 1 }, 'swapped corners');
  assert.deepEqual(camFromBox({ x: 100, y: 100 }, { x: 110, y: 105 }, screen, zoom), { x: 105, y: 102.5, scale: 3 }, 'clamped to max');
  assert.deepEqual(camFromBox({ x: 0, y: 0 }, { x: 64000, y: 100 }, screen, zoom), { x: 32000, y: 50, scale: 0.25 }, 'clamped to min');
  assert.equal(camFromBox({ x: 0, y: 0 }, { x: 0, y: 0 }, screen, zoom).scale, 3, 'an empty box is the max zoom');
});

test('inside says whether a point is in a rectangle', async () => {
  const { inside } = await import('../../scripts/shell/cutscene-shell.mjs');
  const r = { x: 10, y: 20, w: 100, h: 50 };
  assert.equal(inside({ x: 50, y: 40 }, r), true);
  assert.equal(inside({ x: 10, y: 20 }, r), true);
  assert.equal(inside({ x: 110, y: 70 }, r), true);
  assert.equal(inside({ x: 9, y: 40 }, r), false);
  assert.equal(inside({ x: 50, y: 71 }, r), false);
  assert.equal(inside(null, r), false);
  assert.equal(inside({ x: 50, y: 40 }, null), false);
});

test('boxBigEnough wants at least 24 x 18 screen px, at the stage scale', async () => {
  const { boxBigEnough } = await import('../../scripts/shell/cutscene-shell.mjs');
  assert.equal(boxBigEnough({ x: 0, y: 0 }, { x: 24, y: 18 }, 1), true);
  assert.equal(boxBigEnough({ x: 24, y: 18 }, { x: 0, y: 0 }, 1), true, 'any corner order');
  assert.equal(boxBigEnough({ x: 0, y: 0 }, { x: 23, y: 18 }, 1), false);
  assert.equal(boxBigEnough({ x: 0, y: 0 }, { x: 24, y: 17 }, 1), false);
  assert.equal(boxBigEnough({ x: 0, y: 0 }, { x: 12, y: 9 }, 2), true, 'zoomed in, a small world box is big on screen');
  assert.equal(boxBigEnough({ x: 0, y: 0 }, { x: 40, y: 30 }, 0.5), false);
});

test('movedEnough: a press is a drag from 5 screen px, a click below', async () => {
  const { movedEnough } = await import('../../scripts/shell/cutscene-shell.mjs');
  assert.equal(movedEnough({ x: 10, y: 10 }, { x: 13, y: 13 }), false);
  assert.equal(movedEnough({ x: 10, y: 10 }, { x: 13, y: 14 }), true);
  assert.equal(movedEnough({ x: 0, y: 0 }, { x: 0, y: -5 }), true);
  assert.equal(movedEnough({ x: 0, y: 0 }, { x: 2, y: 0 }, 2), true);
});

test('onFrameEdge: the border band (inside or outside) and the label slide the frame; the middle and far away do not', async () => {
  const { onFrameEdge } = await import('../../scripts/shell/cutscene-shell.mjs');
  const f = { x: 100, y: 100, w: 400, h: 200 }, band = 12;
  const label = { x: 108, y: 105, w: 150, h: 16 };
  assert.equal(onFrameEdge({ x: 300, y: 200 }, f, band, label), false, 'centre');
  assert.equal(onFrameEdge({ x: 105, y: 200 }, f, band, label), true, 'just inside the left edge');
  assert.equal(onFrameEdge({ x: 300, y: 295 }, f, band, label), true, 'just inside the bottom edge');
  assert.equal(onFrameEdge({ x: 92, y: 200 }, f, band, label), true, 'just outside the left edge');
  assert.equal(onFrameEdge({ x: 300, y: 310 }, f, band, label), true, 'just outside the bottom edge');
  assert.equal(onFrameEdge({ x: 50, y: 200 }, f, band, label), false, 'far outside');
  assert.equal(onFrameEdge({ x: 200, y: 118 }, f, band, label), true, 'on the label, past the band');
  assert.equal(onFrameEdge({ x: 200, y: 118 }, f, band), false, 'the same spot with no label');
  assert.equal(onFrameEdge(null, f, band), false);
  assert.equal(onFrameEdge({ x: 300, y: 200 }, null, band), false);
});

test('staleGesture: a move with the left button up, or from another pointer, means the release was lost', async () => {
  const { staleGesture } = await import('../../scripts/shell/cutscene-shell.mjs');
  assert.equal(staleGesture({ buttons: 1, pointerId: 1 }, 1), false);
  assert.equal(staleGesture({ buttons: 3, pointerId: 1 }, 1), false, 'right held too');
  assert.equal(staleGesture({ buttons: 0, pointerId: 1 }, 1), true, 'left released');
  assert.equal(staleGesture({ buttons: 2, pointerId: 1 }, 1), true, 'only right held');
  assert.equal(staleGesture({ buttons: 1, pointerId: 2 }, 1), true, 'another pointer');
  assert.equal(staleGesture({ buttons: 1, pointerId: 7 }, null), false, 'no pointer id kept');
});

test('a wait on the last shot holds at the end; Continue then ends it', async () => {
  const { presentReducer, presentTime, ctx } = await presentParts();
  const { packTimeline, compileShots, newShot } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const only = { ...newShot({ x: 0, y: 0, scale: 1 }), dur: 6, wait: true };
  const timeline = compileShots({ ...newCutscene('Intro'), id: 'c2', shots: [only] }, {});
  assert.equal(timeline.length, 6);
  assert.ok((timeline.beats ?? []).some((b) => b.t === 6), 'a beat at the length');
  const present = { type: 'cutscene-present', sceneId: 's1', cs: packTimeline(timeline), startedAt: 1000, from: 0 };
  let s = presentReducer(null, present, ctx({ now: 1000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 1000 + 20000 }));
  assert.equal(s.ended, undefined, 'not done while the beat at the end is not passed');
  assert.equal(presentTime(s, 1000 + 20000), 6);
  s = presentReducer(s, { type: 'cutscene-hold', at: 6 }, ctx({ now: 21000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 30000 }));
  assert.equal(s.ended, undefined, 'held');
  s = presentReducer(s, { type: 'cutscene-go', startedAt: 31000, from: 6 }, ctx({ now: 31000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 31100 }));
  assert.equal(s.ended, 'done');
});

test('no beat at the end: it ends at the length', async () => {
  const { presentReducer, ctx } = await presentParts();
  const { packTimeline, compileShots, newShot } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const only = { ...newShot({ x: 0, y: 0, scale: 1 }), dur: 6 };
  const present = { type: 'cutscene-present', sceneId: 's1', cs: packTimeline(compileShots({ ...newCutscene('Intro'), id: 'c3', shots: [only] }, {})), startedAt: 1000, from: 0 };
  let s = presentReducer(null, present, ctx({ now: 1000 }));
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 6999 }));
  assert.equal(s.ended, undefined);
  s = presentReducer(s, { type: 'tick' }, ctx({ now: 7000 }));
  assert.equal(s.ended, 'done');
});

test('hideTokenChrome hides a token\'s border and tooltip, and copes with a token missing them', async () => {
  const { hideTokenChrome } = await import('../../scripts/shell/cutscene-shell.mjs');
  const tk = { border: { visible: true }, tooltip: { visible: true }, nameplate: { visible: true } };
  hideTokenChrome(tk);
  assert.equal(tk.border.visible, false);
  assert.equal(tk.tooltip.visible, false);
  assert.equal(tk.nameplate.visible, true, 'the nameplate is left alone');
  assert.doesNotThrow(() => hideTokenChrome({}));
  assert.doesNotThrow(() => hideTokenChrome(null));
  assert.doesNotThrow(() => hideTokenChrome({ destroyed: true, border: null }));
});

test('takeView: the view the code itself backed out to gives the shot\'s own framing, a view the GM moved is taken as is', async () => {
  const { takeView } = await import('../../scripts/shell/cutscene-shell.mjs');
  const own = { x: 500, y: 400, scale: 1 };
  const auto = { view: { x: 500, y: 400, scale: 0.62 }, cam: own };
  assert.deepEqual(takeView({ x: 500, y: 400, scale: 0.62 }, auto, own), own);
  assert.deepEqual(takeView({ x: 501, y: 399, scale: 0.6205 }, auto, own), own, 'within a pixel and 0.001 zoom');
  assert.deepEqual(takeView({ x: 503, y: 400, scale: 0.62 }, auto, own), { x: 503, y: 400, scale: 0.62 });
  assert.deepEqual(takeView({ x: 500, y: 400, scale: 0.7 }, auto, own), { x: 500, y: 400, scale: 0.7 });
  assert.deepEqual(takeView({ x: 1, y: 2, scale: 1 }, null, own), { x: 1, y: 2, scale: 1 });
  assert.deepEqual(takeView({ x: 500, y: 400, scale: 0.62 }, auto, null), { x: 500, y: 400, scale: 0.62 }, 'no own framing: the view');
  assert.equal(takeView(null, auto, own), null);
  const got = takeView({ x: 500, y: 400, scale: 0.62 }, auto, own);
  assert.notEqual(got, own, 'a copy, not the shot\'s own object');
});

test('snapWalk: a walk target snaps the way a Foundry token drop does, not on a gridless scene or with Shift', async () => {
  const { snapWalk } = await import('../../scripts/shell/cutscene-shell.mjs');
  const asked = [];
  const doc = { getSnappedPosition: (p) => { asked.push(p); return { x: Math.round(p.x / 100) * 100, y: Math.round(p.y / 100) * 100, elevation: 0 }; } };
  const grid = { isGridless: false };
  assert.deepEqual(snapWalk({ x: 140, y: 260 }, { doc, grid }), { x: 100, y: 300 });
  assert.deepEqual(asked, [{ x: 140, y: 260 }]);
  assert.deepEqual(snapWalk({ x: 140, y: 260 }, { doc, grid, free: true }), { x: 140, y: 260 }, 'Shift held');
  assert.deepEqual(snapWalk({ x: 140, y: 260 }, { doc, grid: { isGridless: true } }), { x: 140, y: 260 }, 'gridless');
  assert.deepEqual(snapWalk({ x: 140, y: 260 }, { doc: {}, grid }), { x: 140, y: 260 }, 'no snapping API');
  assert.deepEqual(snapWalk({ x: 140, y: 260 }, { doc: { getSnappedPosition: () => { throw new Error('x'); } }, grid }), { x: 140, y: 260 });
  assert.deepEqual(snapWalk({ x: 140, y: 260 }, { doc: { getSnappedPosition: () => ({ x: NaN, y: 1 }) }, grid }), { x: 140, y: 260 });
  assert.deepEqual(snapWalk({ x: 140.4, y: 260.6 }, { doc: { getSnappedPosition: (p) => p }, grid }), { x: 140, y: 261 }, 'rounded');
});

test('keptPositions keeps a token hidden all the way through where it walked, and leaves one that stood still', async () => {
  const { keptPositions } = await import('../../scripts/shell/cutscene-shell.mjs');
  const { compileShots, newShot } = await import('../../scripts/engines/cutscene/cutscene-model.mjs');
  const docs = { h: { x: 50, y: 50, hidden: true }, s: { x: 10, y: 10, hidden: true } };
  const one = { ...newShot({ x: 0, y: 0, scale: 1 }), moves: { h: { x: 400, y: 300 } }, show: { s: false } };
  const tl = compileShots({ id: 'c', name: 'c', keepEnd: true, shots: [one] }, docs);
  const out = keptPositions(tl, tl.length, null, { tokens: { get: (id) => docs[id] } });
  assert.deepEqual(out, [{ _id: 'h', x: 400, y: 300 }]);
});
