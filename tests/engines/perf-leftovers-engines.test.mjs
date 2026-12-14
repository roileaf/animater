// Perf leftovers (engines): a streamed sound's reverb tap let go when it stops, the friendly-hit video's decoder freed,
// Sequencer's bind hook gone where there is no Sequencer, the positional sounds' caches kept through flag-only saves, and
// per-frame and per-bake waste cut (the smoke's sort, the tokenshade tick's copy, the bakes' blurs, the roofs' sprites,
// the water's JSON).
import test from "node:test";
import assert from "node:assert/strict";
import { installSoundPitch } from "../../scripts/engines/sound/sound-pitch.mjs";
import { createFriendHitPlayer, FRIEND_HIT_CLIPS } from "../../scripts/engines/camera/lens-friend-hit.mjs";
import { createSmokeLooks, smokeBetween, smokeSway, SMOKE_DRIFT_MS, SMOKE_FRAME_MS } from "../../scripts/engines/props/smoke-look.mjs";
import { TokenFxEngine } from "../../scripts/engines/tokenshade/engine.mjs";
import { destroyBakeStage } from "../../scripts/engines/motion/bake-stage.mjs";
import { createSurfaceLight } from "../../scripts/engines/motion/sky-light.mjs";
import { waterShapeNumbers, sameShapeNumbers } from "../../scripts/engines/motion/water-engine.mjs";

// ---- 1. Sound pitch: a streamed source never fires "ended"; the Sound's own "stop" undoes the shaping. ----

function soundRig({ streamed = true, soundEvents = true } = {}) {
  const handlers = new Map(); let next = 0;
  const hooks = { on: (name, fn) => { const id = ++next; handlers.set(id, { name, fn }); return id; }, off: (id) => handlers.delete(id), call: (name, data) => { for (const h of handlers.values()) if (h.name === name) h.fn(data); } };
  const node = () => ({ connect() {}, disconnect() {}, gain: { value: 1 }, delayTime: { value: 0 }, frequency: { value: 0 }, pan: { value: 0 } });
  const context = { createGain: node, createDelay: node, createBiquadFilter: node, createStereoPanner: node };
  const tap = { cut: 0, connect() {}, disconnect() { this.cut++; } };
  class Sound {
    constructor(src) { this.src = src; this.effects = []; this.listeners = []; }
    _createNodes() {
      const ended = [];
      this.gainNode = { outs: [], connect(to) { this.outs.push(to); }, disconnect(to) { const i = this.outs.indexOf(to); if (i >= 0) this.outs.splice(i, 1); } };
      // A media element's source (streamed) has no "ended"; a buffer's has.
      this.sourceNode = { context, playbackRate: { value: 1 }, addEventListener: (e, fn) => { if (!streamed) ended.push(fn); } };
      this.ended = () => ended.forEach((fn) => fn());
    }
    addEventListener(type, fn, { once = false } = {}) {
      if (!soundEvents) throw new Error(`"${type}" is not a supported event`);
      this.listeners.push({ type, fn, once });
    }
    dispatch(type) { for (const l of [...this.listeners]) if (l.type === type) { if (l.once) this.listeners.splice(this.listeners.indexOf(l), 1); l.fn(); } }
  }
  const uninstall = installSoundPitch({ hooks, Sound, room: () => ({ node: () => tap }) });
  const play = () => { hooks.call("createSequencerSound", { file: "boom.ogg", volume: 1, animaterAt: { x: 0, y: 0 }, animaterPitch: 1.05, animaterEcho: { delay: 0.1, feedback: 0.3 } }); const s = new Sound("boom.ogg"); s._createNodes(); return s; };
  return { play, tap, uninstall };
}

