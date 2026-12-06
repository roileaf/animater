import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  undoRedo, timeFromX, snapTime, dragClip, dragKey, dragWait, dragLength, playStep, editorKey, viewFor, libAct,
  clipFromPayload, tokenInfo, snapshotOf, restoreSnapshot, EDITOR_INSETS, DIRECTOR_ZOOM_OUT,
  editorOpen, closeCutsceneEditor, openCutsceneEditor, typesText, revealAfterPresent, editorPresentStarted, editorPresentEnded,
  paintSig, playersWatching, tokenDropSpot, setCanvasEdit, cutsceneApi, deleteSelected, attachFx, fitPicture,
} from '../../scripts/shell/cutscene-editor.mjs';
import { canvasEdit } from '../../scripts/shell/cutscene-canvas-edit.mjs';
import { newCutscene } from '../../scripts/engines/cutscene/cutscene-model.mjs';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

// ---- undo / redo ----
test('undoRedo: undo returns the last pushed snapshot and redo brings the current one back', () => {
  const h = undoRedo(80);
  assert.equal(h.canUndo, false);
  h.push('a');
  h.push('b');
  assert.equal(h.undo('c'), 'b');
  assert.equal(h.undo('b'), 'a');
  assert.equal(h.undo('a'), null);
  assert.equal(h.redo('a'), 'b');
  assert.equal(h.redo('b'), 'c');
  assert.equal(h.redo('c'), null);
});

test('undoRedo: keeps at most the limit, dropping the oldest', () => {
  const h = undoRedo(80);
  for (let i = 0; i < 100; i++) h.push(String(i));
  assert.equal(h.size, 80);
  let last = null, n = 0, cur = 'now';
  for (let s; (s = h.undo(cur)) != null; cur = s) { last = s; n++; }
  assert.equal(n, 80);
  assert.equal(last, '20');
});

test('undoRedo: a new push clears redo', () => {
  const h = undoRedo(80);
  h.push('a');
  h.undo('b');
  assert.equal(h.canRedo, true);
  h.push('c');
  assert.equal(h.canRedo, false);
  assert.equal(h.redo('x'), null);
});

test('undoRedo: clear empties both', () => {
  const h = undoRedo(80);
  h.push('a');
  h.undo('b');
  h.clear();
  assert.equal(h.canUndo, false);
  assert.equal(h.canRedo, false);
});

// ---- time from pixels, snapping ----
test('timeFromX inverts X(t) = 10 + t * pps and clamps to 0..length', () => {
  near(timeFromX(10 + 2.5 * 80, 80, 12), 2.5);
  assert.equal(timeFromX(0, 80, 12), 0);
  assert.equal(timeFromX(-500, 80, 12), 0);
  assert.equal(timeFromX(10 + 40 * 80, 80, 12), 12);
});

test('snapTime: 0.1 s steps, or free', () => {
  assert.equal(snapTime(1.234, false), 1.2);
  assert.equal(snapTime(1.26, false), 1.3);
  assert.equal(snapTime(0.04, false), 0);
  assert.equal(snapTime(1.234, true), 1.234);
});

// ---- timeline gestures ----
test('dragClip move: snaps and stays inside 0..length', () => {
  assert.deepEqual(dragClip('move', { t0: 2, d0: 3 }, 1.04, 12, false), { t: 3, d: 3 });
  assert.deepEqual(dragClip('move', { t0: 2, d0: 3 }, -5, 12, false), { t: 0, d: 3 });
  assert.deepEqual(dragClip('move', { t0: 2, d0: 3 }, 20, 12, false), { t: 9, d: 3 });
  near(dragClip('move', { t0: 2, d0: 3 }, 1.04, 12, true).t, 3.04);
});

test('dragClip left edge keeps the end fixed and the clip at least 0.3 s', () => {
  const a = dragClip('l', { t0: 2, d0: 3 }, 1, 12, false);
  near(a.t, 3); near(a.d, 2);
  const b = dragClip('l', { t0: 2, d0: 3 }, 10, 12, false);
  near(b.t, 4.7); near(b.d, 0.3);
  const c = dragClip('l', { t0: 2, d0: 3 }, -9, 12, false);
  near(c.t, 0); near(c.d, 5);
});

test('dragClip right edge keeps the start, min 0.3 s, ends by the length', () => {
  near(dragClip('r', { t0: 2, d0: 3 }, 1, 12, false).d, 4);
  near(dragClip('r', { t0: 2, d0: 3 }, -9, 12, false).d, 0.3);
  near(dragClip('r', { t0: 2, d0: 3 }, 50, 12, false).d, 10);
});

test('dragKey and dragWait stay inside the cutscene', () => {
  near(dragKey(3, 1.06, 12, false), 4.1);
  near(dragKey(3, -9, 12, false), 0.1);
  near(dragKey(3, 99, 12, false), 12);
  near(dragWait(5, 0.5, 12, false), 5.5);
  near(dragWait(5, -9, 12, false), 0.1);
  near(dragWait(5, 99, 12, false), 11.9);
});

