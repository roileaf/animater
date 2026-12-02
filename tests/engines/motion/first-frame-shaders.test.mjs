// A cold shader cache (a new Animater version, a cleared browser cache) once froze the whole game for over a minute
// right after login: the sky's one big shader (all its passes in one program) took ~45 s to link on Windows (ANGLE →
// Direct3D), twice over (PIXI links it again with attributes bound), on the main thread, the first time it was drawn.
// With KHR_parallel_shader_compile it links in the background instead, and nothing draws it until it is ready.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawableNow, warmPrograms, attributeNames } from '../../../scripts/engines/tokenshade/warmup.mjs';
import { createSurfaceLight, SKY_SHADER_SOURCES, airFrag, fallKind } from '../../../scripts/engines/motion/sky-light.mjs';
import { sceneShaderSources } from '../../../scripts/engines/motion/scene-shaders.mjs';
import { createEnergyBlasts } from '../../../scripts/engines/motion/energy-blast.mjs';

const program = () => ({ vertexSrc: 'v', fragmentSrc: 'f', glPrograms: {} });
// A GL that links in the background: each program is done once `finish()` is called (or at once with `instant`).
function fakeRenderer({ parallel = true, instant = false, links = true } = {}) {
  let done = instant;
  const made = [];
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3, ACTIVE_ATTRIBUTES: 4,
    getExtension: (n) => (parallel && n === 'KHR_parallel_shader_compile' ? {} : null), isContextLost: () => false,
    createShader: () => ({}), shaderSource() {}, compileShader() {}, createProgram: () => { const p = {}; made.push(p); return p; }, attachShader() {}, linkProgram() {},
    getProgramParameter: (p, k) => (k === 0x91b1 ? done : k === 4 ? 1 : k === 3 ? links : true),
    getActiveAttrib: () => ({ name: 'aVertexPosition' }), bindAttribLocation() {}, deleteShader() {}, deleteProgram() {},
  };
  const built = [];
  const renderer = { gl, CONTEXT_UID: 7, shader: { generateProgram: ({ program: p }) => { built.push(p); p.glPrograms[7] = {}; } } };
  return { renderer, built, made, finish: () => { done = true; } };
}
const settle = () => new Promise((r) => setTimeout(r, 200));

test('a program is drawable at once when built, or when the browser cannot compile in the background', () => {
  const p = program();
  assert.equal(drawableNow(fakeRenderer({ parallel: false }).renderer, p), true, 'no background compiling: drawing it is no worse than warming it');
  const { renderer, made } = fakeRenderer();
  p.glPrograms[7] = {};
  assert.equal(drawableNow(renderer, p), true);
  assert.equal(made.length, 0, 'nothing compiled for a program already built');
  assert.equal(drawableNow(renderer, null), true);
});

test('a program not built yet waits, warmed in the background, and is drawable once PIXI has built it from the warm one', async () => {
  const { renderer, built, made, finish } = fakeRenderer();
  const p = program();
  assert.equal(drawableNow(renderer, p), false);
  assert.equal(drawableNow(renderer, p), false);
  await settle();
  assert.equal(made.length, 1, 'one background compile, however often it is asked');
  finish();
  await settle();
  assert.deepEqual(built, [p]);
  assert.equal(drawableNow(renderer, p), true);
});

test('a program another warm-up already holds is not compiled a second time', async () => {
  const { renderer, built, made, finish } = fakeRenderer();
  const a = program(), b = program();
  const run = warmPrograms(renderer, [a, b], { parallel: 1, tick: 5 });
  assert.equal(drawableNow(renderer, b), false, 'queued behind another, not yet started');
  await settle();
  finish();
  await run;
  assert.equal(made.length, 2);
  assert.deepEqual(built, [a, b]);
  assert.equal(drawableNow(renderer, b), true);
});

test('a warm-up that ends without building it (stopped, or the link failed) lets the program be drawn: PIXI reports a real failure', async () => {
  const failing = fakeRenderer({ instant: true, links: false });
  const p = program();
  assert.equal(drawableNow(failing.renderer, p), false);
  await settle();
  assert.equal(drawableNow(failing.renderer, p), true, 'never waits forever');
  const stopped = fakeRenderer();
  const q = program();
  const run = warmPrograms(stopped.renderer, [q], { tick: 5 });
  run.stop();
  await run;
  assert.equal(drawableNow(stopped.renderer, q), false, 'a stopped warm-up hands it back, and a new one takes it');
  stopped.finish();
  await settle();
  assert.equal(drawableNow(stopped.renderer, q), true);
});

