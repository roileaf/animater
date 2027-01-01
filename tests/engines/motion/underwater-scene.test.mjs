// An underwater scene (engines/motion/underwater-scene.mjs): what the scene's settings mean, how the sun, the dark and
// this screen's quality change it, and that it comes and goes cleanly.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { shadowGeometry } from "../../../scripts/engines/motion/movement-feel.mjs";
import { UNDERWATER_KINDS, UNDERWATER_SLIDERS, underwaterOf, seabedSun, underwaterDetail, createBubbles, tilingNoise, netWaves, lampGlow, createUnderwaterScene, seabedShadow, UNDERWATER_SHADER_SOURCES } from "../../../scripts/engines/motion/underwater-scene.mjs";

test("a scene is dry until a kind of water is picked, and again with one nobody knows", () => {
  assert.equal(underwaterOf(undefined), null);
  assert.equal(underwaterOf({}), null);
  assert.equal(underwaterOf({ underwater: "" }), null);
  assert.equal(underwaterOf({ underwater: "soup" }), null);
  assert.equal(underwaterOf({ underwater: "constructor" }), null);
});

test("each kind brings its own four amounts, and a slider's own say wins, kept in range", () => {
  assert.deepEqual(Object.keys(UNDERWATER_KINDS), ["shallows", "sea", "murk", "deep"]);
  const sea = underwaterOf({ underwater: "sea" });
  assert.deepEqual([sea.depth, sea.light, sea.sway, sea.motes], [55, 45, 45, 45].map((n) => n / 100));
  const own = underwaterOf({ underwater: "sea", underwaterDepth: 0, underwaterLight: 250, underwaterSway: -3, underwaterMotes: "nonsense" });
  assert.deepEqual([own.depth, own.light, own.sway, own.motes], [0, 1, 0, 0.45], "nothing is an amount; nonsense is the kind's own");
  assert.equal(underwaterOf({ underwater: "sea", underwaterDepth: null }).depth, 0.55);
  assert.deepEqual(UNDERWATER_SLIDERS.map((s) => s.flag), ["underwaterDepth", "underwaterLight", "underwaterSway", "underwaterMotes"]);
});

test("the light on the seabed is the sun's: none underground or without one, little at night, pale under the moon", () => {
  const noon = seabedSun({ sun: { angle: 180, height: 60, strength: 1 }, color: [1, 1, 0.95], darkness: 0 });
  assert.ok(noon.strength > 0.95);
  assert.equal(seabedSun({ sun: null, darkness: 1 }).strength, 0);
  assert.equal(seabedSun({ sun: null, off: true }).strength, 0, "the scene says No sun");
  assert.equal(seabedSun({ sun: { angle: 0, height: 60, strength: 1 }, underground: true }).strength, 0);
  const low = seabedSun({ sun: { angle: 90, height: 8, strength: 0.6 }, color: [1, 0.6, 0.3], darkness: 0.2 });
  assert.ok(low.strength < noon.strength && low.strength > 0);
  assert.ok(low.slant[2] > noon.slant[2], "a low sun's light lies longer across the floor");
  assert.ok(Math.max(...low.color) <= 1.0001 && low.color[2] < low.color[0], "and it is the evening's colour");
  const moon = seabedSun({ sun: { angle: 180, height: 50, strength: 1, moon: true }, color: [0.6, 0.7, 1], darkness: 1 });
  assert.ok(moon.strength > 0 && moon.strength < 0.4);
});

test("a bright map has its light from above though the world's clock, never touched, says midnight", () => {
  const still = seabedSun({ sun: null, darkness: 0 });
  assert.ok(still.strength > 0.6);
  assert.ok(seabedSun({ sun: { angle: 0, height: 50, strength: 0.2, moon: true }, darkness: 0 }).strength > 0.6);
  assert.ok(seabedSun({ sun: null, darkness: 0.4 }).strength < still.strength);
  assert.equal(seabedSun({ sun: null, darkness: 0, underground: true }).strength, 0);
});

