import test from "node:test";
import assert from "node:assert/strict";
import { stageAt, pickTopmost, createStage, mediaTarget, speakerLabel, PLACING_ALPHA } from "../../scripts/shell/cutscene-stage.mjs";
import { newCutscene } from "../../scripts/engines/cutscene/cutscene-model.mjs";

const base = () => {
  const cs = newCutscene("T");
  cs.cam = [{ id: "c1", t: 0, x: 100, y: 200, scale: 0.5, mode: "cut", glide: 0 }];
  return cs;
};
const text = (o = {}) => ({ id: "tx", type: "text", t: 1, d: 3, text: "Hello", x: 10, y: 20, font: "title", size: 50, color: "#fff", anim: "fade", ...o });
const fx = (o = {}) => ({ id: "fx", type: "fx", source: "jb2a", file: "a/b.webm", t: 2, d: 2, x: 5, y: 6, scale: 1.5, loop: true, ...o });

test("camera comes from cameraAt, null when there are no keys", () => {
  assert.deepEqual(stageAt(base(), 1, { tokens: new Set() }).camera, { x: 100, y: 200, scale: 0.5 });
  assert.equal(stageAt(newCutscene("E"), 1, { tokens: new Set() }).camera, null);
});

test("a token without keys is left out, and so is one that is gone", () => {
  const cs = base();
  cs.tokens.a = [{ id: "k", t: 0, x: 1, y: 2, hidden: false }];
  cs.tokens.gone = [{ id: "k2", t: 0, x: 1, y: 2, hidden: false }];
  const s = stageAt(cs, 0, { tokens: new Set(["a", "b"]) });
  assert.deepEqual(Object.keys(s.tokens), ["a"]);
  assert.deepEqual(s.tokens.a, { x: 1, y: 2, alpha: 1 });
});

test("hidden token: alpha 0 for players, 0.3 for the GM", () => {
  const cs = base();
  cs.tokens.a = [{ id: "k", t: 0, x: 1, y: 2, hidden: true }];
  assert.equal(stageAt(cs, 0, { tokens: new Set(["a"]), gm: false }).tokens.a.alpha, 0);
  assert.equal(stageAt(cs, 0, { tokens: new Set(["a"]), gm: true }).tokens.a.alpha, 0.3);
});

test("a text clip is absent outside its window, present inside with look and fade", () => {
  const cs = base();
  cs.clips = [text({ anim: "type" })];
  const none = (t) => stageAt(cs, t, { tokens: new Set() }).objects;
  assert.equal(none(0.5).length, 0);
  assert.equal(none(4).length, 0);
  const [o] = none(1.5);
  assert.equal(o.id, "tx");
  assert.equal(o.type, "text");
  assert.equal(o.text, "Hello".slice(0, 11));
  cs.clips = [text()];
  const [f] = stageAt(cs, 1.175, { tokens: new Set() }).objects;
  assert.ok(Math.abs(f.alpha - 0.5) < 1e-9);
  assert.equal(f.scale, 1);
});

test("text px follows the camera width: size * (screenWidth / scale) / 1000", () => {
  const cs = base();
  cs.clips = [text()];
  const [o] = stageAt(cs, 2, { tokens: new Set(), screenWidth: 1000 }).objects;
  assert.equal(o.size, 50 * (1000 / 0.5) / 1000);
  assert.equal(o.font, "title");
  assert.equal(o.color, "#fff");
  const [d] = stageAt(cs, 2, { tokens: new Set() }).objects;
  assert.equal(d.size, 50 * (1920 / 0.5) / 1000);
});

test("a JB2A clip on a token follows that token's stage position", () => {
  const cs = base();
  cs.tokens.a = [{ id: "k1", t: 0, x: 0, y: 0, hidden: false }, { id: "k2", t: 4, x: 400, y: 200, hidden: false }];
  cs.clips = [fx({ on: "a" })];
  const s = stageAt(cs, 2, { tokens: new Set(["a"]) });
  const [o] = s.objects;
  assert.equal(o.x, s.tokens.a.x);
  assert.equal(o.y, s.tokens.a.y);
  assert.equal(o.on, "a");
  assert.equal(o.type, "video");
});

test("a clip on a gone token is skipped", () => {
  const cs = base();
  cs.clips = [fx({ on: "a" })];
  assert.equal(stageAt(cs, 2.5, { tokens: new Set() }).objects.length, 0);
});