function fakePIXI() {
  const any = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : any()), apply: () => any(), construct: () => any(), set: () => true });
  const programs = new Map();
  class Program { static from(v, f) { const k = v + f; if (!programs.has(k)) programs.set(k, { vertexSrc: v, fragmentSrc: f, glPrograms: {} }); return programs.get(k); } }
  class Geometry { addAttribute() { return this; } addIndex() { return this; } }
  class Mesh { constructor(g, shader) { this.shader = shader; this.visible = true; this.renderable = true; } destroy() { this.gone = true; } }
  class Container { constructor() { this.children = []; } addChild(c) { this.children.push(c); c.parent = this; return c; } removeChild(c) { c.parent = null; } destroy() {} }
  const graphics = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => graphics()), set: (t, k, v) => { t[k] = v; return true; } });
  return {
    Program, Geometry, Mesh, Container, Graphics: function () { return graphics(); }, BlurFilter: function () { return {}; }, Filter: function () { return {}; }, Rectangle: function () { return {}; },
    RenderTexture: { create: () => ({ destroy() {} }) }, Texture: { EMPTY: {}, WHITE: {} }, BLEND_MODES: { ADD: 1, MULTIPLY: 2, ERASE: 3 },
    Shader: { from: (v, f, uniforms) => ({ uniforms, program: Program.from(v, f) }) }, any,
  };
}
const layer = () => { const c = { children: [], addChild: (m) => { c.children.push(m); m.parent = c; } }; return c; };

test('a background warm-up (Tokenshade\'s) starts nothing while what the scene draws now is compiling: the water once waited ~18 s behind it', async () => {
  const { renderer, built, made, finish } = fakeRenderer();
  const water = program(), looks = [program(), program()];
  const now = warmPrograms(renderer, [water], { tick: 10 });
  const later = warmPrograms(renderer, looks, { tick: 10, background: true });
  await settle();
  assert.equal(made.length, 1, 'only the water compiling');
  finish();
  assert.equal(await now, 1);
  assert.equal(await later, 2, 'then the rest');
  assert.deepEqual(built, [water, ...looks]);
});

test('PIXI\'s second link (attributes bound in name order) is compiled alongside the first, not after it', async () => {
  const { renderer, built, made } = fakeRenderer({ instant: true });
  const binds = [], links = [];
  renderer.gl.bindAttribLocation = (p, i, name) => binds.push([made.indexOf(p), i, name]);
  renderer.gl.linkProgram = (p) => links.push(made.indexOf(p));
  const p = { vertexSrc: 'attribute vec2 aVertexPosition;\nattribute vec2 aUvs;\nvoid main(){}', fragmentSrc: 'f', glPrograms: {} };
  let active = ['aUvs', 'aVertexPosition'];
  renderer.gl.getProgramParameter = (q, k) => (k === 4 ? active.length : true);
  renderer.gl.getActiveAttrib = (q, i) => ({ name: active[i] });
  assert.equal(await warmPrograms(renderer, [p], { tick: 5 }), 1);
  assert.deepEqual(links, [0, 1], 'two links at once, neither linked again');
  assert.deepEqual(binds, [[1, 0, 'aUvs'], [1, 1, 'aVertexPosition']], 'the second bound as PIXI binds it');
  assert.deepEqual(built, [p]);
  // An attribute declared but unused: PIXI binds only the ones in use, so the first is linked again with those.
  const q = { ...p, glPrograms: {} };
  active = ['aVertexPosition']; binds.length = 0; links.length = 0;
  const first = made.length;
  await warmPrograms(renderer, [q], { tick: 5 });
  assert.deepEqual(links.map((i) => i - first), [0, 1, 0]);
  assert.deepEqual(binds.at(-1), [first, 0, 'aVertexPosition']);
  assert.deepEqual(attributeNames('// attribute vec2 old;\nin highp vec2 aB;\nattribute vec4 aA;\nfloat f(in vec2 p);'), ['aA', 'aB']);
});

test('the water, which also draws nothing until ready, is warmed right after the sky', () => {
  const sources = sceneShaderSources();
  assert.ok(sources[SKY_SHADER_SOURCES.length][1].includes('uSand'), 'the water next');
});

