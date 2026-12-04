import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hitTest, frameFromBox, resizeFrame, frameRect, camFromRect, camFromView, frameLabel, movedEnough, boxBigEnough,
  canvasEdit, cursorFor,
} from '../../scripts/shell/cutscene-canvas-edit.mjs';
import { viewFor, EDITOR_INSETS } from '../../scripts/shell/cutscene-editor-timeline.mjs';
import { newCutscene, setCamKey } from '../../scripts/engines/cutscene/cutscene-model.mjs';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

// A 1000 x 500 frame at (0, 0), seen at scale 1: handles 10 px, edge band 8 px.
const FRAME = { x: 0, y: 0, w: 1000, h: 500 };
const scene = (extra = {}) => ({ frame: FRAME, handlesPx: 10, edgePx: 8, labelRect: { x: 0, y: -26, w: 200, h: 24 }, tokens: [], objects: [], ...extra });

// ---- hitTest: the spec's hit order ----
test('hitTest: a corner handle beats the edge band', () => {
  assert.deepEqual(hitTest({ x: 3, y: 2 }, scene(), 1), { kind: 'handle', corner: 'nw' });
  assert.deepEqual(hitTest({ x: 1004, y: 497 }, scene(), 1), { kind: 'handle', corner: 'se' });
  assert.deepEqual(hitTest({ x: 998, y: -5 }, scene(), 1), { kind: 'handle', corner: 'ne' });
  assert.deepEqual(hitTest({ x: -6, y: 503 }, scene(), 1), { kind: 'handle', corner: 'sw' });
});

test('hitTest: the edge band and the label beat a token', () => {
  const tokens = [{ id: 'T', x: 480, y: -50, w: 100, h: 100 }];
  assert.deepEqual(hitTest({ x: 500, y: 3 }, scene({ tokens }), 1), { kind: 'edge' });
  const under = [{ id: 'T', x: 20, y: -40, w: 100, h: 100 }];
  assert.deepEqual(hitTest({ x: 60, y: -15 }, scene({ tokens: under }), 1), { kind: 'edge' });
  // Away from the edge, the token.
  assert.deepEqual(hitTest({ x: 530, y: 40 }, scene({ tokens }), 1), { kind: 'token', id: 'T' });
});

test('hitTest: a token beats a clip, and a clip beats empty map', () => {
  const tokens = [{ id: 'T', x: 400, y: 200, w: 100, h: 100 }];
  const objects = [{ id: 'C', x: 380, y: 180, w: 200, h: 200 }];
  assert.deepEqual(hitTest({ x: 450, y: 250 }, scene({ tokens, objects }), 1), { kind: 'token', id: 'T' });
  assert.deepEqual(hitTest({ x: 390, y: 190 }, scene({ tokens, objects }), 1), { kind: 'clip', id: 'C' });
  assert.deepEqual(hitTest({ x: 700, y: 300 }, scene({ tokens, objects }), 1), { kind: 'empty' });
});

test('hitTest: the top-most token and clip win (lists run bottom to top)', () => {
  const tokens = [{ id: 'A', x: 0, y: 100, w: 100, h: 100 }, { id: 'B', x: 50, y: 100, w: 100, h: 100 }];
  const objects = [{ id: 'C', x: 300, y: 100, w: 100, h: 100 }, { id: 'D', x: 350, y: 100, w: 100, h: 100 }];
  assert.deepEqual(hitTest({ x: 75, y: 150 }, scene({ tokens }), 1), { kind: 'token', id: 'B' });
  assert.deepEqual(hitTest({ x: 375, y: 150 }, scene({ objects }), 1), { kind: 'clip', id: 'D' });
});

test('hitTest: handle and band sizes are screen pixels, so zoomed out they cover more map', () => {
  // At scale 0.5, 10 screen px is 20 map px.
  assert.deepEqual(hitTest({ x: 18, y: 18 }, scene(), 0.5), { kind: 'handle', corner: 'nw' });
  assert.deepEqual(hitTest({ x: 18, y: 18 }, scene(), 1), { kind: 'empty' });
  assert.deepEqual(hitTest({ x: 500, y: 14 }, scene(), 0.5), { kind: 'edge' });
  assert.deepEqual(hitTest({ x: 500, y: 14 }, scene(), 1), { kind: 'empty' });
});