test("mediaTime is t minus the clip start; file, scale and loop come through", () => {
  const cs = base();
  cs.clips = [fx()];
  const [o] = stageAt(cs, 3.25, { tokens: new Set() }).objects;
  assert.equal(o.mediaTime, 1.25);
  assert.equal(o.file, "a/b.webm");
  assert.equal(o.scale, 1.5);
  assert.equal(o.loop, true);
  assert.deepEqual([o.x, o.y], [5, 6]);
});

test("animater recipe clips and sounds are fired, not stage objects", () => {
  const cs = base();
  cs.clips = [fx({ source: "animater", recipe: "boom", file: undefined }), { id: "s", type: "sound", t: 2, d: 2, file: "x.ogg", volume: 1, fadeOut: 0 }];
  assert.equal(stageAt(cs, 2.5, { tokens: new Set() }).objects.length, 0);
});

test("a picture is an img object; a video file picture is a video object", () => {
  const cs = base();
  cs.clips = [
    { id: "p", type: "img", t: 0, d: 5, file: "a.png", x: 1, y: 2, scale: 2 },
    { id: "v", type: "img", t: 0, d: 5, file: "a.WEBM", x: 1, y: 2, scale: 2 },
  ];
  const [p, v] = stageAt(cs, 2, { tokens: new Set() }).objects;
  assert.equal(p.type, "img");
  assert.equal(p.alpha, 1);
  assert.equal(v.type, "video");
  assert.equal(v.mediaTime, 2);
});

test("pickTopmost returns the last (top) box holding the point", () => {
  const boxes = [{ id: "a", x: 0, y: 0, width: 10, height: 10 }, { id: "b", x: 5, y: 5, width: 10, height: 10 }];
  assert.equal(pickTopmost(boxes, { x: 6, y: 6 }), "b");
  assert.equal(pickTopmost(boxes, { x: 1, y: 1 }), "a");
  assert.equal(pickTopmost(boxes, { x: 50, y: 1 }), null);
});

// ---- createStage with a fake canvas ----
function fakePixi() {
  class Node { constructor() { this.children = []; this.position = { set: (x, y) => { this.x = x; this.y = y; } }; this.scale = { set: (s) => { this.sx = s; } }; this.anchor = { set() {} }; this.alpha = 1; this.visible = true; this.destroyed = false; }
    addChild(c) { this.children.push(c); c.parent = this; return c; }
    removeChild(c) { this.children = this.children.filter((k) => k !== c); }
    destroy() { this.destroyed = true; this.parent?.removeChild(this); }
    getBounds() { return { x: 0, y: 0, width: 10, height: 10 }; } }
  class Container extends Node {}
  class Sprite extends Node { constructor(t) { super(); this.texture = t; } }
  class Text extends Node { constructor(text, style) { super(); this.text = text; this.style = style; } }
  class Graphics extends Node { clear() { return this; } beginFill() { return this; } drawRoundedRect() { return this; } endFill() { return this; } }
  class TextStyle { constructor(o) { Object.assign(this, o); } }
  return { Container, Sprite, Text, Graphics, TextStyle, UPDATE_PRIORITY: { NORMAL: 0 } };
}

function withFakeCanvas(loadTexture, fn) {
  const saved = { PIXI: globalThis.PIXI, canvas: globalThis.canvas, foundry: globalThis.foundry };
  const interfaceLayer = new (fakePixi().Container)();
  globalThis.PIXI = fakePixi();
  interfaceLayer.addChild = function (c) { this.children.push(c); c.parent = this; return c; };
  globalThis.canvas = { ready: true, interface: interfaceLayer, tokens: { get: () => null }, pan() {}, app: { ticker: { add() {}, remove() {} }, view: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) }, renderer: { screen: { width: 100 } } } };
  globalThis.foundry = { canvas: { loadTexture }, audio: {} };
  const restore = () => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } };
  return Promise.resolve(fn()).finally(restore);
}

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test("a picture that fails to load lands in stage.missing and nothing throws", async () => {
  await withFakeCanvas(async () => { throw new Error("404"); }, async () => {
    const cs = base();
    cs.clips = [{ id: "p", type: "img", t: 0, d: 5, file: "nope.png", x: 1, y: 2, scale: 1 }];
    const stage = createStage({});
    stage.paint(stageAt(cs, 1, { tokens: new Set() }), { playing: false });
    await wait();
    assert.ok(stage.missing.has("p"));
    stage.paint(stageAt(cs, 1.1, { tokens: new Set() }), { playing: false });
    assert.equal(stage.objectAt({ x: 5, y: 5 }), null);
    stage.release();
  });
});