test('the sky draws nothing until its shader is ready, then all of it at once, regions too', () => {
  const PIXI = fakePIXI(), root = layer(), above = layer(), glow = layer();
  let ready = false;
  const asked = new Set();
  const sky = createSurfaceLight({ PIXI, root: () => root, above: () => above, glowing: () => glow, render: () => {}, ready: (p) => { asked.add(p); return typeof ready === 'function' ? ready(p) : ready; } });
  const square = [0, 0, 100, 0, 100, 100, 0, 100];
  sky.build({ bounds: { x: 0, y: 0, width: 1000, height: 1000 }, grid: 100, regions: [{ areas: [square], weather: null }] });
  const meshes = [...root.children, ...above.children, ...glow.children];
  assert.equal(meshes.length, 8, 'seven passes and the region');
  const programs = SKY_SHADER_SOURCES.map((s) => PIXI.Program.from(...s));
  assert.deepEqual([...asked].sort((a, b) => programs.indexOf(a) - programs.indexOf(b)), programs, 'asked about the very programs its meshes draw with, each pass its own');
  assert.ok(meshes.every((m) => programs.includes(m.shader.program)));
  assert.ok(meshes.every((m) => m.renderable === false));
  sky.tick(0.016);
  assert.ok(meshes.every((m) => m.renderable === false), 'still compiling');
  ready = (p) => p === programs[0];
  sky.tick(0.016);
  assert.deepEqual(meshes.map((m) => m.renderable), meshes.map((m) => m.shader.program === programs[0]), 'each pass shows as soon as its own program is ready');
  ready = true;
  sky.tick(0.016);
  assert.ok(meshes.every((m) => m.renderable === true));
  sky.build({ bounds: { x: 0, y: 0, width: 1000, height: 1000 }, grid: 100 });
  assert.ok(root.children.slice(-2).every((m) => m.renderable === true), 'built again once ready: drawn at once');
});

test('without a readiness check the sky draws as soon as it is built', () => {
  const PIXI = fakePIXI(), root = layer();
  const sky = createSurfaceLight({ PIXI, root: () => root, render: () => {} });
  sky.build({ bounds: { x: 0, y: 0, width: 1000, height: 1000 }, grid: 100 });
  assert.ok(root.children.length > 0 && root.children.every((m) => m.renderable === true));
});

test('the sky, the slowest shaders to link by far, is warmed first', () => {
  assert.deepEqual(sceneShaderSources().slice(0, SKY_SHADER_SOURCES.length), [...SKY_SHADER_SOURCES]);
});

test('each sky pass is a program of its own, its pass fixed, so the compiler drops the other passes (one program took ~43 s to link, the seven ~13 s)', () => {
  assert.equal(SKY_SHADER_SOURCES.length, 7);
  SKY_SHADER_SOURCES.forEach(([, fragment], mode) => {
    assert.ok(fragment.includes(`const float uMode = ${mode}.0;`), `pass ${mode} fixed`);
    assert.equal(/uniform[^;]*\buMode\b/.test(fragment), false, 'no longer a uniform');
    assert.equal(fragment.match(/void main\(\)/g).length, 1);
    assert.ok(fragment.indexOf('const float uMode') < fragment.indexOf('void main()'));
  });
  assert.equal(new Set(SKY_SHADER_SOURCES.map((s) => s[1])).size, 7);
});