test('hitTest: inside the frame away from its edge is empty map (a box can zoom into it)', () => {
  assert.deepEqual(hitTest({ x: 500, y: 250 }, scene(), 1), { kind: 'empty' });
  // No frame at all: tokens and clips still hit.
  assert.deepEqual(hitTest({ x: 5, y: 5 }, { frame: null, tokens: [{ id: 'T', x: 0, y: 0, w: 10, h: 10 }] }, 1), { kind: 'token', id: 'T' });
});

// ---- frameFromBox ----
test('frameFromBox: centres on the box and fits its larger side (by the screen aspect)', () => {
  const screen = [2000, 1000];
  // Wide box: 400 x 100 -> the width decides: scale 2000 / 400 = 5 (no limits).
  const wide = frameFromBox({ x: 100, y: 100 }, { x: 500, y: 200 }, screen, { min: 0.1, max: 10 });
  near(wide.x, 300); near(wide.y, 150); near(wide.scale, 5);
  // Tall box: 100 x 400, either corner order -> the height decides: 1000 / 400 = 2.5.
  const tall = frameFromBox({ x: 200, y: 500 }, { x: 100, y: 100 }, screen, { min: 0.1, max: 10 });
  near(tall.x, 150); near(tall.y, 300); near(tall.scale, 2.5);
  // The frame it makes holds the whole box.
  const r = frameRect(tall, screen);
  assert.ok(r.w >= 100 - 1e-9 && r.h >= 400 - 1e-9);
});

test('frameFromBox: clamps to the zoom limits', () => {
  const screen = [2000, 1000];
  near(frameFromBox({ x: 0, y: 0 }, { x: 10, y: 10 }, screen, { min: 0.2, max: 3 }).scale, 3);
  near(frameFromBox({ x: 0, y: 0 }, { x: 100000, y: 10 }, screen, { min: 0.2, max: 3 }).scale, 0.2);
});

// ---- resizeFrame ----
test('resizeFrame: dragging a corner keeps the opposite corner fixed and the aspect', () => {
  const f = { x: 100, y: 100, w: 400, h: 200 };
  const se = resizeFrame(f, 'se', { x: 700, y: 350 }, 2);
  assert.deepEqual([se.x, se.y], [100, 100]);
  near(se.w, 600); near(se.h, 300);
  const nw = resizeFrame(f, 'nw', { x: 300, y: 250 }, 2);
  near(nw.x + nw.w, 500); near(nw.y + nw.h, 300);
  near(nw.w, 200); near(nw.h, 100);
  const ne = resizeFrame(f, 'ne', { x: 900, y: 0 }, 2);
  near(ne.x, 100); near(ne.y + ne.h, 300); near(ne.w / ne.h, 2);
  const sw = resizeFrame(f, 'sw', { x: -100, y: 0 }, 2);
  near(sw.x + sw.w, 500); near(sw.y, 100); near(sw.w, 600); near(sw.w / sw.h, 2);
});

test('resizeFrame: past the fixed corner it does not flip, and never goes to nothing', () => {
  const f = { x: 100, y: 100, w: 400, h: 200 };
  const r = resizeFrame(f, 'se', { x: 100, y: 100 }, 2);
  assert.ok(r.w > 0 && r.h > 0);
  near(r.x, 100); near(r.y, 100);
});

// ---- The frame convention: frameRect / camFromRect match viewFor ----
test('frameRect: the frame is the screen size over the key scale, centred on the key', () => {
  const r = frameRect({ x: 1000, y: 600, scale: 2 }, [1920, 1080]);
  near(r.w, 960); near(r.h, 540); near(r.x, 520); near(r.y, 330);
  const back = camFromRect(r, [1920, 1080]);
  near(back.x, 1000); near(back.y, 600); near(back.scale, 2);
});