test('dragLength: never shorter than the content plus a second, never past an hour', () => {
  const cs = { ...newCutscene('x'), length: 12, clips: [{ id: 'a', type: 'text', t: 2, d: 3 }] };
  near(dragLength(12, 2, cs, false), 14);
  near(dragLength(12, -20, cs, false), 6);
  near(dragLength(12, 9999, cs, false), 3600);
  const empty = { ...newCutscene('y'), length: 10 };
  near(dragLength(10, -20, empty, false), 1);
});

// ---- play ----
test('playStep advances, stops at a wait, ends at the length', () => {
  const cs = { ...newCutscene('x'), length: 10, waits: [4] };
  assert.deepEqual(playStep(cs, 1, 0.5), { t: 1.5, held: false, playing: true });
  assert.deepEqual(playStep(cs, 3.9, 0.2), { t: 4, held: true, playing: true });
  // Continuing from the wait itself does not stop there again.
  assert.deepEqual(playStep(cs, 4, 0.1).held, false);
  assert.deepEqual(playStep(cs, 9.95, 0.1), { t: 10, held: false, playing: false });
});

test('playStep holds at a wait at the length before ending', () => {
  const cs = { ...newCutscene('x'), length: 10, waits: [10] };
  assert.deepEqual(playStep(cs, 9.95, 0.1), { t: 10, held: true, playing: true });
  assert.deepEqual(playStep(cs, 10, 0.016), { t: 10, held: false, playing: false });
});

// ---- keys ----
test('editorKey: undo, redo, play and delete only outside text fields', () => {
  assert.equal(editorKey({ key: 'z', ctrlKey: true }), 'undo');
  assert.equal(editorKey({ key: 'Z', ctrlKey: true, shiftKey: true }), 'redo');
  assert.equal(editorKey({ key: 'y', ctrlKey: true }), 'redo');
  assert.equal(editorKey({ key: 'z', metaKey: true }), 'undo');
  assert.equal(editorKey({ key: ' ' }), 'play');
  assert.equal(editorKey({ key: 'Delete' }), 'delete');
  assert.equal(editorKey({ key: 'z', ctrlKey: true, field: true }), null);
  assert.equal(editorKey({ key: ' ', field: true }), null);
  assert.equal(editorKey({ key: 'Delete', field: true }), null);
  assert.equal(editorKey({ key: 'a' }), null);
  assert.equal(editorKey({ key: 'z' }), null);
  assert.equal(editorKey({ key: ' ', repeat: true }), null);
});

// ---- views ----
test('viewFor player view: the camera frame fits the middle rectangle, centred in it', () => {
  const screen = [1920, 1080];
  const cam = { x: 1000, y: 800, scale: 1 };
  const v = viewFor(cam, { view: 'pl', screen });
  const midW = 1920 - EDITOR_INSETS.left - EDITOR_INSETS.right;
  const midH = 1080 - EDITOR_INSETS.top - EDITOR_INSETS.bottom;
  near(v.scale, Math.min(midW / 1920, midH / 1080));
  // The map point at the middle rectangle's centre is the camera centre.
  const cx = EDITOR_INSETS.left + midW / 2, cy = EDITOR_INSETS.top + midH / 2;
  near(v.x + (cx - 1920 / 2) / v.scale, 1000);
  near(v.y + (cy - 1080 / 2) / v.scale, 800);
});

test('viewFor director view zooms out by 1.75 around the same centre', () => {
  const screen = [1920, 1080];
  const cam = { x: 1000, y: 800, scale: 2 };
  const pl = viewFor(cam, { view: 'pl', screen });
  const dir = viewFor(cam, { view: 'dir', screen });
  assert.equal(DIRECTOR_ZOOM_OUT, 1.75);
  near(dir.scale, pl.scale / 1.75);
  const cy = EDITOR_INSETS.top + (1080 - EDITOR_INSETS.top - EDITOR_INSETS.bottom) / 2;
  near(dir.y + (cy - 540) / dir.scale, 800);
  assert.equal(viewFor(null, { view: 'dir', screen }), null);
});

// ---- library state ----
test('libAct: switching source resets the category, open entry and paging', () => {
  const lib = { tab: 'fx', fxSrc: 'jb2a', cat: 'Fire', open: 'jb2a.x', shown: 120, q: 'boom' };
  const own = libAct(lib, 'lib-src', 'own');
  assert.equal(own.fxSrc, 'own');
  assert.equal(own.cat, 'All');
  assert.equal(own.open, null);
  assert.equal(own.shown, 40);
  assert.equal(lib.cat, 'Fire', 'the old state is not changed');
  assert.equal(libAct(lib, 'lib-src', 'jb2a'), lib, 'same source: no change');
});

test('libAct: tabs, categories, open, back, more and search', () => {
  let lib = { tab: 'fx', fxSrc: 'jb2a', cat: 'All', open: null, shown: 40, q: '' };
  lib = libAct(lib, 'lib-tab', 'img');
  assert.equal(lib.tab, 'img');
  lib = libAct(lib, 'lib-cat', 'Fire');
  assert.equal(lib.cat, 'Fire');
  assert.equal(lib.shown, 40);
  lib = libAct(lib, 'jb-open', 'jb2a.fire');
  assert.equal(lib.open, 'jb2a.fire');
  lib = libAct(lib, 'jb-back');
  assert.equal(lib.open, null);
  lib = libAct(lib, 'jb-more');
  assert.equal(lib.shown, 80);
  lib = libAct(lib, 'lib-q', 'Bolt');
  assert.equal(lib.q, 'Bolt');
  assert.equal(lib.shown, 40);
  assert.equal(libAct(lib, 'nonsense'), lib);
});