test("a streamed sound's reverb tap and effects are let go when the Sound stops", () => {
  const { play, tap, uninstall } = soundRig({ streamed: true });
  const s = play();
  assert.ok(s.effects.length > 0, "shaped for this play");
  assert.deepEqual(s.gainNode.outs, [tap], "its volume feeds the room");
  s.ended();
  assert.equal(tap.cut, 0, "a media element's source never says it ended");
  s.dispatch("stop");
  assert.equal(tap.cut, 1, "the tap is disconnected from the room");
  assert.deepEqual(s.gainNode.outs, [], "and from the sound");
  assert.equal(s.effects.length, 0, "its effects are taken off");
  s.dispatch("stop");
  assert.equal(tap.cut, 1, "once only");
  uninstall();
});

test("a buffered sound is undone once, whichever of ended and stop comes first", () => {
  const { play, tap, uninstall } = soundRig({ streamed: false });
  const s = play();
  s.ended(); s.dispatch("stop");
  assert.equal(tap.cut, 1);
  assert.equal(s.effects.length, 0);
  uninstall();
});

test("a sound class without a stop event still plays, shaped", () => {
  const { play, uninstall } = soundRig({ streamed: false, soundEvents: false });
  const s = play();
  assert.ok(s.effects.length > 0);
  s.ended();
  assert.equal(s.effects.length, 0);
  uninstall();
});

// ---- 2. The friendly-hit video lets its decoder go. ----

function fakeDoc() {
  const made = [];
  const element = (tag) => {
    const listeners = {};
    const el = {
      tag, style: {}, isConnected: true, paused: false, loads: 0, removedAttrs: [], src: "",
      append() {}, after() {}, remove() { this.isConnected = false; },
      addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
      fire(type) { for (const fn of listeners[type] ?? []) fn(); },
      pause() { this.paused = true; }, load() { this.loads++; },
      removeAttribute(name) { this.removedAttrs.push(name); if (name === "src") this.src = ""; },
      play() { return Promise.resolve(); }, animate() { return null; },
    };
    made.push(el);
    return el;
  };
  return { made, doc: { hidden: false, createElement: element, getElementById: () => null, body: { append() {} } } };
}

test("the friendly-hit video is paused, emptied and dropped once it is done", async () => {
  const { doc, made } = fakeDoc();
  const player = createFriendHitPlayer({ doc, win: {} });
  const done = player.play({ clip: FRIEND_HIT_CLIPS.sword, url: "x.webm", from: { x: 0, y: 0 }, to: { x: 10, y: 0 }, view: { width: 100, height: 100 } });
  const video = made.find((e) => e.tag === "video");
  assert.equal(video.src, "x.webm");
  player.stop();
  await done;
  assert.equal(video.paused, true);
  assert.deepEqual(video.removedAttrs, ["src"]);
  assert.equal(video.loads, 1, "load() after the src is gone releases the decoder");
  assert.equal(video.isConnected, false);
  // Events the emptied element sends late do nothing.
  assert.doesNotThrow(() => { video.fire("loadedmetadata"); video.fire("playing"); video.fire("error"); });
  assert.equal(player.playing, false);
});

// ---- 3 and 4. Sequencer speed-ups: no bind hook without Sequencer; flag-only saves keep the sound caches. ----

test("the bind hook is let go at init when Sequencer is not active, and kept when it is", async () => {
  const native = Function.prototype.bind;
  const had = globalThis.game;
  try {
    const { registerSequencerSpeedups } = await import("../../scripts/integrations/sequencer-turbo/index.mjs");
    const hooked = Function.prototype.bind;
    assert.notEqual(hooked, native, "importing it hooks bind, waiting for Sequencer's engine");
    const settings = { register() {}, get: () => true };
    globalThis.game = { modules: new Map([["sequencer", { active: true }]]), settings };
    registerSequencerSpeedups("animater");
    assert.equal(Function.prototype.bind, hooked, "Sequencer here: still waiting for its engine");
    globalThis.game = { modules: new Map([["sequencer", { active: false }]]), settings };
    registerSequencerSpeedups("animater");
    assert.equal(Function.prototype.bind, native, "no Sequencer: every bind is native again");
    assert.match(Function.prototype.bind.toString(), /native code/);
  } finally {
    Function.prototype.bind = native;
    globalThis.game = had;
  }
});