test('frameRect: Player view fits exactly this frame into the middle rectangle', () => {
  const screen = [1920, 1080];
  const cam = { x: 1000, y: 600, scale: 1.5 };
  const v = viewFor(cam, { view: 'pl', screen });
  const midW = screen[0] - EDITOR_INSETS.left - EDITOR_INSETS.right;
  const midH = screen[1] - EDITOR_INSETS.top - EDITOR_INSETS.bottom;
  const r = frameRect(cam, screen);
  // On the GM's screen the frame is r.w * v.scale wide: it fills the middle on its limiting side, never more.
  assert.ok(r.w * v.scale <= midW + 1e-6 && r.h * v.scale <= midH + 1e-6);
  assert.ok(Math.abs(r.w * v.scale - midW) < 1e-6 || Math.abs(r.h * v.scale - midH) < 1e-6);
});

test('camFromView: undoes viewFor in both views', () => {
  const screen = [1920, 1080];
  const cam = { x: 1234, y: 567, scale: 0.8 };
  for (const view of ['dir', 'pl']) {
    const back = camFromView(viewFor(cam, { view, screen }), { view, screen });
    near(back.x, cam.x); near(back.y, cam.y); near(back.scale, cam.scale);
  }
});

// ---- Small rules ----
test('frameLabel: names the key at the playhead, or invites a drag', () => {
  const cs = newCutscene('x');
  assert.equal(frameLabel(cs, 2), '🎥 Camera at 2.0s (drag to add a key)');
  setCamKey(cs, 2, { x: 0, y: 0, scale: 1 });
  assert.equal(frameLabel(cs, 2.03), '🎥 Camera key at 2.0s');
});

test('movedEnough and boxBigEnough: a press is a click under about 4 px; a box needs 12 screen px a side', () => {
  assert.equal(movedEnough({ x: 0, y: 0 }, { x: 3, y: 0 }), false);
  assert.equal(movedEnough({ x: 0, y: 0 }, { x: 4, y: 1 }), true);
  assert.equal(boxBigEnough({ x: 0, y: 0 }, { x: 100, y: 5 }, 1), false);
  assert.equal(boxBigEnough({ x: 0, y: 0 }, { x: 100, y: 50 }, 0.1), false);
  assert.equal(boxBigEnough({ x: 0, y: 0 }, { x: 100, y: 50 }, 1), true);
});

test('canvasEdit: without a canvas it starts and tears down quietly', () => {
  const plug = canvasEdit({ state: null, insets: EDITOR_INSETS });
  assert.equal(typeof plug.destroy, 'function');
  assert.equal(typeof plug.paint, 'function');
  plug.paint({ camera: null, tokens: {}, objects: [] });
  plug.hidden(true);
  plug.destroy();
});