// ---- drops ----
test('clipFromPayload builds each clip type from a library payload', () => {
  const at = { t: 2, x: 100, y: 200 };
  const text = clipFromPayload('text:speech', at);
  assert.equal(text.type, 'text'); assert.equal(text.font, 'speech'); assert.equal(text.x, 100); assert.equal(text.t, 2);
  const fx = clipFromPayload('fx:fire-burst', { ...at, on: 'T1' });
  assert.equal(fx.source, 'animater'); assert.equal(fx.recipe, 'fire-burst'); assert.equal(fx.on, 'T1');
  const jb = clipFromPayload('jb2a|jb2a.explosion.01|modules/jb2a/x|y.webm', at, { label: 'Orange' });
  assert.equal(jb.source, 'jb2a'); assert.equal(jb.key, 'jb2a.explosion.01'); assert.equal(jb.file, 'modules/jb2a/x|y.webm'); assert.equal(jb.look, 'Orange'); assert.equal(jb.loop, true);
  const img = clipFromPayload('img:art/a.webp', at);
  assert.equal(img.type, 'img'); assert.equal(img.file, 'art/a.webp');
  const snd = clipFromPayload('sound:s/a.ogg', at);
  assert.equal(snd.type, 'sound'); assert.equal(snd.file, 's/a.ogg');
  assert.equal(clipFromPayload('text:bogus', at), null);
  assert.equal(clipFromPayload('nope', at), null);
  assert.equal(clipFromPayload('img:', at), null);
  assert.equal(clipFromPayload(null, at), null);
});

// ---- tokens ----
test('tokenInfo marks tokens the cutscene uses but the scene lacks as gone', () => {
  const cs = { ...newCutscene('x'), tokens: { A: [{ id: 'k', t: 0, x: 0, y: 0, hidden: false }], GONE: [{ id: 'k2', t: 0, x: 0, y: 0, hidden: false }] } };
  const info = tokenInfo(cs, [{ id: 'A', name: 'Lich', img: 'l.webp' }, { id: 'B', name: null, img: null }]);
  assert.deepEqual(info.A, { name: 'Lich', img: 'l.webp', gone: false });
  assert.deepEqual(info.B, { name: '', img: '', gone: false });
  assert.deepEqual(info.GONE, { name: '', img: '', gone: true });
});

// ---- snapshots ----
test('snapshotOf / restoreSnapshot round-trip a cutscene by value', () => {
  const cs = { ...newCutscene('Intro'), id: 'c1', cam: [{ id: 'k', t: 1, x: 2, y: 3, scale: 1, mode: 'cut', glide: 0 }] };
  const snap = snapshotOf(cs);
  cs.cam[0].x = 99;
  const back = restoreSnapshot(snap);
  assert.equal(back.cam[0].x, 2);
  assert.equal(back.id, 'c1');
  assert.equal(typeof snap, 'string');
});

// ---- the Foundry part stays inert under node ----
test('the editor is closed by default and open/close are safe without Foundry', async () => {
  assert.equal(editorOpen(), false);
  assert.doesNotThrow(() => closeCutsceneEditor());
  assert.equal(await openCutsceneEditor(), false);
  assert.equal(editorOpen(), false);
});

// ---- Review fixes ----
test('typesText: only text-taking controls keep the editor keys out', () => {
  assert.equal(typesText('TEXTAREA'), true);
  assert.equal(typesText('INPUT', 'text'), true);
  assert.equal(typesText('INPUT', 'number'), true);
  assert.equal(typesText('INPUT', undefined), true);
  assert.equal(typesText('DIV', undefined, true), true, 'contenteditable');
  assert.equal(typesText('INPUT', 'range'), false, 'the zoom slider');
  assert.equal(typesText('INPUT', 'checkbox'), false, 'keepEnd');
  assert.equal(typesText('SELECT'), false, 'the cutscene picker');
  assert.equal(typesText('BUTTON'), false);
  assert.equal(editorKey({ key: ' ', field: typesText('INPUT', 'range') }), 'play');
});

test('revealAfterPresent: only a hidden editor with nothing presenting comes back', () => {
  assert.equal(revealAfterPresent(true, false), true);
  assert.equal(revealAfterPresent(true, true), false, 'a replacing present is still running');
  assert.equal(revealAfterPresent(false, false), false);
});

// A tiny stand-in DOM: enough for the editor to open, hide and come back under node.
function fakeEl(tag = 'div') {
  const classes = new Set();
  const el = {
    tagName: tag.toUpperCase(), style: {}, dataset: {}, children: [], innerHTML: '', id: '',
    classList: { add: (...c) => c.forEach((k) => classes.add(k)), remove: (...c) => c.forEach((k) => classes.delete(k)), contains: (k) => classes.has(k) },
    addEventListener() {}, removeEventListener() {}, append(child) { el.children.push(child); child.parent = el; },
    remove() { if (el.parent) el.parent.children = el.parent.children.filter((c) => c !== el); },
    querySelector: () => fakeEl(), querySelectorAll: () => [], contains: () => false, replaceWith() {},
    content: { querySelector: () => fakeEl() },
  };
  return el;
}