test("a null texture counts as missing; a good one paints and objectAt finds it", async () => {
  const tex = { valid: true };
  await withFakeCanvas(async (src) => (src === "good.png" ? tex : null), async () => {
    const cs = base();
    cs.clips = [
      { id: "bad", type: "img", t: 0, d: 5, file: "bad.png", x: 1, y: 2, scale: 1 },
      { id: "ok", type: "img", t: 0, d: 5, file: "good.png", x: 1, y: 2, scale: 1 },
    ];
    const stage = createStage({});
    stage.paint(stageAt(cs, 1, { tokens: new Set() }), { playing: false });
    await wait();
    stage.paint(stageAt(cs, 1, { tokens: new Set() }), { playing: false });
    assert.deepEqual([...stage.missing], ["bad"]);
    assert.equal(stage.objectAt({ x: 5, y: 5 }), "ok");
    stage.release();
    assert.equal(globalThis.canvas.interface.children.length, 0);
  });
});

test("text paints without loading anything, and leaving its window removes it", async () => {
  await withFakeCanvas(async () => null, async () => {
    const cs = base();
    cs.clips = [text()];
    const stage = createStage({});
    stage.paint(stageAt(cs, 2, { tokens: new Set() }), { playing: false });
    assert.equal(stage.objectAt({ x: 5, y: 5 }), "tx");
    stage.paint(stageAt(cs, 9, { tokens: new Set() }), { playing: false });
    assert.equal(stage.objectAt({ x: 5, y: 5 }), null);
    stage.release();
  });
});

test("the module paints nothing and does not throw when there is no canvas", () => {
  const stage = createStage({});
  stage.paint(stageAt(base(), 1, { tokens: new Set() }), { playing: false });
  stage.fire(base(), 0, 1);
  stage.stopSounds();
  stage.release();
  assert.equal(stage.objectAt({ x: 1, y: 1 }), null);
});

test("mediaTarget wraps when looping and clamps at the last frame when not", () => {
  assert.equal(mediaTarget(7, 3, true), 1);
  assert.ok(mediaTarget(7, 3, false) < 3 && mediaTarget(7, 3, false) > 2.99);
  assert.equal(mediaTarget(2, NaN, true), 2);
});

// ---- videos on the fake canvas ----
function fakeVideoEnv(duration = 3) {
  const made = [];
  globalThis.document = { createElement: () => {
    const handlers = {};
    const v = { duration, paused: true, currentTime: 0, playCalls: 0, pauseCalls: 0, released: false,
      addEventListener(n, f) { handlers[n] = f; },
      play() { this.playCalls++; this.paused = false; return Promise.resolve(); },
      pause() { this.pauseCalls++; this.paused = true; },
      removeAttribute() { this.released = true; }, load() {},
      set src(_) { queueMicrotask(() => handlers.loadeddata?.()); } };
    made.push(v);
    return v;
  } };
  globalThis.PIXI.Texture = { from: () => ({ baseTexture: {}, destroy() {} }) };
  return made;
}

const videoCs = (over = {}) => {
  const cs = base();
  cs.clips = [fx({ t: 0, d: 10, loop: false, ...over })];
  return cs;
};

test("an ended once-only video holds its last frame: no play() again, no pile of seeks", async () => {
  await withFakeCanvas(async () => null, async () => {
    const made = fakeVideoEnv(3);
    const cs = videoCs();
    const stage = createStage({});
    stage.paint(stageAt(cs, 1, { tokens: new Set() }), { playing: true });
    await wait();
    stage.paint(stageAt(cs, 1, { tokens: new Set() }), { playing: true });
    const v = made[0];
    assert.equal(v.playCalls, 1);
    v.paused = true; // it ended on its own
    v.currentTime = 3;
    for (const t of [3.5, 4, 4.5, 5]) stage.paint(stageAt(cs, t, { tokens: new Set() }), { playing: true });
    assert.equal(v.playCalls, 1);
    assert.ok(v.paused);
    assert.ok(v.currentTime >= 2.99);
    stage.release();
  });
});