// ---- The plug-in against a stub canvas: gestures become edits ----
function rig({ tokens = [], clips = [] } = {}) {
  const handlers = new Map();
  const win = {
    addEventListener(type, fn, opts) { handlers.set(`${type}|${!!opts}`, fn); },
    removeEventListener(type, fn, opts) { if (handlers.get(`${type}|${!!opts}`) === fn) handlers.delete(`${type}|${!!opts}`); },
  };
  const view = { style: {}, setPointerCapture() {}, hasPointerCapture: () => false, releasePointerCapture() {} };
  const placeables = tokens.map((t) => ({ id: t.id, w: 100, h: 100, visible: true, document: { x: t.x, y: t.y, sort: 0 }, getSnappedPosition: (p) => ({ x: Math.round(p.x / 100) * 100, y: Math.round(p.y / 100) * 100 }) }));
  const saved = { window: globalThis.window, canvas: globalThis.canvas };
  globalThis.window = win;
  globalThis.canvas = {
    ready: true, app: { view }, screenDimensions: [2000, 1000], dimensions: { scale: { min: 0.1, max: 3 } },
    stage: { scale: { x: 1 }, pivot: { x: 1000, y: 500 } },
    canvasCoordinatesFromClient: (p) => ({ x: p.x, y: p.y }),
    tokens: { placeables, get: (id) => placeables.find((p) => p.id === id) },
  };
  const cs = newCutscene('rig');
  cs.clips.push(...clips);
  const state = { cs, t: 1, view: 'dir', sel: null, hidden: false, follow: true };
  const log = { keys: [], ended: [], drops: [], dropped: [] };
  const api = {
    state, cs, insets: EDITOR_INSETS,
    stage: () => ({ objectAt: () => null, missing: new Set() }),
    edit: (fn, key) => { fn(cs); log.keys.push(key); return true; },
    endGesture: (key) => log.ended.push(key),
    select: (s) => { state.sel = s; },
    hint() {}, holdView() {},
    dropGesture: (key) => { log.dropped.push(key); return true; },
    addClipFromPayload: (payload, at) => { log.drops.push({ payload, at }); return { id: 'n', type: 'fx' }; },
  };
  const plug = canvasEdit(api);
  const ev = (o) => ({ target: view, button: 0, buttons: 1, pointerId: 1, shiftKey: false, stopImmediatePropagation() {}, preventDefault() {}, ...o });
  const fire = (type, o, capture = true) => handlers.get(`${type}|${capture}`)?.(ev(o));
  const drag = (from, to, extra = {}) => {
    fire('pointerdown', { clientX: from.x, clientY: from.y });
    fire('pointermove', { clientX: to.x, clientY: to.y, ...extra });
    fire('pointerup', { clientX: to.x, clientY: to.y, buttons: 0 });
  };
  const done = () => { plug.destroy(); globalThis.window = saved.window; globalThis.canvas = saved.canvas; };
  return { cs, state, log, plug, fire, drag, handlers, done, view };
}

test('canvasEdit: a box on empty map sets a camera key at the playhead, one undo step', () => {
  const r = rig();
  try {
    r.drag({ x: 100, y: 100 }, { x: 500, y: 200 });
    assert.equal(r.cs.cam.length, 1);
    assert.deepEqual([r.cs.cam[0].t, r.cs.cam[0].x, r.cs.cam[0].y, r.cs.cam[0].scale], [1, 300, 150, 3]);
    assert.equal(new Set(r.log.keys).size, 1);
    assert.deepEqual(r.state.sel, { kind: 'cam', id: r.cs.cam[0].id });
  } finally { r.done(); }
});

test('canvasEdit: a press without movement on empty map does nothing', () => {
  const r = rig();
  try {
    r.drag({ x: 100, y: 100 }, { x: 102, y: 101 });
    assert.equal(r.cs.cam.length, 0);
    assert.equal(r.log.keys.length, 0);
  } finally { r.done(); }
});

test('canvasEdit: dragging the frame edge slides it; a corner sizes it about the opposite corner', () => {
  const r = rig();
  try {
    setCamKey(r.cs, 1, { x: 1000, y: 500, scale: 1 }); // frame 0..2000 x 0..1000
    r.drag({ x: 1000, y: 3 }, { x: 1100, y: 53 });
    assert.deepEqual([r.cs.cam[0].x, r.cs.cam[0].y, r.cs.cam[0].scale], [1100, 550, 1]);
    // Frame now 100..2100 x 50..1050: drag the se corner in to x 1100 -> width 1000, nw corner stays.
    r.drag({ x: 2100, y: 1050 }, { x: 1100, y: 500 });
    assert.deepEqual([r.cs.cam[0].x, r.cs.cam[0].y, r.cs.cam[0].scale], [600, 300, 2]);
    assert.equal(r.cs.cam.length, 1);
  } finally { r.done(); }
});