test('a hidden editor comes back when reopened after a present that never reported its end', () => {
  const body = fakeEl('body');
  const saved = { game: globalThis.game, canvas: globalThis.canvas, document: globalThis.document };
  const ticks = new Set();
  globalThis.document = { body, createElement: fakeEl, activeElement: null };
  globalThis.game = { user: { isGM: true } };
  globalThis.canvas = {
    ready: true, scene: { id: 's1', flags: {}, update: async () => {} }, screenDimensions: [1920, 1080],
    app: { ticker: { add: (f) => ticks.add(f), remove: (f) => ticks.delete(f), deltaMS: 16 }, view: fakeEl('canvas') },
    stage: { pivot: { x: 0, y: 0 }, scale: { x: 1 } }, tokens: { placeables: [], get: () => null }, pan() {},
  };
  try {
    assert.equal(openCutsceneEditor(), true);
    const host = body.children[0];
    assert.ok(body.classList.contains('animater-cutscene-editing'));
    editorPresentStarted();
    assert.equal(host.style.display, 'none');
    // The present's end threw before onPresentEnd: reopening brings the editor back instead of returning early.
    assert.equal(openCutsceneEditor(), true);
    assert.equal(host.style.display, '');
    // And a normal end reveals it too (nothing is presenting under node).
    editorPresentStarted();
    editorPresentEnded();
    assert.equal(host.style.display, '');
    closeCutsceneEditor();
    assert.equal(editorOpen(), false);
    assert.equal(body.classList.contains('animater-cutscene-editing'), false);
    assert.equal(ticks.size, 0);
  } finally {
    closeCutsceneEditor();
    Object.assign(globalThis, saved);
  }
});

test('a throw while opening leaves the editor closed', () => {
  const saved = { game: globalThis.game, canvas: globalThis.canvas, document: globalThis.document };
  globalThis.document = { body: fakeEl('body'), createElement: () => { throw new Error('boom'); } };
  globalThis.game = { user: { isGM: true } };
  globalThis.canvas = { ready: true, scene: { id: 's1', flags: {} }, app: { ticker: { add() {}, remove() {} } }, stage: { pivot: { x: 0, y: 0 }, scale: { x: 1 } }, pan() {} };
  const err = console.error; console.error = () => {};
  try {
    assert.equal(openCutsceneEditor(), false);
    assert.equal(editorOpen(), false);
  } finally {
    console.error = err;
    Object.assign(globalThis, saved);
  }
});

// ---- Final review fixes ----
test('undoRedo.pop takes the last step back and leaves nothing to redo', () => {
  const h = undoRedo(5);
  h.push('a'); h.push('b');
  assert.equal(h.pop(), 'b');
  assert.equal(h.canRedo, false);
  assert.equal(h.size, 1);
  assert.equal(h.pop(), 'a');
  assert.equal(h.pop(), null);
});

test('editorKey: Escape asks to cancel (the shell takes it only mid-drag); not inside a text field', () => {
  assert.equal(editorKey({ key: 'Escape' }), 'cancel');
  assert.equal(editorKey({ key: 'Escape', field: true }), null);
});

test('paintSig changes with the edit, the time, the view, a forgotten pan and the screen, and nothing else', () => {
  const e = { rev: 3, t: 1.5, view: 'dir', follow: true, holdView: false, lastPan: 'k', sel: { kind: 'clip', id: 'x' } };
  const a = paintSig(e, [1920, 1080], 4);
  assert.equal(paintSig({ ...e, sel: null }, [1920, 1080], 4), a, 'the selection is the overlay\'s business');
  for (const other of [{ rev: 4 }, { t: 1.6 }, { playing: true }, { held: true }, { view: 'pl' }, { follow: false }, { holdView: true }, { lastPan: null }]) {
    assert.notEqual(paintSig({ ...e, ...other }, [1920, 1080], 4), a, JSON.stringify(other));
  }
  assert.notEqual(paintSig(e, [1280, 720], 4), a);
  assert.notEqual(paintSig(e, [1920, 1080], 5), a);
});

test('playersWatching: only an active non-GM user on that scene counts', () => {
  const users = [
    { active: true, isGM: true, viewedScene: 's1' },
    { active: false, isGM: false, viewedScene: 's1' },
    { active: true, isGM: false, viewedScene: 's2' },
  ];
  assert.equal(playersWatching(users, 's1'), false);
  assert.equal(playersWatching({ contents: [...users, { active: true, isGM: false, viewedScene: 's1' }] }, 's1'), true);
  assert.equal(playersWatching(null, 's1'), false);
  assert.equal(playersWatching(users, null), false);
});