test("one bad frame turns it off for this canvas only", () => {
  const { host, state, environment } = bench(), was = console.warn; console.warn = () => {};
  try { state.water = new Proxy({ underwater: "sea" }, { get() { throw Error("bad"); } }); host.tick(); } finally { console.warn = was; }
  state.water = { underwater: "sea" }; host.tick(); assert.equal(environment.filters?.length ?? 0, 0);
  host.clear(); host.tick(); assert.equal(environment.filters.length, 1);
});

test("the water's own haze goes dark with the scene", () => {
  assert.equal(seabedSun({ sun: null, darkness: 0 }).day, 1);
  const night = seabedSun({ sun: null, darkness: 1 }).day;
  assert.ok(night > 0.1 && night < 0.4);
});

test("quality: everything at Full, less at each step, only the colour at Low, nothing at Off", () => {
  const full = underwaterDetail("full"), light = underwaterDetail("light"), balanced = underwaterDetail("balanced"), low = underwaterDetail("low");
  assert.equal(underwaterDetail("off"), null);
  assert.ok(full.net > light.net && light.net > balanced.net && low.net === 0);
  assert.ok(full.specks > light.specks && light.specks > balanced.specks && low.specks === 0);
  assert.equal(low.sway, 0); assert.equal(low.bubbles, false);
  const calm = underwaterDetail("full", true);
  assert.equal(calm.sway, 0, "nothing leans for those who ask for less motion");
  assert.ok(calm.pace < full.pace);
});

test("a lamp gives back the colours near it, and hardly needs to in clear shallow water", () => {
  assert.equal(lampGlow(0), 0.05);
  assert.ok(lampGlow(0.3) > lampGlow(0.1));
  assert.equal(lampGlow(1), 1);
});

test("the noise repeats without a seam and the waves come back round", () => {
  const n = 64, px = tilingNoise(n, 4), at = (x, y, c) => px[(((y + n) % n) * n + ((x + n) % n)) * 4 + c];
  assert.equal(px.length, n * n * 4);
  for (const c of [0, 1]) {
    let seam = 0, inside = 0;
    for (let i = 0; i < n; i++) { seam = Math.max(seam, Math.abs(at(n - 1, i, c) - at(0, i, c)), Math.abs(at(i, n - 1, c) - at(i, 0, c))); for (let x = 1; x < n; x++) inside = Math.max(inside, Math.abs(at(x - 1, i, c) - at(x, i, c))); }
    assert.ok(seam <= inside + 1, `channel ${c}: across the edge it steps ${seam}, inside ${inside}`);
  }
  for (const [x, y] of netWaves()) assert.ok(Number.isInteger(x) && Number.isInteger(y), "whole waves to a tile");
  assert.equal(netWaves().length, 14);
});

test("creatures breathe out now and then, the bubbles rise, grow and are gone", () => {
  let s = 1; const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const b = createBubbles({ rand });
  let t = 0; while (!b.list.length && t < 10) b.step((t += 0.1), { motes: 0.5, breathers: [{ key: "a", x: 500, y: 500 }], floor: null });
  const many = b.list.length;
  assert.ok(many > 0 && t < 4, "within one breath");
  b.step(t + 0.1, { motes: 0.5, breathers: [{ key: "a", x: 500, y: 500 }], floor: null });
  assert.equal(b.list.length, many, "not with every frame");
  const one = b.list[0], early = b.at(one, one.from + one.life * 0.2), late = b.at(one, one.from + one.life * 0.8);
  assert.ok(late.size > early.size);
  assert.equal(b.at(one, one.from - 0.1), null, "not up yet");
  b.step(60, { motes: 0, breathers: [], floor: null });
  assert.equal(b.list.length, 0);
  b.step(61, { motes: 0, breathers: [{ key: "a", x: 0, y: 0 }], floor: [0, 0, 100, 100] });
  assert.equal(b.list.length, 0, "none at no specks and bubbles");
});

