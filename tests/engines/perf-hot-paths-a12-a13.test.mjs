// Perf fixes A12 (floor tiles kept for good) and A13 (redrawn every frame though nothing changed): each test failed
// before its fix. The engines are driven with fakes, as their own tests drive them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFloorTextures } from '../../scripts/engines/motion/floor-looks.mjs';
import { createMovementFeelLayer } from '../../scripts/engines/motion/movement-feel-render.mjs';
import * as feelModule from '../../scripts/engines/motion/movement-feel.mjs';
import { createHeldTorches, torchPose, flicker } from '../../scripts/engines/motion/held-torch.mjs';
import { createHeldLanterns } from '../../scripts/engines/motion/held-lantern.mjs';

const { createMovementFeel, particleState, STRIDE } = feelModule;

// A Graphics that counts what it draws; every call chains, as PIXI's do.
const counting = () => {
  const drawn = { shapes: 0, clears: 0 };
  class Graphics {
    constructor() { this.position = { x: 0, y: 0, set: (x, y) => Object.assign(this.position, { x, y }) }; this.scale = { x: 1, y: 1, set: (x, y = x) => Object.assign(this.scale, { x, y }) }; this.alpha = 1; this.circles = []; this.fills = []; this.children = []; }
    clear() { drawn.clears++; this.circles = []; this.fills = []; return this; }
    beginFill(color, alpha) { this.fills.push(alpha); return this; }
    drawCircle(x, y, r) { drawn.shapes++; this.circles.push({ x, y, r }); return this; }
    drawEllipse() { drawn.shapes++; return this; }
    drawPolygon() { drawn.shapes++; return this; }
    drawRect() { drawn.shapes++; return this; }
    drawRoundedRect() { drawn.shapes++; return this; }
    addChild(...c) { this.children.push(...c); return c[0]; }
    destroy() { this.destroyed = true; }
  }
  for (const name of ['lineStyle', 'endFill', 'moveTo', 'lineTo', 'bezierCurveTo']) Graphics.prototype[name] = function () { return this; };
  class Container {
    constructor() { this.children = []; this.position = { x: 0, y: 0, set: (x, y) => Object.assign(this.position, { x, y }) }; this.scale = { set() {} }; }
    addChild(...c) { for (const k of c) k.parent = this; this.children.push(...c); return c[0]; }
    addChildAt(c) { this.children.push(c); return c; }
    removeChild(c) { this.children = this.children.filter((k) => k !== c); }
    destroy() { this.destroyed = true; }
  }
  return { drawn, PIXI: { Container, Graphics, BLEND_MODES: { ADD: 1 } } };
};

// ---- A12: painted floor tiles --------------------------------------------------------------------------------------

const floorHarness = (options = {}) => {
  const made = [];
  class BaseTexture { constructor(data, w, h) { this.resource = { data }; this.width = w; this.height = h; this.destroyed = false; } destroy() { this.destroyed = true; } static fromBuffer(data, w, h) { return new BaseTexture(data, w, h); } }
  class Texture { constructor(base) { this.baseTexture = base; made.push(this); } destroy(withBase) { this.destroyed = true; if (withBase) this.baseTexture.destroy(); } }
  Texture.WHITE = { white: true, baseTexture: { destroyed: false } };
  // Any gl call does nothing and answers yes: the programs "link" at once and the tile comes back blank.
  const gl = new Proxy({}, { get: (target, name) => (name in target ? target[name] : () => ({})) });
  const PIXI = { BaseTexture, Texture, Program: { from: (vertexSrc, fragmentSrc) => ({ vertexSrc, fragmentSrc }) }, WRAP_MODES: { REPEAT: 1 }, MIPMAP_MODES: { ON: 1 }, SCALE_MODES: { LINEAR: 1 }, ALPHA_MODES: { NPM: 0 } };
  const renderer = { gl, reset() {}, shader: null, CONTEXT_UID: 0 };
  const textures = createFloorTextures({ PIXI, root: () => null, render: () => {}, renderer: () => renderer, pixels: () => new Uint8Array(0), tileSize: () => 4, ...options });
  // Asked for (as the map painter asks: tileImage), then made, one a tick.
  const make = (floor) => { textures.tileImage(floor, ''); textures.tick(0.016); };
  return { textures, made, make };
};