test('a drop on a token: words above its head and spoken by it, pictures and effects at its centre', () => {
  const box = { x: 1000, y: 400, w: 100, h: 100 };
  assert.deepEqual(tokenDropSpot('text:speech', box, 100), { x: 1050, y: 365 });
  assert.deepEqual(tokenDropSpot('img:a.webp', box, 100), { x: 1050, y: 450 });
  assert.deepEqual(tokenDropSpot('fx:boom', box), { x: 1050, y: 450 });
  assert.deepEqual(tokenDropSpot('jb2a|k|f.webm', box), { x: 1050, y: 450 });
  assert.equal(tokenDropSpot('sound:a.ogg', box), null);
  assert.equal(tokenDropSpot('img:a.webp', null), null);
  const words = clipFromPayload('text:speech', { t: 1, x: 1050, y: 365, on: 'T1' });
  assert.equal(words.who, 'T1');
  assert.equal(words.on, undefined, 'words stay where they are put');
  assert.equal(clipFromPayload('text:title', { t: 1, x: 0, y: 0 }).who, undefined);
});

function openRig() {
  const body = fakeEl('body');
  const saved = { game: globalThis.game, canvas: globalThis.canvas, document: globalThis.document, ui: globalThis.ui };
  const ticks = new Set();
  const warned = [];
  let reads = 0;
  globalThis.document = { body, createElement: fakeEl, activeElement: null };
  globalThis.game = { user: { isGM: true, id: 'gm' }, users: { contents: [] } };
  globalThis.ui = { notifications: { warn: (m) => warned.push(m), info() {} } };
  globalThis.canvas = {
    ready: true, scene: { id: 's1', flags: {}, update: async () => {} }, screenDimensions: [1920, 1080],
    app: { ticker: { add: (f) => ticks.add(f), remove: (f) => ticks.delete(f), deltaMS: 16 }, view: fakeEl('canvas') },
    stage: { pivot: { x: 0, y: 0 }, scale: { x: 1 } }, tokens: { placeables: [], get: () => null }, pan() {},
    // The stage reads this once per paint: counting reads counts paints.
    get interface() { reads++; return null; },
  };
  let api = null;
  setCanvasEdit((a) => { api = a; return { paint() {} }; });
  const tick = () => { for (const f of [...ticks]) f(); };
  const done = () => { closeCutsceneEditor(); setCanvasEdit(canvasEdit); Object.assign(globalThis, saved); };
  return { open: () => openCutsceneEditor(), api: () => api, tick, reads: () => reads, warned, done };
}

test('an idle editor frame does not repaint the stage; an edit or a new time does', () => {
  const r = openRig();
  try {
    assert.equal(r.open(), true);
    r.tick(); r.tick();
    const after = r.reads();
    for (let i = 0; i < 5; i++) r.tick();
    assert.equal(r.reads(), after, 'nothing changed: no paint');
    r.api().edit((cs) => { cs.waits.push(1); });
    r.tick();
    assert.ok(r.reads() > after, 'an edit repaints');
    const again = r.reads();
    r.tick();
    r.api().setTime(0.5);
    r.tick();
    assert.ok(r.reads() > again, 'a new time repaints');
  } finally { r.done(); }
});

test('dropGesture takes back the step a cancelled gesture made, keeping the selection and no redo', () => {
  const r = openRig();
  try {
    r.open();
    const api = r.api();
    const key = {};
    api.select({ kind: 'cam', id: 'x' });
    api.edit((cs) => { cs.waits.push(2); }, key);
    api.edit((cs) => { cs.waits.push(3); }, key);
    assert.deepEqual(api.cs.waits, [2, 3]);
    assert.equal(api.dropGesture(key), true);
    assert.deepEqual(api.cs.waits, []);
    assert.deepEqual(api.state.sel, { kind: 'cam', id: 'x' });
    assert.equal(api.state.history.canRedo, false);
    assert.equal(api.state.history.canUndo, false);
    // A gesture that made no edit has nothing to take back.
    assert.equal(api.dropGesture({}), false);
  } finally { r.done(); }
});

test('the macro present warns when no cutscene matches', async () => {
  const r = openRig();
  try {
    assert.equal(await cutsceneApi().present('No such scene'), false);
    assert.match(r.warned[0], /No cutscene named "No such scene"/);
  } finally { r.done(); }
});

test('the macro API finds cutscenes on any scene, or on the one named, and writes their journal link', async () => {
  const r = openRig();
  try {
    const town = { id: 'TownScene0000001', name: 'Town', flags: { animater: { cutscenes: { abc: { id: 'abc', name: 'The ambush', length: 5, cam: [], tokens: {}, clips: [], waits: [] } } } } };
    const cave = { id: 'CaveScene0000002', name: 'Cave', flags: { animater: { cutscenes: { ghi: { id: 'ghi', name: 'The ambush', length: 5, cam: [], tokens: {}, clips: [], waits: [] } } } } };
    globalThis.game.scenes = { contents: [town, cave], get: (id) => [town, cave].find((s) => s.id === id) };
    const api = cutsceneApi();
    assert.equal(api.link('The ambush', { scene: 'Cave' }), '@Cutscene[CaveScene0000002.ghi]{The ambush}');
    assert.equal(api.link('abc'), '@Cutscene[TownScene0000001.abc]{The ambush}');
    assert.equal(api.link('Nope'), null);
    assert.equal(await api.present('The ambush', { scene: 'Nowhere' }), false);
    assert.match(r.warned.at(-1), /on Nowhere/);
  } finally { delete globalThis.game?.scenes; r.done(); }
});