test("a scene or region write of flags alone keeps the positional sounds' caches", async () => {
  const { geometryUntouched } = await import("../../scripts/integrations/sequencer-turbo/index.mjs");
  assert.equal(geometryUntouched("updateScene", { _id: "s", flags: { animater: { bloodKept: [] } } }), true, "a quiet save");
  assert.equal(geometryUntouched("updateScene", { "flags.animater.tracks": [], _stats: {} }), true);
  assert.equal(geometryUntouched("updateRegion", { flags: { animater: { smoke: 1 } } }), true);
  assert.equal(geometryUntouched("updateScene", { flags: {}, width: 4000 }), false, "a size change rides along");
  assert.equal(geometryUntouched("updateScene", { levels: [] }), false);
  assert.equal(geometryUntouched("updateScene", { _id: "s" }), false, "nothing said: rechecked");
  assert.equal(geometryUntouched("updateRegion", { shapes: [] }), false);
  assert.equal(geometryUntouched("updateWall", { flags: {} }), false, "walls always count");
  assert.equal(geometryUntouched("canvasReady", undefined), false);
});

// ---- 5a. Smoke: the paint order worked out once per drift, not every frame. ----

const ORDER = { deep: 0, body: 1, brush: 2, accent: 3 };
// The drawing as it was: blend, filter, then sort, every frame.
const oldBlend = (was, next, k) => {
  const out = [];
  for (const [seed, f] of next) out.push(smokeBetween(was.get(seed) ?? null, f, k));
  for (const [seed, f] of was) if (!next.has(seed)) out.push(smokeBetween(f, null, k));
  return out.filter((f) => f && f.a > 0.004 && f.r > 0.5)
    .sort((a, b) => (ORDER[a.kind] ?? 9) - (ORDER[b.kind] ?? 9) || (a.band ?? 0) - (b.band ?? 0) || (a.variant ?? 0) - (b.variant ?? 0) || a.seed - b.seed);
};

function smokeRig() {
  class Node { constructor() { this.children = []; this.visible = true; this.alpha = 1; } addChild(c) { this.children.push(c); c.parent = this; return c; } destroy() { this.destroyed = true; } }
  const sprites = [];
  class Sprite extends Node { constructor(t) { super(); this.texture = t; this.anchor = { set() {} }; this.position = { x: 0, y: 0, set: (x, y) => { this.position.x = x; this.position.y = y; } }; this.tilePosition = { set() {} }; sprites.push(this); } }
  const PIXI = { Container: Node, Sprite, TilingSprite: Sprite, Texture: { EMPTY: {} } };
  const bank = { form: (shape, variant, band) => ({ shape, variant, band }), tile: () => ({}), mask: () => ({}), destroy() {} };
  return { PIXI, bank, sprites };
}
const withFrames = (body) => {
  const had = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  const pending = new Map(); let id = 0;
  globalThis.requestAnimationFrame = (fn) => { pending.set(++id, fn); return id; };
  globalThis.cancelAnimationFrame = (n) => pending.delete(n);
  const frame = () => { const [n, fn] = [...pending][0] ?? []; pending.delete(n); fn?.(); };
  try { return body(frame); } finally { [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame] = had; }
};
const form = (seed, kind, band, variant, x = seed * 10) => ({ seed, kind, band, variant, x, y: 5, r: 20, a: 0.6 });