test("a canvas redraw (a new interface layer) disposes the old entries and repaints cleanly", async () => {
  await withFakeCanvas(async () => null, async () => {
    const made = fakeVideoEnv(3);
    const cs = videoCs({ loop: true });
    const stage = createStage({});
    stage.paint(stageAt(cs, 1, { tokens: new Set() }), { playing: false });
    await wait();
    stage.paint(stageAt(cs, 1, { tokens: new Set() }), { playing: false });
    assert.equal(made.length, 1);
    // the canvas redraws: a fresh interface layer, the old container gone with the old one
    const Container = globalThis.PIXI.Container;
    globalThis.canvas.interface = new Container();
    stage.paint(stageAt(cs, 1.1, { tokens: new Set() }), { playing: false });
    assert.ok(made[0].released, "the old video is released");
    assert.equal(made.length, 2, "the clip is rebuilt");
    await wait();
    stage.paint(stageAt(cs, 1.2, { tokens: new Set() }), { playing: false });
    assert.equal(globalThis.canvas.interface.children[0].children.length, 1);
    stage.release();
  });
});

test("an entry whose container was destroyed is rebuilt, not painted dead", async () => {
  await withFakeCanvas(async () => null, async () => {
    const cs = base();
    cs.clips = [text()];
    const stage = createStage({});
    stage.paint(stageAt(cs, 2, { tokens: new Set() }), { playing: false });
    globalThis.canvas.interface.children[0].children[0].destroy();
    stage.paint(stageAt(cs, 2.1, { tokens: new Set() }), { playing: false });
    assert.equal(globalThis.canvas.interface.children[0].children.length, 1);
    stage.release();
  });
});

// ---- Final review fixes ----
test("an unchanged camera is panned once; a frame without a camera forgets it, so the next one pans", async () => {
  await withFakeCanvas(async () => null, async () => {
    let pans = 0;
    globalThis.canvas.pan = () => { pans++; };
    const stage = createStage({});
    const cam = { x: 1, y: 2, scale: 1 };
    for (let i = 0; i < 4; i++) stage.paint({ camera: cam, tokens: {}, objects: [] });
    assert.equal(pans, 1);
    stage.paint({ camera: { ...cam, x: 3 }, tokens: {}, objects: [] });
    assert.equal(pans, 2);
    stage.paint({ camera: null, tokens: {}, objects: [] });
    stage.paint({ camera: { ...cam, x: 3 }, tokens: {}, objects: [] });
    assert.equal(pans, 3);
    stage.release();
  });
});

test("preload warms each distinct picture, video and sound once; the first clip takes the warmed video", async () => {
  const loaded = [];
  await withFakeCanvas(async (src) => { loaded.push(src); return { valid: true }; }, async () => {
    const made = fakeVideoEnv(3);
    const sounds = [];
    globalThis.foundry.audio = { AudioHelper: { preloadSound: async (src) => { sounds.push(src); } } };
    const cs = base();
    cs.clips = [
      { id: "p1", type: "img", t: 0, d: 5, file: "a.png", x: 1, y: 2, scale: 1 },
      { id: "p2", type: "img", t: 6, d: 5, file: "a.png", x: 1, y: 2, scale: 1 },
      fx({ id: "v1", t: 0, d: 5 }), fx({ id: "v2", t: 6, d: 5 }),
      { id: "r", type: "fx", source: "animater", recipe: "boom", t: 0, d: 2, x: 0, y: 0, scale: 1, loop: false },
      { id: "s1", type: "sound", t: 0, d: 2, file: "s.ogg", volume: 1, fadeOut: 0 },
      { id: "s2", type: "sound", t: 3, d: 2, file: "s.ogg", volume: 1, fadeOut: 0 },
    ];
    const stage = createStage({});
    await stage.preload(cs);
    assert.deepEqual(loaded, ["a.png"]);
    assert.equal(made.length, 1, "one video for the one video file");
    assert.deepEqual(sounds, ["s.ogg"]);
    stage.paint(stageAt(cs, 1, { tokens: new Set() }), { playing: false });
    assert.equal(made.length, 1, "the clip took the warmed video");
    stage.paint(stageAt(cs, 7, { tokens: new Set() }), { playing: false });
    assert.equal(made.length, 2, "a later clip loads its own");
    stage.release();
  });
});