test('A12: past the most kept, the least lately used floor tiles are destroyed, never one lent to another layer', () => {
  globalThis.document ??= { createElement: () => ({ getContext: () => ({ putImageData() {} }) }) };
  globalThis.ImageData ??= class { constructor(data, w, h) { Object.assign(this, { data, width: w, height: h }); } };
  const { textures, made, make } = floorHarness({ mostTiles: 2 });
  // One lent to another layer (the water's bed, the roofs' snow) is kept however old it gets.
  textures.tile('water', ''); textures.tick(0.016);
  const lent = textures.tile('water', '');
  assert.ok(lent, 'made');
  for (const floor of ['dirt', 'grass', 'stone', 'sand', 'snow']) make(floor);
  const alive = made.filter((t) => !t.destroyed);
  assert.ok(made.length >= 6, `six tiles made (${made.length})`);
  assert.ok(alive.length <= 2 + 1, `no more than the most kept, plus the lent one (${alive.length} alive)`);
  assert.ok(!lent.destroyed, 'the lent tile stays');
  // The newest stay, the oldest went.
  assert.ok(!made.at(-1).destroyed);
  assert.ok(made[1].destroyed, 'the oldest not lent is gone');
  // One asked for again after it went is simply made again.
  make('dirt');
  assert.ok(textures.tile('dirt', '') && !textures.tile('dirt', '').destroyed);
});

test('A12: clearing the scene destroys every floor tile it made', () => {
  const { textures, made, make } = floorHarness();
  for (const floor of ['dirt', 'grass', 'stone']) make(floor);
  const lent = textures.tile('dirt', '');
  assert.equal(made.length, 3);
  textures.clear();
  assert.ok(made.every((t) => t.destroyed && t.baseTexture.destroyed), 'its pixels and GPU copy freed');
  assert.ok(lent.destroyed);
  // The next scene makes its own afresh.
  assert.equal(textures.tile('dirt', ''), null, 'made again on demand');
});

// ---- A13.1: the over-shadow's cut-out ------------------------------------------------------------------------------

test('A13.1: a shadow passing over still creatures draws their cut-out once, again only when they change', () => {
  const { drawn, PIXI } = counting();
  const over = new PIXI.Container(), root = new PIXI.Container();
  const layer = createMovementFeelLayer({ PIXI, root: () => root, overRoot: () => over });
  const box = layer.addOverShadow();
  const mask = box.__animaterMask;
  const covers = [{ x: 100, y: 100, width: 100 }, { x: 300, y: 100, width: 100, ring: 0.4 }];
  const geom = (x) => ({ x, y: 120, rx: 40, ry: 20, alpha: 0.5 });
  layer.updateOverShadow(box, geom(90), covers);
  const once = mask.circles.length + drawn.clears;
  assert.equal(mask.circles.length, 1, 'the ringed token drawn as its disc');
  for (let x = 91; x < 120; x++) layer.updateOverShadow(box, geom(x), covers.map((c) => ({ ...c })));
  assert.equal(mask.circles.length + drawn.clears, once, 'not cleared and redrawn while the covers stay as they were');
  assert.equal(box.__animaterShadow.position.x, 119, 'the shadow itself still follows the flier');
  // A creature steps out from under it: the cut-out follows.
  layer.updateOverShadow(box, geom(120), [covers[1]]);
  assert.equal(mask.circles.length, 1);
  assert.ok(drawn.clears > once - 1, 'drawn again');
  layer.updateOverShadow(box, geom(120), [{ ...covers[1], x: 310 }]);
  assert.equal(mask.circles[0].x, 310, 'and again when one moves');
});

// ---- A13.2: held torches and lanterns ------------------------------------------------------------------------------

test('A13.2: a held torch draws its halo and head glow once; the flicker scales and fades them as before', () => {
  const { drawn, PIXI } = counting();
  const root = new PIXI.Container();
  const torches = createHeldTorches({ PIXI, root: () => root });
  const spec = { key: 'a', x: 500, y: 500, width: 100, visible: true };
  torches.sync([spec]);
  const frames = 30;
  for (let i = 0; i < frames; i++) torches.tick(i / 30);
  // Before: 14 circles and an ellipse every frame (450 over 30 frames), and the sparks besides (5 at most a frame).
  assert.ok(drawn.shapes < 15 + 5 * frames + 20, `the glow drawn once, the sparks still each frame (${drawn.shapes} shapes)`);
  // The same picture: the biggest halo ring where and as big as it was drawn each frame.
  const t = 29 / 30, pose = torchPose(spec, 100), f = flicker('a', t), head = { x: 0, y: -pose.length + pose.length * 0.04 };
  const r = pose.flame * (0.9 + 0.1 * (f.height - 1));
  const fire = root.children[0].children.find((c) => c.children?.length >= 2) ?? root.children[0].children[1];
  const [halo, glow] = fire.children;
  const big = halo.circles.reduce((a, c) => (c.r > a.r ? c : a));
  assert.ok(Math.abs(big.r * halo.scale.x - r) < 1e-9, 'its size');
  assert.ok(Math.abs(halo.position.y + big.y * halo.scale.y - (head.y - r * 0.3)) < 1e-9 && Math.abs(halo.position.x - head.x) < 1e-9, 'its place');
  assert.ok(halo.fills.every((a) => a === 0.014), 'its faintness');
  assert.ok(Math.abs(glow.alpha * glow.fills[0] - (0.5 + 0.2 * (f.height - 1))) < 1e-9, 'the head glow as bright as the flame is tall');
  // A light that changes colour redraws it.
  const before = drawn.shapes;
  torches.sync([{ ...spec, color: '#2a6bff' }]); torches.tick(1);
  assert.ok(drawn.shapes - before >= 15, 'redrawn in the new colour');
});