test('canvasEdit: a token drag sets its key, snapped; Shift is free; a still press selects it', () => {
  const r = rig({ tokens: [{ id: 'T', x: 1000, y: 400 }] });
  try {
    r.drag({ x: 1050, y: 450 }, { x: 1080, y: 450 });
    assert.deepEqual(r.state.sel, { kind: 'tok', tok: 'T' });
    assert.deepEqual(r.cs.tokens.T.map((k) => [k.t, k.x, k.y]), [[1, 1000, 400]]);
    r.drag({ x: 1050, y: 450 }, { x: 1287, y: 463 });
    assert.deepEqual(r.cs.tokens.T.map((k) => [k.x, k.y]), [[1200, 400]]);
    // The stage now holds the token at its key: presses find it there.
    r.plug.paint({ camera: null, tokens: { T: { x: 1200, y: 400, alpha: 1 } }, objects: [] });
    r.drag({ x: 1250, y: 450 }, { x: 1287, y: 463 }, { shiftKey: true });
    assert.deepEqual(r.cs.tokens.T.map((k) => [k.x, k.y]), [[1237, 413]]);
    r.state.sel = null;
    r.drag({ x: 1250, y: 450 }, { x: 1251, y: 450 });
    assert.deepEqual(r.state.sel, { kind: 'tok', tok: 'T' });
    assert.deepEqual(r.cs.tokens.T.map((k) => [k.x, k.y]), [[1237, 413]]);
  } finally { r.done(); }
});

test('canvasEdit: an effect marker drags its clip x/y; one on a token does not move', () => {
  const r = rig({ tokens: [{ id: 'T', x: 1500, y: 400 }], clips: [
    { id: 'F', type: 'fx', t: 0, d: 5, source: 'animater', recipe: 'r', x: 600, y: 600 },
    { id: 'G', type: 'fx', t: 0, d: 5, source: 'animater', recipe: 'r', x: 0, y: 0, on: 'T' },
  ] });
  try {
    r.drag({ x: 605, y: 600 }, { x: 705, y: 650 });
    assert.deepEqual(r.state.sel, { kind: 'clip', id: 'F' });
    const f = r.cs.clips.find((c) => c.id === 'F');
    assert.deepEqual([f.x, f.y], [700, 650]);
  } finally { r.done(); }
});

test('canvasEdit: Player view takes no presses; a library drop lands on the token under it', () => {
  const r = rig({ tokens: [{ id: 'T', x: 1000, y: 400 }] });
  try {
    r.state.view = 'pl';
    r.drag({ x: 100, y: 100 }, { x: 500, y: 200 });
    assert.equal(r.cs.cam.length, 0);
    r.state.view = 'dir';
    r.fire('drop', { clientX: 1040, clientY: 460, dataTransfer: { getData: () => 'fx:Fireball' } });
    assert.deepEqual(r.log.drops, [{ payload: 'fx:Fireball', at: { t: 1, x: 1040, y: 460, on: 'T' } }]);
    // Foundry's own drags (JSON) are left alone.
    r.fire('drop', { clientX: 10, clientY: 10, dataTransfer: { getData: () => '{"type":"Actor"}' } });
    assert.equal(r.log.drops.length, 1);
  } finally { r.done(); }
});

test('canvasEdit: destroy removes every listener', () => {
  const r = rig();
  assert.ok(r.handlers.size >= 4);
  r.done();
  assert.equal(r.handlers.size, 0);
});

test('resizeFrame: a straight vertical corner drag sizes the frame by its height', () => {
  const f = { x: 0, y: 0, w: 2000, h: 1000 };
  // se corner pulled straight down by 500: height 1500, width follows the aspect.
  const r = resizeFrame(f, 'se', { x: 0, y: 1500 }, 2);
  assert.deepEqual([r.x, r.y, r.w, r.h], [0, 0, 3000, 1500]);
  // nw corner pulled straight up: the se corner stays put.
  const u = resizeFrame(f, 'nw', { x: 2000, y: -500 }, 2);
  assert.deepEqual([u.x + u.w, u.y + u.h, u.w, u.h], [2000, 1000, 3000, 1500]);
});

test('cursorFor: corners size diagonally, the edge moves, tokens and clips grab, empty map draws', () => {
  assert.equal(cursorFor({ kind: 'handle', corner: 'nw' }), 'nwse-resize');
  assert.equal(cursorFor({ kind: 'handle', corner: 'se' }), 'nwse-resize');
  assert.equal(cursorFor({ kind: 'handle', corner: 'ne' }), 'nesw-resize');
  assert.equal(cursorFor({ kind: 'handle', corner: 'sw' }), 'nesw-resize');
  assert.equal(cursorFor({ kind: 'edge' }), 'move');
  assert.equal(cursorFor({ kind: 'token', id: 'T' }), 'grab');
  assert.equal(cursorFor({ kind: 'clip', id: 'C' }, true), 'grabbing');
  assert.equal(cursorFor({ kind: 'empty' }), 'crosshair');
  assert.equal(cursorFor(null), 'crosshair');
});