test('the air pass keeps only the falls its weather has: compiled when the weather asks, the air drawn on meanwhile (every kind twice over took ~6-7 s to link)', () => {
  const PIXI = fakePIXI();
  PIXI.Shader = class { constructor(program, group) { this.program = program; this.uniformGroup = group; } static from(v, f, uniforms) { return new PIXI.Shader(PIXI.Program.from(v, f), { uniforms }); } };
  const root = layer(), above = layer();
  let ready = (p) => !p.fragmentSrc.includes('vec4(1.0, uFallA.yzw)');
  const sky = createSurfaceLight({ PIXI, root: () => root, above: () => above, render: () => {}, ready: (p) => ready(p) });
  const rain = { falls: [{ kind: 1, amount: 0.8, size: 1, color: [1, 1, 1] }], clouds: [1, 1, 1, 0], aurora: [0, 0, 0, 0], sparks: [0, 0, 0, 0], rays: 0, meteors: 0, speed: 1 };
  const square = [0, 0, 100, 0, 100, 100, 0, 100];
  sky.build({ bounds: { x: 0, y: 0, width: 1000, height: 1000 }, grid: 100, regions: [{ areas: [square], weather: rain }] });
  const airPass = above.children.find((m) => m.shader.program.fragmentSrc === SKY_SHADER_SOURCES[4][1]);
  const region = above.children.at(-1);
  assert.ok(airPass, 'the air pass starts with no falls');
  assert.equal(SKY_SHADER_SOURCES[4][1], airFrag(0, 0));
  assert.ok(region.shader.program.fragmentSrc === airFrag(1, 0), 'a region raining from the start is built with rain');
  sky.look({ light: 1, weather: rain });
  sky.tick(0.016);
  assert.equal(airPass.shader.program.fragmentSrc, airFrag(0, 0), 'rain not compiled yet: the air drawn on as it was');
  const uniforms = airPass.shader.uniformGroup;
  ready = () => true;
  sky.tick(0.016);
  assert.equal(airPass.shader.program.fragmentSrc, airFrag(1, 0), 'rain swapped in once ready');
  assert.equal(airPass.shader.uniformGroup, uniforms, 'the same uniforms, so the clocks run on');
  for (const [a, b] of [[0, 0], [1, 0], [2, 1], [5, 11]]) {
    const src = airFrag(a, b);
    assert.ok(src.includes(`vec4(${a}.0, uFallA.yzw)`) && src.includes(`vec4(${b}.0, uFallB.yzw)`));
  }
  assert.deepEqual([fallKind([1, 0.5, 1, 0]), fallKind([1, 0, 1, 0]), fallKind([9, 1, 1, 0]), fallKind(null)], [1, 0, 0, 0], 'nothing falling, or embers (the glow pass\'s), keep no layer');
});

test('an energy blast warmed in the background is not drawn out of sight on the main thread as well', () => {
  const PIXI = fakePIXI();
  let drawn = 0, handed = null;
  const make = (warmProgram) => createEnergyBlasts({ PIXI, floor: layer, above: layer, glow: layer, map: () => null, render: () => { drawn++; }, warmProgram });
  make((p) => { handed = p; return true; }).warm();
  assert.equal(drawn, 0);
  assert.ok(handed?.fragmentSrc?.includes('uPass'), 'the blast program itself');
  make(() => false).warm();
  assert.equal(drawn, 1, 'no background compiling: drawn out of sight, as before');
  make().warm();
  assert.equal(drawn, 2);
});

test('moving water draws nothing until its shader is ready (the painted water shows meanwhile), then at once', async () => {
  const { createWaterEngine } = await import('../../../scripts/engines/motion/water-engine.mjs');
  const saved = { document: globalThis.document, ImageData: globalThis.ImageData };
  const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  globalThis.document = { createElement: () => ({ getContext: () => ctx2d, width: 0, height: 0 }) };
  globalThis.ImageData = class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } };
  try {
    const PIXI = { ...fakePIXI(), Buffer: function () {}, Texture: Object.assign(function () { return { valid: true, destroy() {}, baseTexture: {} }; }, { EMPTY: {}, WHITE: {} }), BaseTexture: function () { return {}; }, SCALE_MODES: { LINEAR: 1 }, WRAP_MODES: { CLAMP: 0, REPEAT: 1 }, MIPMAP_MODES: { ON: 1 } };
    const root = layer();
    let ready = false;
    const water = createWaterEngine({ PIXI, root: () => root, grid: () => 100, ready: () => ready });
    water.sync([{ id: 'pond', areas: [Object.assign([0, 0, 400, 0, 400, 400, 0, 400], { holes: [] })], kind: 'still' }], { floor: { texture: { valid: true }, rect: { x: 0, y: 0, width: 1000, height: 1000 } } });
    assert.equal(root.children.length, 1);
    const [mesh] = root.children;
    assert.equal(mesh.renderable, false);
    water.tick(0.016);
    assert.equal(mesh.renderable, false, 'still compiling');
    ready = true;
    water.tick(0.016);
    assert.equal(mesh.renderable, true);
  } finally { Object.assign(globalThis, saved); }
});

test('programs ready together are handed to PIXI one a tick: its own build of each still costs up to ~140 ms on a big one', async () => {
  const { renderer, built } = fakeRenderer({ instant: true });
  const at = [], gen = renderer.shader.generateProgram;
  renderer.shader.generateProgram = (job) => { at.push(performance.now()); gen(job); };
  const all = [program(), program(), program()];
  assert.equal(await warmPrograms(renderer, all, { parallel: 3, tick: 30 }), 3);
  assert.deepEqual(built, all, 'every one built, in order');
  assert.ok(at[1] - at[0] >= 20 && at[2] - at[1] >= 20, `a tick apart: ${at.map((t) => Math.round(t - at[0]))}`);
});