test('A13.2: a held lantern draws its lit inside and halo once; the flicker fades them as before', () => {
  const { drawn, PIXI } = counting();
  const root = new PIXI.Container();
  const lanterns = createHeldLanterns({ PIXI, root: () => root });
  lanterns.sync([{ key: 'k', x: 500, y: 500, width: 100, visible: true }]);
  lanterns.tick(0);
  const first = drawn.shapes;
  const frames = 30;
  for (let i = 1; i <= frames; i++) lanterns.tick(i / 30);
  // Before: 8 shapes inside and 12 halo rings every frame.
  assert.equal(drawn.shapes, first, 'nothing redrawn while it only flickers');
  const box = root.children[0];
  const [halo, , lit] = box.children;
  const f = flicker('k', frames / 30), heat = Math.max(0.75, Math.min(1.15, f.height));
  assert.ok(halo.alpha <= 1 && lit.alpha <= 1, 'kept to what PIXI draws');
  assert.ok(Math.abs(halo.alpha * halo.fills[0] - 0.016 * heat) < 1e-9, 'the halo as warm as the flame');
  assert.ok(Math.abs(lit.alpha * lit.fills[0] - 0.6 * heat) < 1e-9 && Math.abs(lit.alpha * lit.fills[1] - 0.22 * heat) < 1e-9, 'the inside lit as before');
});

// ---- A13.3: prints lying still -------------------------------------------------------------------------------------

test('A13.3: a print lying still is drawn once and left until it starts to fade, exactly as particleState has it', () => {
  let time = 0;
  const live = new Set();
  let updates = 0;
  const layer = {
    addParticle(spec) { const h = { spec, state: null, updates: 0 }; live.add(h); return h; },
    updateParticle(h, state) { h.state = state; h.updates++; updates++; },
    removeParticle(h) { live.delete(h); },
    addShadow: () => ({}), updateShadow() {}, removeShadow() {}, clear() { live.clear(); },
  };
  const tok = { id: 't', x: 0, y: 0, width: 100, elevation: 0, base: 0, visible: true };
  const feel = createMovementFeel({ tokens: () => [tok], floorAt: () => 'snow', enabled: () => true, density: () => 1, grid: () => 100, distance: () => 5, now: () => time, layer });
  feel.tick();
  for (let i = 1; i <= 3; i++) { tok.x = i * STRIDE * 100; time += 16; feel.tick(); }
  // The dust settles and goes; the prints stay.
  time += 2000; feel.tick();
  const prints = [...live].filter((h) => h.spec.kind === 'print');
  assert.ok(prints.length > 0, 'prints laid');
  const counts = prints.map((h) => h.updates);
  for (let i = 0; i < 60; i++) { time += 16; feel.tick(); }
  assert.deepEqual(prints.map((h) => h.updates), counts, 'not touched while they lie still');
  for (const h of prints) assert.ok(h.state.alpha > 0, 'drawn, and showing');
  // Then it fades as it did.
  const print = prints[0];
  time += print.spec.life * 0.8; feel.tick();
  if (live.has(print)) {
    assert.ok(print.updates > counts[0], 'updated again once fading');
    assert.ok(print.state.alpha < print.spec.alpha, 'fading');
  }
  // A still print's state is the one particleState gives at any age in its still stretch.
  const spec = print.spec, a = spec.delay + 1, b = spec.delay + spec.life * spec.hold * 0.99;
  assert.deepEqual(particleState(spec, a), particleState(spec, b));
  assert.ok(updates > 0);
});

test('A13.3: lyingStill only for marks that truly do not change before their fade', () => {
  const { lyingStill } = feelModule;
  assert.equal(typeof lyingStill, 'function');
  const print = { x: 0, y: 0, vx: 0, vy: 0, alpha: 0.7, grow: 0, delay: 0, spin: 0, life: 1000, hold: 0.5 };
  assert.ok(lyingStill(print, 100));
  assert.ok(!lyingStill(print, 600), 'fading');
  assert.ok(!lyingStill({ ...print, delay: 50 }, 10), 'not down yet');
  assert.ok(!lyingStill({ ...print, vx: 1 }, 100), 'sliding');
  assert.ok(!lyingStill({ ...print, grow: 0.2 }, 100), 'growing');
  assert.ok(!lyingStill({ ...print, sway: 0.3 }, 100), 'springing back');
  assert.ok(!lyingStill({ ...print, twinkle: 2 }, 100), 'twinkling');
  assert.ok(!lyingStill({ ...print, hold: 0 }, 100), 'fading from the start');
  assert.ok(!lyingStill({ ...print, hold: 1.5 }, 1200), 'gone at its life whatever its hold');
});