test("bubbles also leave the floor in view, never outside it", () => {
  const b = createBubbles({});
  for (let t = 0; t < 30; t += 0.5) b.step(t, { motes: 1, breathers: [], floor: [1000, 2000, 300, 200] });
  assert.ok(b.list.length > 0);
  for (const one of b.list) assert.ok(one.x >= 985 && one.x <= 1315 && one.y >= 1985 && one.y <= 2215);
  assert.ok(b.list.length < 200);
});

// As much of PIXI as the host touches, and what it did with it.
function bench({ water = { underwater: "sea" }, quality = "full", ready = true } = {}) {
  const log = { rendered: 0, destroyed: 0 };
  class Thing { constructor(...a) { this.args = a; this.children = []; this.position = { set() {}, copyFrom() {} }; this.scale = { set() {}, copyFrom() {} }; this.anchor = { set() {}, copyFrom() {} }; this.pivot = { set() {}, copyFrom() {} }; this.transform = {}; }
    addChild(c) { this.children.push(c); c.parent = this; return c; } addChildAt(c, i) { this.children.splice(i, 0, c); c.parent = this; return c; } getChildIndex(c) { return this.children.indexOf(c); } removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parent = null; }
    removeChildren() { const was = this.children; this.children = []; return was; } destroy() { this.destroyed = true; log.destroyed++; this.parent?.removeChild(this); } clear() { return this; } beginTextureFill() { return this; } beginFill() { return this; } drawPolygon() { return this; } endFill() { return this; } addAttribute() { return this; } addIndex() { return this; } resize() {} }
  class Filter { constructor(v, f, u) { this.uniforms = u; this.program = { f }; this.enabled = true; } destroy() { log.destroyed++; this.destroyed = true; } }
  const PIXI = { Container: Thing, Sprite: Thing, Graphics: Thing, Mesh: class extends Thing { constructor(g, s) { super(); this.shader = s; } }, Geometry: Thing, Shader: class { constructor(p, u) { this.uniforms = u; this.program = p; } }, MeshMaterial: class { constructor(t, o) { this.texture = t; Object.assign(this, o); } }, Filter, Program: { from: (v, f) => ({ v, f }) }, Matrix: class { constructor(...a) { this.v = a; } set(...a) { this.v = a; return this; } }, Rectangle: Thing,
    Texture: { WHITE: new Thing(), EMPTY: new Thing(), from: () => new Thing(), fromBuffer: () => Object.assign(new Thing(), { baseTexture: {} }) }, RenderTexture: { create: (o) => Object.assign(new Thing(), o, { baseTexture: {} }) },
    BLEND_MODES: { ADD: 1 }, SCALE_MODES: { LINEAR: 1 }, WRAP_MODES: { REPEAT: 1 }, MIPMAP_MODES: { ON_MANUAL: 3 }, TYPES: { HALF_FLOAT: 1 }, FORMATS: { RGBA: 1 }, UPDATE_PRIORITY: {} };
  const environment = new Thing(), rendered = new Thing(), visibility = new Thing(); rendered.addChild(environment); rendered.addChild(visibility);
  const state = { water, quality, ready, tokens: [], now: 0 };
  const renderer = { screen: { width: 800, height: 600 }, render: () => { log.rendered++; }, texture: { bind() {} }, gl: { TEXTURE_2D: 1, generateMipmap() {}, getExtension: () => ({}) } };
  const host = createUnderwaterScene({ PIXI, renderer: () => renderer, stage: () => ({ a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }), group: () => environment, above: () => rendered, roofs: () => state.roofs ?? null, rect: () => ({ x: 0, y: 0, width: 2000, height: 1000 }), grid: () => 100,
    water: () => underwaterOf(state.water), quality: () => state.quality, calm: () => false, sun: () => ({ sun: { angle: 180, height: 50, strength: 1 }, color: [1, 1, 1], darkness: 0 }), tokens: () => state.tokens, lights: () => [], ready: () => state.ready, picture: () => ({}), now: () => state.now });
  return { host, state, log, environment, rendered, visibility };
}