test('paintSig: playing and paused differ, so a pause repaints and stops the preview videos', () => {
  const e = { rev: 1, t: 2, view: 'dir', follow: true, lastPan: 'k' };
  assert.notEqual(paintSig({ ...e, playing: true }, [1920, 1080], 0), paintSig({ ...e, playing: false }, [1920, 1080], 0));
});

test('after a present ends the editor repaints the stage even with nothing else changed', () => {
  const r = openRig();
  try {
    r.open();
    r.tick(); r.tick();
    const before = r.reads();
    r.tick();
    assert.equal(r.reads(), before);
    const pan = r.api().state.lastPan;
    editorPresentStarted();
    editorPresentEnded();
    r.api().state.lastPan = pan; // the pan key alone would not tell the frame to paint
    r.tick();
    assert.ok(r.reads() > before, 'the released stage is painted again');
  } finally { r.done(); }
});

test('deleteSelected removes any key, the first one too, and waits', () => {
  const cs = {
    cam: [{ id: 'c1', t: 0 }, { id: 'c2', t: 2 }],
    tokens: { T1: [{ id: 'k1', t: 0 }, { id: 'k2', t: 3 }] },
    clips: [{ id: 'x1', t: 1, d: 1 }],
    waits: [1.5, 4],
  };
  assert.equal(deleteSelected(cs, { kind: 'cam', id: 'c1' }), true);
  assert.deepEqual(cs.cam.map((k) => k.id), ['c2']);
  assert.equal(deleteSelected(cs, { kind: 'cam', id: 'c2' }), true);
  assert.deepEqual(cs.cam, []);
  assert.equal(deleteSelected(cs, { kind: 'tokkey', tok: 'T1', id: 'k1' }), true);
  assert.deepEqual(cs.tokens.T1.map((k) => k.id), ['k2']);
  // The token's last key takes it out of the cutscene.
  assert.equal(deleteSelected(cs, { kind: 'tokkey', tok: 'T1', id: 'k2' }), true);
  assert.equal(cs.tokens.T1, undefined);
  assert.equal(deleteSelected(cs, { kind: 'wait', t: 1.5 }), true);
  assert.deepEqual(cs.waits, [4]);
  assert.equal(deleteSelected(cs, { kind: 'clip', id: 'x1' }), true);
  assert.deepEqual(cs.clips, []);
  assert.equal(deleteSelected(cs, { kind: 'wait', t: 9 }), false);
  assert.equal(deleteSelected(cs, null), false);
});

test('attachFx puts an effect on a token, and detaching leaves it where it shows', () => {
  const c = { type: 'fx', x: 10, y: 20 };
  assert.equal(attachFx(c, 'T1'), true);
  assert.equal(c.on, 'T1');
  assert.equal(attachFx(c, 'T1'), false);
  assert.equal(attachFx(c, '', { x: 300.4, y: 199.6 }), true);
  assert.equal(c.on, undefined);
  assert.deepEqual([c.x, c.y], [300, 200]);
  assert.equal(attachFx(c, ''), false);
  // Only effects follow tokens.
  assert.equal(attachFx({ type: 'img', x: 0, y: 0 }, 'T1'), false);
});

test('editorKey: Home stops and goes back to the start', () => {
  assert.equal(editorKey({ key: 'Home' }), 'stop');
  assert.equal(editorKey({ key: 'Home', field: true }), null);
});

test('fitPicture: a big picture fits 60% of the camera frame, a small one keeps its size', () => {
  assert.equal(fitPicture({ w: 4000, h: 3000 }, { w: 2000, h: 1000 }), 0.2);
  assert.equal(fitPicture({ w: 300, h: 200 }, { w: 2000, h: 1000 }), 1);
  assert.equal(fitPicture(null, { w: 2000, h: 1000 }), 1);
  assert.equal(fitPicture({ w: 100000, h: 100000 }, { w: 1000, h: 1000 }), 0.05);
});

test('clipFromPayload: pieces only land on a token', async () => {
  const { dropHint } = await import('../../scripts/shell/cutscene-editor-timeline.mjs');
  assert.equal(clipFromPayload('frag:shards', { t: 2 }), null);
  const c = clipFromPayload('frag:shards', { t: 2, on: 'T1' });
  assert.equal(c.type, 'frag');
  assert.equal(c.on, 'T1');
  assert.equal(c.frag.pattern, 'shards');
  assert.ok(Number.isInteger(c.frag.seed));
  assert.equal(clipFromPayload('frag:bogus', { t: 2, on: 'T1' }), null);
  assert.match(dropHint('frag:dust'), /token/);
});