test("the smoke paints in the same order with no sort per frame, through a drift that drops and adds forms", () => {
  withFrames((frame) => {
    const { PIXI, bank, sprites } = smokeRig();
    let ms = 0;
    const looks = createSmokeLooks({ PIXI, layer: () => new PIXI.Container(), now: () => ms, bank, look: "plain" });
    const first = [form(5, "brush", 1, 2), form(1, "deep", 3, 0), form(9, "body", 0, 1), form(2, "deep", 3, 0), form(7, "accent", 0, 0)];
    looks.sync({ forms: first });
    ms = SMOKE_DRIFT_MS; frame();
    const second = [form(9, "body", 0, 1, 300), form(4, "deep", 0, 3), form(7, "accent", 0, 0, 10), form(3, "brush", 2, 0)];
    looks.sync({ forms: second });
    const was = new Map(oldBlend(new Map(), new Map(first.map((f) => [f.seed, f])), 1).map((f) => [f.seed, f]));
    const next = new Map(second.map((f) => [f.seed, f]));
    const realSort = Array.prototype.sort;
    let sorts = 0;
    const counted = () => { Array.prototype.sort = function (...args) { sorts++; return realSort.apply(this, args); }; try { frame(); } finally { Array.prototype.sort = realSort; } };
    try {
      for (let n = 1; n <= 6; n++) {
        ms = SMOKE_DRIFT_MS + (SMOKE_DRIFT_MS * n) / 6 + SMOKE_FRAME_MS; counted();
        const k = Math.min(1, (ms - SMOKE_DRIFT_MS) / SMOKE_DRIFT_MS);
        const want = oldBlend(was, next, k).map((f) => smokeSway(f, ms));
        const shown = sprites.filter((s) => s.visible && s.texture?.variant !== undefined).slice(0, want.length);
        assert.equal(sprites.filter((s) => s.visible && s.texture?.variant !== undefined).length, want.length, `frame ${n}: as many forms`);
        assert.deepEqual(shown.map((s) => [s.position.x, s.position.y, s.alpha, s.texture.band, s.texture.variant]),
          want.map((q) => [q.x, q.y, Math.min(1, Math.max(0, q.a)), q.band, q.variant]), `frame ${n}: the same forms in the same order`);
      }
    } finally { Array.prototype.sort = realSort; }
    assert.equal(sorts, 1, "sorted once for the drift, then never again frame by frame");
    looks.clear();
  });
});

// ---- 5b. Tokenshade: the tick's snapshot is one array kept for every frame. ----

test("the tokenshade tick walks a kept snapshot, and drops what has gone", () => {
  const engine = new TokenFxEngine({ ticker: () => null, now: () => 0, world: () => 0, view: () => null });
  const gone = () => ({ token: { destroyed: true }, filters: [{ destroy() { this.dead = true; } }], mesh: null });
  const a = gone(), b = gone();
  engine.entries.add(a); engine.entries.add(b);
  engine.tick();
  assert.equal(engine.entries.size, 0, "both dropped mid-walk");
  assert.ok(a.filters[0].dead && b.filters[0].dead);
  const kept = engine.tickList;
  assert.ok(Array.isArray(kept) && kept.length === 0, "emptied after the walk, holding nothing");
  engine.entries.add(gone());
  engine.tick();
  assert.equal(engine.tickList, kept, "the same array next frame");
});

// ---- 5c. Bakes: the throwaway blurs are destroyed with their stage. ----

test("a bake's stage takes its filters with it, its parts' too", () => {
  const filter = () => ({ destroy() { this.dead = true; } });
  const outer = filter(), inner = filter(), deep = filter();
  const stage = { filters: [outer], children: [{ filters: [inner], children: [{ filters: [deep], children: [] }] }, { children: [] }], destroy(o) { this.gone = o; } };
  destroyBakeStage(stage);
  assert.ok(outer.dead && inner.dead && deep.dead);
  assert.deepEqual(stage.gone, { children: true });
  assert.doesNotThrow(() => destroyBakeStage({ filters: [{}], destroy() { throw new Error("gone"); } }));
});

// ---- 5d. Roofs: drawn again with the same sprites. ----