test("preload never rejects; release drops warmed videos nobody took and stops the sounds", async () => {
  await withFakeCanvas(async () => { throw new Error("404"); }, async () => {
    const made = fakeVideoEnv(3);
    let stopped = 0;
    globalThis.foundry.audio = { AudioHelper: { play: async () => ({ stop() { stopped++; } }) } };
    const cs = base();
    cs.clips = [{ id: "p", type: "img", t: 0, d: 5, file: "nope.png", x: 1, y: 2, scale: 1 }, fx({ id: "v", t: 9, d: 2 }),
      { id: "s", type: "sound", t: 0.5, d: 4, file: "s.ogg", volume: 1, fadeOut: 0 }];
    const stage = createStage({});
    await stage.preload(cs);
    stage.fire(cs, 0, 1);
    stage.release();
    await wait();
    assert.ok(made[0].released, "the unused warmed video is let go");
    assert.equal(stopped, 1, "release stops what plays");
  });
});

test("boundsOf gives a shown clip's box on the map; pending counts files still loading; a rebuild clears missing", async () => {
  await withFakeCanvas(async () => { throw new Error("404"); }, async () => {
    const cs = base();
    cs.clips = [text({ id: "tx" }), { id: "p", type: "img", t: 0, d: 5, file: "nope.png", x: 1, y: 2, scale: 1 }];
    const stage = createStage({});
    stage.paint(stageAt(cs, 2, { tokens: new Set() }), { playing: false });
    assert.equal(stage.pending(), 1);
    const layer = globalThis.canvas.interface.children[0];
    const entry = layer.children.find((c) => c.x === 10);
    entry.getLocalBounds = () => ({ x: -20, y: -5, width: 40, height: 10 });
    entry.scale.x = 2;
    assert.deepEqual(stage.boundsOf("tx"), { x: 10 - 40, y: 20 - 10, w: 80, h: 20 });
    assert.equal(stage.boundsOf("nothing"), null);
    await wait();
    assert.equal(stage.pending(), 0);
    assert.ok(stage.missing.has("p"));
    globalThis.canvas.interface = new globalThis.PIXI.Container();
    stage.paint(stageAt(cs, 2.1, { tokens: new Set() }), { playing: false });
    assert.equal(stage.missing.has("p"), false, "the redrawn canvas tries again");
    stage.release();
  });
});

test("a picture that finishes loading shows without another paint", async () => {
  await withFakeCanvas(async () => ({ valid: true }), async () => {
    const cs = base();
    cs.clips = [{ id: "p", type: "img", t: 0, d: 5, file: "a.png", x: 1, y: 2, scale: 1 }];
    const stage = createStage({});
    stage.paint(stageAt(cs, 1, { tokens: new Set() }), { playing: false });
    const box = globalThis.canvas.interface.children[0].children[0];
    assert.equal(box.visible, false);
    await wait();
    assert.equal(box.visible, true);
    assert.equal(stage.pending(), 0);
    stage.release();
  });
});

test('speakerLabel: a speaker id shows as the token name, never the raw id', () => {
  const names = { owNynV4DGN74t20B: 'Lich' };
  const nameOf = (id) => names[id];
  assert.equal(speakerLabel('owNynV4DGN74t20B', nameOf), 'Lich');
  assert.equal(speakerLabel('ZZZZZZZZZZZZZZZZ', nameOf), '');
  assert.equal(speakerLabel('Narrator', nameOf), 'Narrator');
  assert.equal(speakerLabel('', nameOf), '');
  assert.equal(speakerLabel(undefined, nameOf), '');
});

test('stageAt placing: words and pictures at their very start can be seen and grabbed', () => {
  const cs = { length: 10, cam: [], tokens: {}, waits: [], clips: [
    { id: 'w', type: 'text', t: 2, d: 3, x: 0, y: 0, text: 'Hello there', font: 'title', size: 48, color: '#fff', anim: 'type' },
    { id: 'p', type: 'img', t: 2, d: 3, x: 0, y: 0, file: 'a.webp', scale: 1 },
  ] };
  const exact = stageAt(cs, 2, {});
  assert.equal(exact.objects.find((o) => o.id === 'w').text, '');
  assert.equal(exact.objects.find((o) => o.id === 'p').alpha, 0);
  const placing = stageAt(cs, 2, { placing: true });
  const w = placing.objects.find((o) => o.id === 'w');
  assert.equal(w.text, 'Hello there');
  assert.ok(w.alpha >= PLACING_ALPHA);
  assert.equal(placing.objects.find((o) => o.id === 'p').alpha, PLACING_ALPHA);
});