test('clipFromPayload: world items need their target', async () => {
  const { dropHint } = await import('../../scripts/shell/cutscene-editor-timeline.mjs');
  assert.equal(clipFromPayload('world:prop', { t: 1 }), null);
  assert.deepEqual(clipFromPayload('world:prop', { t: 1, tile: 'TL' }), { type: 'prop', t: 1, d: 1.2, tile: 'TL', damage: 'bludgeoning' });
  assert.equal(clipFromPayload('world:light', { t: 1 }), null);
  assert.deepEqual(clipFromPayload('world:light', { t: 1, light: 'L' }), { type: 'light', t: 1, d: 1.5, light: 'L', turn: 'off' });
  assert.deepEqual(clipFromPayload('wx:rain', { t: 2 }), { type: 'wx', t: 2, d: 6, weather: 'rain', strength: 0.7 });
  assert.equal(clipFromPayload('wx:lava', { t: 2 }), null);
  assert.match(dropHint('world:prop'), /prop/);
  assert.match(dropHint('world:light'), /light/);
});

test('deleteSelected: a sun key', () => {
  const cs = newCutscene('x');
  cs.sun = [{ id: 's1', t: 0, hour: 17, mode: 'glide' }, { id: 's2', t: 5, hour: 22, mode: 'glide' }];
  assert.equal(deleteSelected(cs, { kind: 'sun', id: 's2' }), true);
  assert.deepEqual(cs.sun.map((k) => k.id), ['s1']);
  assert.equal(deleteSelected(cs, { kind: 'sun', id: 'nope' }), false);
});

test('clipFromPayload: a finisher card dropped on a token plays it there, at its own length', () => {
  const c = clipFromPayload('fin:launch', { t: 2, on: 'G' });
  assert.equal(c.type, 'fin');
  assert.equal(c.on, 'G');
  assert.equal(c.finisher, 'launch');
  assert.equal(c.effects, true);
  assert.ok(c.d > 1);
  assert.equal(clipFromPayload('fin:launch', { t: 2 }), null, 'needs a token');
  assert.equal(clipFromPayload('fin:nope', { t: 2, on: 'G' }), null);
});

// ---- The "Show me" tours: a made-up scene with made-up tokens, a practice cutscene that is never saved, and the GM's
// own scene and cutscene put back ----
import { startCutsceneTour } from '../../scripts/shell/cutscene-editor.mjs';
const settle = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const tok = (id, name, x) => ({ id, name, visible: true, w: 100, h: 100, document: { name, x, y: 0, texture: {} } });
// The GM's scene s1 (Goblin, Archer) and fake practice-scene ops: making it, viewing a scene (the canvas then shows its
// tokens), dropping it.
function tourRig({ failMake = false } = {}) {
  const r = openRig();
  const writes = [];
  const own = globalThis.canvas.scene;
  // Saves land in the scene's flags, as Foundry's update would write them.
  own.update = async (data) => { for (const [k, v] of Object.entries(data)) { writes.push(`s1:${k}`); const path = k.split('.'); let o = own; for (const part of path.slice(0, -1)) o = (o[part] ??= {}); o[path.at(-1)] = structuredClone(v); } };
  const mine = [tok('T0', 'Goblin', 0), tok('T1', 'Archer', 100)];
  globalThis.canvas.tokens.placeables = mine;
  const practice = { id: 'p1', flags: {}, update: async (data) => { writes.push(`p1:${Object.keys(data)[0]}`); } };
  const log = [];
  const ops = {
    make: async () => { log.push('make'); if (failMake) throw new Error('no'); return practice; },
    go: async (scene) => {
      log.push(`go:${scene.id}`);
      globalThis.canvas.scene = scene;
      globalThis.canvas.tokens.placeables = scene === practice ? [tok('P1', 'Brute', 1500), tok('P0', 'Aria', 1000)] : mine;
      return true;
    },
    drop: async (scene) => { log.push(`drop:${scene.id}`); },
    scene: (id) => (id === 's1' ? own : id === 'p1' ? practice : null),
  };
  return { ...r, writes, log, ops };
}

test('a tour runs on a made-up scene with made-up tokens and a practice cutscene, then puts the GM back', async () => {
  const r = tourRig();
  try {
    r.open();
    const api = () => r.api();
    const mine = api().cs.id;
    api().edit((cs) => { cs.waits.push(2); });
    api().select({ kind: 'wait', t: 2 });
    api().setTime(1.5);
    api().state.lib.tab = 'sound';
    let seen = null;
    const done = startCutsceneTour('finish', async (host, tour, cast) => {
      seen = { tour, cast, scene: globalThis.canvas.scene.id, id: api().cs.id, name: api().cs.name, list: Object.keys(api().state.all), undo: api().state.history.canUndo, t: api().state.t };
      const snap = host.snapshot();
      api().edit((cs) => { cs.waits.push(4); });
      assert.equal(host.practice(), true);
      host.restore(snap);
      assert.deepEqual(api().cs.waits, [], 'a step snapshot puts the practice back');
      api().edit((cs) => { cs.waits.push(5); });
      await settle(600); // past the editor's save delay
    }, r.ops);
    assert.ok(done instanceof Promise);
    await done;
    assert.deepEqual(seen.cast, { a: { id: 'P0', name: 'Aria' }, b: { id: 'P1', name: 'Brute' } });
    assert.deepEqual([seen.tour, seen.scene, seen.id, seen.name, seen.undo, seen.t], ['finish', 'p1', 'tour-practice', 'Practice', false, 0]);
    assert.deepEqual(seen.list, ['tour-practice'], 'only the practice in the list');
    assert.deepEqual(r.log, ['make', 'go:p1', 'go:s1', 'drop:p1']);
    assert.equal(r.writes.filter((k) => k.includes('tour-practice') || k.startsWith('p1')).length, 0, 'nothing written to the practice scene');
    assert.equal(globalThis.canvas.scene.id, 's1');
    assert.equal(api().cs.id, mine);
    assert.deepEqual(api().cs.waits, [2]);
    assert.equal(api().state.t, 1.5);
    assert.deepEqual(api().state.sel, { kind: 'wait', t: 2 });
    assert.equal(api().state.lib.tab, 'sound');
    assert.equal(api().state.history.canUndo, true, 'the GM\'s own undo steps come back');
    assert.equal(api().state.touring, false);
  } finally { r.done(); }
});