function skyPIXI() {
  const programs = new Map(), sprites = [];
  class Program { static from(v, f) { const k = v + f; if (!programs.has(k)) programs.set(k, { glPrograms: {} }); return programs.get(k); } }
  class Geometry { addAttribute() { return this; } addIndex() { return this; } }
  class Mesh { constructor(g, shader) { this.shader = shader; this.visible = true; } destroy() {} }
  class Container { constructor() { this.children = []; } addChild(c) { this.children.push(c); c.parent = this; return c; } removeChild(c) { c.parent = null; } destroy() { this.destroyed = true; } }
  class Sprite extends Container { constructor(t) { super(); this.texture = t; this.visible = true; this.anchor = { set() {} }; this.position = { set() {} }; sprites.push(this); } }
  const graphics = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => graphics()), set: (t, k, v) => { t[k] = v; return true; } });
  return { sprites, PIXI: { Program, Geometry, Mesh, Container, Sprite, Graphics: function () { return graphics(); }, BlurFilter: function () { return {}; }, Filter: function () { return {}; }, Rectangle: function () { return {}; },
    RenderTexture: { create: () => ({ destroy() {} }) }, Texture: { EMPTY: {}, WHITE: {} }, BLEND_MODES: { ADD: 1, MULTIPLY: 2, ERASE: 3 },
    Shader: { from: (v, f, uniforms) => ({ uniforms, program: Program.from(v, f) }) } } };
}

test("the roofs are drawn again into the same stage and sprites, the spare ones hidden", () => {
  const { PIXI, sprites } = skyPIXI();
  const layer = () => { const c = { children: [], addChild: (m) => { c.children.push(m); m.parent = c; } }; return c; };
  const stages = [];
  const sky = createSurfaceLight({ PIXI, root: layer, render: (stage) => { if (stage.children.some((c) => c instanceof PIXI.Sprite)) stages.push({ stage, shown: stage.children.filter((c) => c.visible).map((c) => c.texture) }); } });
  sky.build({ bounds: { x: 0, y: 0, width: 1000, height: 1000 }, grid: 100 });
  const roof = (id) => ({ texture: { id }, x: 100, y: 100, width: 200, height: 200, shown: 1 });
  const flock = { x: 1, y: 1, angle: 0, scale: 1 };
  const before = sprites.length;
  sky.bird(flock, [roof("a"), roof("b"), roof("c")]);
  sky.bird(flock, [roof("d"), { ...roof("faded"), shown: 0 }]);
  sky.bird(flock, [roof("e"), roof("f"), roof("g")]);
  assert.equal(sprites.length - before, 3, "three sprites made, ever");
  assert.equal(stages.length, 3);
  assert.ok(stages.every((s) => s.stage === stages[0].stage), "one stage");
  assert.deepEqual(stages.map((s) => s.shown.map((t) => t.id)), [["a", "b", "c"], ["d"], ["e", "f", "g"]]);
  sky.clear();
  assert.equal(stages[0].stage.destroyed, true, "let go with the rest");
});

// ---- 5e. Water: its shapes compared number by number, exactly as their JSON was. ----

test("the water's shapes compare as their JSON did, without building it", () => {
  const poly = (...n) => Object.assign([...n], {});
  const holed = Object.assign([0, 0, 100, 0, 100, 100], { holes: [[10, 10, 20, 10, 20, 20]] });
  const spec = (areas, over = []) => ({ areas, over: over.map((a) => ({ areas: a })) });
  const same = (a, b) => sameShapeNumbers(waterShapeNumbers(a), waterShapeNumbers(b));
  const json = (s) => JSON.stringify([s.areas, s.areas.map((a) => a.holes ?? null), (s.over ?? []).map((o) => [o.areas, o.areas.map((a) => a.holes ?? null)])]);
  const cases = [
    spec([poly(0, 0, 10, 0, 10, 10)]), spec([poly(0, 0, 10, 0, 10, 11)]), spec([poly(0, 0, 10, 0), poly(10, 10)]), spec([poly(0, 0, 10, 0, 10, 10)], [[poly(1, 2, 3)]]),
    spec([holed]), spec([Object.assign([0, 0, 100, 0, 100, 100], { holes: [[10, 10, 20, 10, 20, 21]] })]), spec([Object.assign([0, 0, 100, 0, 100, 100], { holes: [] })]),
    spec([poly(0, NaN, 1)]), spec([poly(0, null, 1)]), spec([poly(0, Infinity, 1)]), spec([]), spec([], [[]]),
  ];
  for (const a of cases) for (const b of cases) assert.equal(same(a, b), json(a) === json(b), `${json(a)} against ${json(b)}`);
});