test("words and pictures are painted where their moves put them", () => {
  const cs = base();
  cs.clips = [
    { id: "w", type: "text", t: 0, d: 6, text: "Go", x: 0, y: 0, font: "title", size: 48, color: "#fff", anim: "fade", moves: [{ id: "m", t: 2, x: 200, y: 100 }] },
    { id: "p", type: "img", t: 0, d: 6, file: "a.webp", x: 10, y: 10, scale: 1, moves: [{ id: "n", t: 2, x: 30, y: 10 }] },
  ];
  const at = (t, id) => stageAt(cs, t).objects.find((o) => o.id === id);
  assert.deepEqual([at(3, "w").x, at(3, "w").y], [200, 100]);
  assert.deepEqual([at(3, "p").x, at(3, "p").y], [30, 10]);
  assert.ok(at(1, "w").x > 0 && at(1, "w").x < 200);
});

test('stageAt: a broken token is hidden to the end, pieces fly only during the clip', () => {
  const cs = { ...newCutscene('P'), length: 10, tokens: { K: [{ id: 'k', t: 0, x: 100, y: 200, hidden: false }, { id: 'k2', t: 5, x: 300, y: 200, hidden: false }] },
    clips: [{ id: 'f1', type: 'frag', t: 2, d: 2, on: 'K', frag: { pattern: 'halves', seed: 1 } }, { id: 'f2', type: 'frag', t: 1, d: 1, on: 'S', frag: { pattern: 'dust', seed: 2 } }] };
  const before = stageAt(cs, 0.5, { gm: true });
  assert.equal(before.tokens.K.alpha, 1);
  assert.equal(before.tokens.S, undefined);
  const mid = stageAt(cs, 3, { gm: true });
  assert.equal(mid.tokens.K.alpha, 0, 'gone even in the director view');
  assert.deepEqual(mid.tokens.S, { stay: true, alpha: 0 }, 'no keys: stays put, unseen');
  const piece = mid.objects.find((o) => o.id === 'f1');
  assert.equal(piece.type, 'frag');
  assert.equal(piece.p, 0.5);
  assert.equal(piece.from.y, 200);
  assert.ok(piece.from.x > 100 && piece.from.x < 300, 'flies from where it was, mid-walk, at the break');
  const late = stageAt(cs, 8);
  assert.equal(late.tokens.K.alpha, 0);
  assert.ok(!late.objects.some((o) => o.type === 'frag'));
});

test('stageAt: pieces know where the token they fly into is at the end, and where the cut comes from at the break', () => {
  const cs = { ...newCutscene('P'), length: 10, tokens: {
    K: [{ id: 'k', t: 0, x: 100, y: 200, hidden: false }],
    W: [{ id: 'w', t: 0, x: 500, y: 200, hidden: false }, { id: 'w2', t: 4, x: 500, y: 600, hidden: false }],
    A: [{ id: 'a', t: 0, x: 100, y: 0, hidden: false }] },
    clips: [{ id: 'f', type: 'frag', t: 2, d: 2, on: 'K', frag: { pattern: 'starburst', behavior: 'absorb', toward: 'W', cutFrom: 'A', seed: 1 } }] };
  const piece = stageAt(cs, 3).objects.find((o) => o.id === 'f');
  assert.deepEqual(piece.toward, { id: 'W', x: 500, y: 600 }, 'where it is when the pieces arrive');
  assert.deepEqual(piece.cutFrom, { id: 'A', x: 100, y: 0 });
  // A token with no keys of its own: the stage finds it on the map.
  const loose = { ...cs, clips: [{ ...cs.clips[0], frag: { ...cs.clips[0].frag, toward: 'Z' } }] };
  assert.deepEqual(stageAt(loose, 3).objects.find((o) => o.id === 'f').toward, { id: 'Z', x: null, y: null });
});

test('stageAt carries the world at that time', () => {
  const cs = { ...newCutscene('W'), clips: [{ id: 'p', type: 'prop', t: 1, d: 1, tile: 'T1', damage: 'cold' }], sun: [{ id: 's', t: 0, hour: 9, mode: 'glide' }] };
  const w = stageAt(cs, 2).world;
  assert.equal(w.sun, 9);
  assert.equal(w.props.get('T1'), 'cold');
  assert.equal(stageAt(cs, 0.5).world.props.size, 0);
});

// ---- Finishers ----
const fin = (o = {}) => ({ id: "fn", type: "fin", t: 1, d: 1.3, on: "G", finisher: "launch", angle: 90, effects: true, ...o });