test('a practice scene that cannot be made leaves the GM where they were, with a warning', async () => {
  const r = tourRig({ failMake: true });
  const err = console.error; console.error = () => {};
  try {
    r.open();
    const mine = r.api().cs.id;
    let ran = 0;
    await startCutsceneTour('first', async () => { ran++; }, r.ops);
    assert.equal(ran, 0);
    assert.match(r.warned.at(-1), /practice scene/i);
    assert.equal(globalThis.canvas.scene.id, 's1');
    assert.equal(r.api().cs.id, mine);
    assert.equal(r.api().state.touring, false);
  } finally { console.error = err; r.done(); }
});

test('only one tour runs at a time', async () => {
  const r = tourRig();
  try {
    r.open();
    let ran = 0, release;
    const done = startCutsceneTour('first', () => new Promise((ok) => { ran++; release = ok; }), r.ops);
    await settle(20);
    assert.equal(startCutsceneTour('first', async () => { ran++; }, r.ops), null);
    release();
    await done;
    assert.equal(ran, 1);
  } finally { r.done(); }
});

test('closing the editor mid-tour stops the tour and still takes the GM back', async () => {
  const r = tourRig();
  try {
    r.open();
    let aborted = false;
    const done = startCutsceneTour('first', (host) => new Promise((ok) => { host.signal.addEventListener('abort', () => { aborted = true; ok(); }); }), r.ops);
    await settle(20);
    r.api().edit((cs) => { cs.waits.push(3); });
    closeCutsceneEditor();
    await done;
    assert.equal(aborted, true);
    assert.deepEqual(r.log, ['make', 'go:p1', 'go:s1', 'drop:p1']);
    assert.equal(r.writes.filter((k) => k.includes('tour-practice') || k.startsWith('p1')).length, 0);
    assert.equal(editorOpen(), true, 'back in the editor on the GM\'s scene');
  } finally { r.done(); }
});

// The tour runs inside a tour session (shell/tour-session.mjs), so this screen does the practice scene's GM work itself
// (shell/tour-acting.mjs) even when another GM is the active one; the session ends once the scene is dropped.
import { isTouring, tourOwner, beginTour, endTour } from '../../scripts/shell/tour-session.mjs';
const sessionLog = (r) => {
  const seen = [];
  for (const k of ['make', 'go', 'drop']) { const op = r.ops[k]; r.ops[k] = async (...a) => { seen.push(`${k}:${isTouring()}`); return op(...a); }; }
  return seen;
};

test('a tour begins its session once the practice scene is made, before it shows, and ends it after the cleanup', async () => {
  const r = tourRig();
  try {
    r.open();
    const seen = sessionLog(r);
    let during = null;
    await startCutsceneTour('first', async () => { during = { touring: isTouring(), owner: tourOwner() }; }, r.ops);
    assert.deepEqual(during, { touring: true, owner: 'gm' }, 'the tour shows inside the session, owned by this user');
    assert.deepEqual(seen, ['make:false', 'go:true', 'go:true', 'drop:true'], 'begun after make; the scene is dropped before it ends');
    assert.equal(isTouring(), false, 'ended after the cleanup');
  } finally { endTour(); r.done(); }
});

test('a step that throws still ends the session; a scene never made never begins one', async () => {
  const err = console.error; console.error = () => {};
  const r = tourRig();
  try {
    r.open();
    await startCutsceneTour('first', async () => { assert.equal(isTouring(), true); throw new Error('a step broke'); }, r.ops);
    assert.deepEqual(r.log, ['make', 'go:p1', 'go:s1', 'drop:p1']);
    assert.equal(isTouring(), false, 'ended on the error path too');
  } finally { endTour(); r.done(); }
  const f = tourRig({ failMake: true });
  try {
    f.open();
    const seen = sessionLog(f);
    await startCutsceneTour('first', async () => {}, f.ops);
    assert.deepEqual(seen, ['make:false'], 'never begun');
    assert.equal(isTouring(), false);
  } finally { console.error = err; endTour(); f.done(); }
});

test('a tour session already running (a welcome tour) is left running after a cutscene tour', async () => {
  const r = tourRig();
  try {
    r.open();
    beginTour('welcome');
    await startCutsceneTour('first', async () => { assert.equal(tourOwner(), 'welcome'); }, r.ops);
    assert.equal(tourOwner(), 'welcome', 'not ended by the cutscene tour');
  } finally { endTour(); r.done(); }
});