test("the water is there only on a scene that has it, under fog of war, and leaves others' filters be", () => {
  const { host, state, environment, rendered, visibility } = bench(), theirs = { theirs: true };
  environment.filters = [theirs];
  host.tick();
  assert.equal(environment.filters.length, 2);
  assert.equal(environment.filters[0], theirs);
  assert.ok(rendered.getChildIndex(visibility) === rendered.children.length - 1 && rendered.children.length === 3, "the bubbles lie between the map and the fog of war");
  state.water = {}; host.tick();
  assert.deepEqual(environment.filters, [theirs]);
  assert.equal(rendered.children.length, 2);
});

test("nothing is drawn at Off, nor until its shader is ready", () => {
  const { host, state, environment } = bench({ ready: false });
  host.tick(); assert.equal(environment.filters?.length ?? 0, 0);
  state.ready = true; host.tick(); assert.equal(environment.filters.length, 1);
  state.quality = "off"; host.tick(); assert.equal(environment.filters.length, 0);
});

test("painted roofs, drawn over the lighting, are under the water too, and let go with it", () => {
  const { host, state } = bench(); const roofs = { filters: null, destroyed: false }; state.roofs = roofs;
  host.tick(); assert.equal(roofs.filters.length, 1);
  state.water = {}; host.tick(); assert.equal(roofs.filters.length, 0);
});

test("a canvas going away takes it all with it", () => {
  const { host, environment, rendered } = bench();
  host.tick(); host.clear();
  assert.equal(environment.filters.length, 0);
  assert.equal(rendered.children.length, 2);
  host.clear();
  host.tick(); assert.equal(environment.filters.length, 1, "and it comes back on the next scene");
});

test("its shaders are plain GLSL 3, both halves", () => {
  for (const [vertex, fragment] of UNDERWATER_SHADER_SOURCES) { assert.match(vertex, /^#version 300 es/); assert.match(fragment, /^#version 300 es/); assert.doesNotMatch(vertex + fragment, /undefined|NaN|\[object/); }
});

// Roi: "what about token shadows (as if it's flying?)"
test('a swimmer\'s shadow falls on the seabed as a flier\'s on the ground; one walking there keeps its own close', () => {
  const flier = (width, lift) => { const at = shadowGeometry({ x: 0, y: 0, width, lift, distance: 1 }).fall; return [Math.round(at.x), Math.round(at.y)]; };
  const swims = (width, lift) => { const at = seabedShadow({ lift, width: width / 100, floating: true }); return [Math.round(at.x), Math.round(at.y)]; };
  for (const [width, lift] of [[100, 2], [100, 5], [300, 3]]) assert.deepEqual(swims(width, lift), flier(width, lift));
  assert.deepEqual(swims(100, 0), flier(100, 1), 'at the floor\'s own height it still floats a square above it');
  assert.deepEqual(swims(100, -3), flier(100, 1)); assert.deepEqual(swims(100, 40), flier(100, 12), 'no further than a flier\'s');
  const walks = seabedShadow({ lift: 0, width: 1 }); assert.ok(walks.y <= 17 && walks.y < swims(100, 0)[1] / 2);
  const main = fs.readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /floating: lift > 0 \|\| actionNow\(t\) === "swim",/);
});

test('a creature counts by its outline, not its colours: dark art throws as full a shadow as bright', () => {
  const outline = UNDERWATER_SHADER_SOURCES[2];
  assert.ok(outline, 'an outline shader of its own');
  assert.match(outline[1], /o = uColor \* texture\(uSampler, vUv\)\.a;/);
  const { host, state } = bench();
  state.tokens = [{ key: 'a', mesh: { texture: { orig: { width: 50, height: 50 } }, anchor: { x: 0.5, y: 0.5 }, scale: { x: 1, y: 1 }, position: { x: 100, y: 100 }, rotation: 0, alpha: 1 }, lift: 0, width: 1, floating: true, x: 100, y: 100 }];
  const warn = console.warn; let said = ''; console.warn = (...a) => { said += a.join(' '); };
  try { host.tick(); } finally { console.warn = warn; }
  assert.equal(said, ''); assert.equal(host.active, true);
});