test("a finisher poses its token (squares) from its start on, and holds it after", () => {
  const cs = base();
  cs.tokens = { G: [{ id: "g", t: 0, x: 100, y: 100, hidden: false }] };
  cs.clips = [fin()];
  assert.equal(stageAt(cs, 0.5, { tokens: new Set(["G"]) }).tokens.G.pose, undefined);
  const end = stageAt(cs, 5, { tokens: new Set(["G"]) }).tokens.G;
  assert.equal(end.x, 100);
  assert.ok(Math.abs(end.pose.y - 3) < 1e-6 && Math.abs(end.pose.x) < 1e-6, "3 squares down (angle 90)");
});

test("a finisher on a token with no keys plays where it stands, flung away from the striking token", () => {
  const cs = base();
  cs.tokens = { W: [{ id: "w", t: 0, x: 100, y: 300, hidden: false }] };
  cs.clips = [fin({ from: "W" })];
  const spot = (id) => ({ G: { x: 300, y: 300, w: 100, h: 100 }, W: { x: 0, y: 0, w: 100, h: 100 } })[id] ?? null;
  const g = stageAt(cs, 5, { tokens: new Set(["G", "W"]), spot }).tokens.G;
  assert.equal(g.stay, true);
  assert.equal(g.alpha, 1);
  assert.ok(Math.abs(g.pose.x - 3) < 1e-6 && Math.abs(g.pose.y) < 1e-6, JSON.stringify(g.pose));
});

test("a held token is painted at its pose and put back upright when let go", async () => {
  await withFakeCanvas(async () => null, async () => {
    const mesh = { position: { set(x, y) { this.x = x; this.y = y; }, x: 350, y: 350 }, rotation: 0.1, scale: { x: 2, y: 2, set(a, b) { this.x = a; this.y = b ?? a; } }, alpha: 1, destroyed: false };
    const token = { id: "G", w: 100, h: 100, mesh, alpha: 1, renderable: true, destroyed: false, document: { x: 300, y: 300, alpha: 1 },
      position: { x: 300, y: 300, set(x, y) { this.x = x; this.y = y; } } };
    globalThis.canvas.tokens = { get: (id) => (id === "G" ? token : null) };
    globalThis.canvas.dimensions = { size: 100 };
    const stage = createStage({});
    stage.paint({ camera: null, tokens: { G: { stay: true, alpha: 1, pose: { x: 2, y: 0, rotation: 1, scale: 1, scaleY: 0.5 } } }, objects: [] }, { playing: false });
    assert.equal(mesh.position.x, 550);
    assert.equal(token.position.x, 500, "nameplate and bars go with it");
    assert.ok(Math.abs(mesh.rotation - 1.1) < 1e-9);
    assert.equal(mesh.scale.y, 1);
    stage.paint({ camera: null, tokens: { G: { stay: true, alpha: 1, pose: { x: 0, y: 0, rotation: 0, scale: 1, alpha: 0 } } }, objects: [] }, { playing: false });
    assert.equal(mesh.alpha, 0);
    assert.equal(token.renderable, false);
    stage.release();
    assert.ok(Math.abs(mesh.rotation - 0.1) < 1e-9);
    assert.equal(mesh.scale.x, 2);
    assert.equal(mesh.scale.y, 2);
  });
});

test("a finisher's effects play when its clip starts, unless they are off", async () => {
  await withFakeCanvas(async () => null, async () => {
    const token = { id: "G", w: 100, h: 100, document: { x: 300, y: 300 } };
    globalThis.canvas.tokens = { get: (id) => (id === "G" ? token : null) };
    globalThis.canvas.dimensions = { size: 100 };
    const played = [];
    const stage = createStage({ playLocal: (recipe, ctx) => { played.push({ recipe, ctx }); } });
    const cs = base();
    cs.clips = [fin({ angle: 0, finisher: "blast" })];
    stage.fire(cs, 0.5, 1.2);
    assert.equal(played.length, 1);
    assert.ok(played[0].recipe.stages.every((s) => s.kind !== "motion"));
    assert.deepEqual(played[0].recipe.stages.find((s) => s.stageId === "landing").atPoint, { x: 650, y: 350 });
    assert.equal(played[0].ctx.targets[0], token);
    cs.clips = [fin({ effects: false })];
    stage.fire(cs, 0.5, 1.2);
    assert.equal(played.length, 1);
    stage.release();
  });
});