test('canvasEdit: hovering the board shows what a press would do; Player view and hiding clear it', () => {
  const r = rig({ tokens: [{ id: 'T', x: 1000, y: 400 }] });
  try {
    setCamKey(r.cs, 1, { x: 1000, y: 500, scale: 1 }); // frame 0..2000 x 0..1000
    const hover = (x, y) => r.fire('pointermove', { clientX: x, clientY: y, buttons: 0 }, false);
    hover(2, 2);
    assert.equal(r.view.style.cursor, 'nwse-resize');
    hover(1998, 2);
    assert.equal(r.view.style.cursor, 'nesw-resize');
    hover(1000, 3);
    assert.equal(r.view.style.cursor, 'move');
    hover(1050, 450);
    assert.equal(r.view.style.cursor, 'grab');
    hover(500, 700);
    assert.equal(r.view.style.cursor, 'crosshair');
    r.state.view = 'pl';
    hover(500, 700);
    assert.equal(r.view.style.cursor, '');
    r.state.view = 'dir';
    hover(500, 700);
    r.plug.hidden(true);
    assert.equal(r.view.style.cursor, '');
  } finally { r.done(); }
});

test('canvasEdit: a cancelled box sets no camera key; a release outside the browser still does', () => {
  const r = rig();
  try {
    r.fire('pointerdown', { clientX: 100, clientY: 100 });
    r.fire('pointermove', { clientX: 500, clientY: 200 });
    r.fire('pointercancel', {});
    assert.equal(r.cs.cam.length, 0);
    // Let go outside the window: the next move arrives with no button down, and the box counts.
    r.fire('pointerdown', { clientX: 100, clientY: 100 });
    r.fire('pointermove', { clientX: 500, clientY: 200 });
    r.fire('pointermove', { clientX: 500, clientY: 200, buttons: 0 });
    assert.equal(r.cs.cam.length, 1);
  } finally { r.done(); }
});

test('canvasEdit: cancelGesture (Escape) ends a drag as lost and asks the editor to take its step back', () => {
  const r = rig({ tokens: [{ id: 'T', x: 1000, y: 400 }] });
  try {
    assert.equal(r.plug.cancelGesture(), false);
    r.fire('pointerdown', { clientX: 1050, clientY: 450 });
    r.fire('pointermove', { clientX: 1287, clientY: 463 });
    const key = r.log.keys.at(-1);
    assert.equal(r.plug.cancelGesture(), true);
    assert.deepEqual(r.log.dropped, [key]);
    // The gesture is over: later moves do nothing.
    const n = r.log.keys.length;
    r.fire('pointermove', { clientX: 1500, clientY: 463 });
    assert.equal(r.log.keys.length, n);
    // A box cancelled mid-draw sets no key.
    r.fire('pointerdown', { clientX: 100, clientY: 100 });
    r.fire('pointermove', { clientX: 500, clientY: 200 });
    r.plug.cancelGesture();
    assert.equal(r.cs.cam.length, 0);
  } finally { r.done(); }
});

test('hitTest: the marker of an effect on a token wins over that token', () => {
  const tokens = [{ id: 'T1', x: 0, y: 0, w: 100, h: 100 }];
  const objects = [{ id: 'f1', x: 85, y: 15, r: 20, top: true }, { id: 'f2', x: 50, y: 50, r: 20 }];
  assert.deepEqual(hitTest({ x: 85, y: 15 }, { tokens, objects }), { kind: 'clip', id: 'f1' });
  // A plain marker under a token still loses to the token.
  assert.deepEqual(hitTest({ x: 50, y: 50 }, { tokens, objects }), { kind: 'token', id: 'T1' });
});
