import test from 'node:test';
import assert from 'node:assert/strict';
import { createBossFx, MOST_PUFFS, MOST_STAINS, MOST_GLINTS } from '../../../scripts/engines/showcase/boss-fx.mjs';

function rig({ nullGlow = false } = {}) {
  const made = [];
  class Container { constructor() { this.children = []; this.destroyed = false; } addChild(c) { if (c.parent) c.parent.removeChild(c); this.children.push(c); c.parent = this; return c; } removeChild(c) { this.children = this.children.filter((k) => k !== c); c.parent = null; } }
  class Sprite extends Container { constructor(texture) { super(); this.texture = texture; this.anchor = { set() {} }; this.position = { set: (x, y) => { this.x = x; this.y = y; } }; this.alpha = 1; this.tint = 0xffffff; this.rotation = 0; this.width = 0; this.height = 0; this.blendMode = 0; this.filters = null; made.push(this); } destroy() { this.destroyed = true; this.parent?.removeChild(this); } }
  class Graphics extends Container { constructor() { super(); this.draws = 0; made.push(this); } clear() { this.draws = 0; return this; } lineStyle() { return this; } beginFill() { return this; } endFill() { return this; } drawCircle() { this.draws++; return this; } drawPolygon() { this.draws++; return this; } moveTo() { return this; } lineTo() { this.draws++; return this; } destroy() { this.destroyed = true; this.parent?.removeChild(this); } }
  class BlurFilter { constructor(s) { this.strength = s; } }
  const PIXI = { Container, Sprite, Graphics, BlurFilter, Texture: { from: (c) => ({ canvas: c }) }, BLEND_MODES: { ADD: 1, NORMAL: 0 } };
  let canvases = 0;
  const makeCanvas = (w, h) => { canvases++; return { width: w, height: h, getContext: () => ({ createImageData: (a, b) => ({ data: new Uint8ClampedArray(a * b * 4) }), putImageData() {}, createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, set fillStyle(v) {} }) }; };
  const layers = { ground: new Container(), smoke: new Container(), glow: new Container() };
  const fx = createBossFx({ PIXI, makeCanvas, ground: () => layers.ground, smoke: () => layers.smoke, glow: () => (nullGlow ? null : layers.glow) });
  return { fx, layers, made, canvases: () => canvases };
}
const puffKids = (r) => [...r.layers.smoke.children, ...r.layers.glow.children, ...r.layers.ground.children].filter((c) => c.texture);

test('puffs are capped', () => {
  const r = rig();
  for (let i = 0; i < 400; i++) r.fx.puff({ x: i, y: 0, layer: ['smoke', 'dust', 'glow'][i % 3] });
  assert.ok(puffKids(r).length <= MOST_PUFFS);
  assert.ok(puffKids(r).length > 0);
});

test('glints are capped per call and in all', () => {
  const r = rig();
  const list = Array.from({ length: 100 }, (_, i) => ({ x: i, y: 0, vx: 0, vy: 0, life: 5, color: 0xffffff, size: 1 }));
  r.fx.glints(list);
  assert.equal(r.fx.glintCount, MOST_GLINTS);
  r.fx.glints(list); r.fx.glints(list);
  assert.equal(r.fx.glintCount, MOST_GLINTS * 2);
});

test('puffs expire', () => {
  const r = rig();
  r.fx.puff({ x: 0, y: 0, life: 2 }); r.fx.dustRing(0, 0, 80, 1); r.fx.plume(0, 0, 80);
  assert.ok(puffKids(r).length > 10);
  r.fx.tick(0.5); r.fx.tick(10);
  assert.equal(puffKids(r).length, 0);
  assert.equal(r.fx.puffCount, 0);
});

test('dust goes into the smoke layer; glow puffs are additive in the glow layer', () => {
  const r = rig();
  r.fx.puff({ x: 0, y: 0, layer: 'dust' }); r.fx.puff({ x: 0, y: 0, layer: 'glow' }); r.fx.puff({ x: 0, y: 0 });
  assert.equal(r.layers.smoke.children.length, 2);
  assert.equal(r.layers.glow.children.length, 1);
  assert.equal(r.layers.glow.children[0].blendMode, 1);
});

test('clear destroys everything but keeps textures for reuse', () => {
  const r = rig();
  r.fx.puff({ x: 0, y: 0 }); r.fx.dustRing(0, 0, 50); r.fx.stain(0, 0, 50, 0.5); r.fx.ripple(0, 0, 5, 50);
  r.fx.glints([{ x: 0, y: 0, life: 1 }]); r.fx.embers(1, { x: 0, y: 0, R: 100 }); r.fx.shadow({}); r.fx.ribbon();
  r.fx.tick(0.1);
  const textures = r.canvases();
  r.fx.clear();
  assert.ok(r.made.length > 5);
  assert.ok(r.made.every((m) => m.destroyed === true));
  assert.equal(r.fx.stainCount, 0); assert.equal(r.fx.puffCount, 0); assert.equal(r.fx.glintCount, 0);
  r.fx.puff({ x: 0, y: 0 }); r.fx.stain(0, 0, 10, 1);
  assert.equal(r.canvases(), textures, 'no new textures');
});

test('stains are capped, persist through ticks, then fade to nothing', () => {
  const r = rig();
  for (let i = 0; i < MOST_STAINS + 10; i++) r.fx.stain(i, 0, 40, 0.5);
  assert.equal(r.fx.stainCount, MOST_STAINS);
  r.fx.tick(30); assert.equal(r.fx.stainCount, MOST_STAINS);
  const s = r.fx.stain(0, 0, 40, 0.6);
  r.fx.fadeStains(2); r.fx.tick(1);
  assert.ok(s.alpha < 0.6 && s.alpha > 0, 'half faded');
  r.fx.tick(1.5);
  assert.equal(r.fx.stainCount, 0); assert.equal(s.destroyed, true);
});

test('ripples draw into one graphics on the ground, honour delay, and finish', () => {
  const r = rig();
  r.fx.ripple(0, 0, 5, 50, 1, 0.3, 0xffffff, 2, 0.5);
  r.fx.tick(0.1);
  const g = r.layers.ground.children.find((c) => c.draws !== undefined);
  assert.equal(g.draws, 0, 'not started yet');
  r.fx.tick(0.6); assert.equal(g.draws, 1);
  r.fx.tick(2); assert.equal(g.draws, 0);
  assert.equal(r.layers.ground.children.filter((c) => c.draws !== undefined).length, 1);
});

test('embers lay a bed of additive glows, and fade out at level 0', () => {
  const r = rig();
  r.fx.embers(1, { x: 100, y: 100, R: 80 }); r.fx.tick(0.1);
  const glows = r.layers.glow.children.filter((c) => c.texture);
  assert.ok(glows.length >= 4 && glows.every((c) => c.blendMode === 1 && c.alpha > 0));
  r.fx.embers(0, { x: 100, y: 100, R: 80 }); r.fx.tick(0.1);
  assert.ok(glows.every((c) => c.alpha === 0));
});

test('shadow is a black blurred sprite on the ground', () => {
  const r = rig(); const tex = {};
  const s = r.fx.shadow(tex);
  assert.equal(s.texture, tex); assert.equal(s.tint, 0); assert.equal(s.filters[0].strength, 8);
  assert.equal(r.layers.ground.children.includes(s), true);
});

// A swim or climb arrival stopped or ended keeps no shadow on the ground; the rest of what was drawn fades as before.
test('dropShadows destroys the shadows only', () => {
  const r = rig();
  const a = r.fx.shadow({}), b = r.fx.shadow({}), st = r.fx.stain(0, 0, 50, 0.3);
  r.fx.puff({ x: 0, y: 0 });
  r.fx.dropShadows();
  assert.ok(a.destroyed && b.destroyed);
  assert.equal(r.layers.ground.children.includes(a), false);
  assert.equal(st.destroyed, false); assert.equal(r.fx.stainCount, 1); assert.equal(r.fx.puffCount, 1);
  assert.doesNotThrow(() => { r.fx.dropShadows(); r.fx.tick(0.1); r.fx.clear(); });
});

test('missing containers make every call a no-op', () => {
  const r = rig({ nullGlow: true });
  assert.doesNotThrow(() => { r.fx.puff({ x: 0, y: 0, layer: 'glow' }); r.fx.glints([{ x: 0, y: 0 }]); r.fx.embers(1, { x: 0, y: 0, R: 50 }); r.fx.tick(1); });
  assert.equal(r.fx.glintCount, 0);
});

// Live run 3: the ooze's pool read as a soft vignette. The kit has a pool stain with a defined edge and a thin rim.
test('a pool stain has a hard edge and a rim stain is a thin ring; both fade as stains do', () => {
  const stops = [];
  class Sprite { constructor(t) { this.texture = t; this.anchor = { set() {} }; this.position = { set() {} }; } destroy() { this.destroyed = true; } }
  const ground = { children: [], addChild(c) { this.children.push(c); } };
  const makeCanvas = () => { const mine = []; stops.push(mine); return { getContext: () => ({ createRadialGradient: () => ({ addColorStop: (at, c) => mine.push([at, Number(/,\s*([\d.]+)\)$/.exec(c)[1])]) }), fillRect() {}, set fillStyle(v) {} }) }; };
  const fx = createBossFx({ PIXI: { Sprite, Texture: { from: (c) => ({ c }) }, BLEND_MODES: { ADD: 1 } }, makeCanvas, ground: () => ground, smoke: () => null, glow: () => null });
  const soft = fx.stain(0, 0, 100, 0.5), pool = fx.stain(0, 0, 100, 0.9, 0x0b0907, 'pool'), rim = fx.stain(0, 0, 100, 0.3, 0xd8e0c8, 'rim');
  assert.ok(soft.texture !== pool.texture && pool.texture !== rim.texture && soft.texture !== rim.texture, 'three textures');
  assert.equal(fx.stain(0, 0, 50, 0.5, 0, 'pool').texture, pool.texture, 'made once');
  const [, poolStops, rimStops] = stops, alphaAt = (list, at) => list.find((s) => Math.abs(s[0] - at) < 1e-9)?.[1];
  assert.ok(poolStops.filter((s) => s[1] === 1).some((s) => s[0] >= 0.75), 'solid out to three quarters of its radius');
  assert.equal(alphaAt(poolStops, 1), 0);
  assert.ok(poolStops.every(([a, v]) => a < 0.75 || a >= 0.9 || v >= 0.8), 'then a short, hard falloff');
  assert.equal(alphaAt(rimStops, 0), 0, 'a rim is hollow');
  const peak = rimStops.reduce((m, s) => (s[1] > m[1] ? s : m));
  assert.ok(peak[0] >= 0.8 && peak[0] <= 0.95 && peak[1] === 1, 'bright in a thin band near the edge');
  assert.equal(fx.stainCount, 4);fx.fadeStains(1);fx.tick(2);assert.equal(fx.stainCount, 0, 'they fade with the rest');
});

// The swarm's ribbons: a blurred shadow, the body with its edge, and the wing streaks, each one Graphics, redrawn in place.
const band = { left: [[0, 0], [10, 5], [20, 8]], right: [[0, 0], [10, -5], [20, -8]], streaks: [[2, 0, 9, 1, 0.4, 1.3]], alpha: 0.8 };
const graphicsIn = (layer) => layer.children.filter((c) => c.draws !== undefined);
test('a ribbon draws into one reused set of Graphics on the layer under the token', () => {
  const r = rig(), h = r.fx.ribbon(), made = r.made.length;
  // Live run 6: the edge is its own softly blurred line, so it reads dusty rather than as a hard wire.
  assert.equal(graphicsIn(r.layers.smoke).length, 4, 'shadow, body, edge, streaks');
  const [shadow, body, edge, streaks] = graphicsIn(r.layers.smoke);
  assert.equal(shadow.filters?.length, 1, 'the shadow is blurred');
  assert.equal(edge.filters?.length, 1, 'the edge is softened');
  for (let i = 0; i < 30; i++) h.draw(band);
  assert.equal(r.made.length, made, 'no new Graphics per draw');
  assert.ok(shadow.draws > 0 && body.draws > 0 && edge.draws > 0 && streaks.draws > 0, 'drawn');
  assert.equal(r.fx.ribbonCount, 1);
  h.draw({ left: [], right: [], streaks: [], alpha: 0 });
  assert.ok(shadow.draws === 0 && body.draws === 0 && edge.draws === 0 && streaks.draws === 0, 'an empty ribbon draws nothing');
});

test('a ribbon destroys itself, and clear and dropRibbons destroy them all', () => {
  const r = rig(), a = r.fx.ribbon();
  a.destroy();
  assert.equal(graphicsIn(r.layers.smoke).length, 0); assert.equal(r.fx.ribbonCount, 0);
  assert.doesNotThrow(() => { a.draw(band); a.destroy(); });
  r.fx.ribbon().draw(band); r.fx.ribbon(); const st = r.fx.stain(0, 0, 50, 0.3);
  r.fx.dropRibbons();
  assert.equal(graphicsIn(r.layers.smoke).length, 0); assert.equal(r.fx.ribbonCount, 0);
  assert.equal(st.destroyed, false, 'only the ribbons go');
  r.fx.ribbon(); r.fx.ribbon(); r.fx.clear();
  assert.equal(graphicsIn(r.layers.smoke).length, 0); assert.equal(r.fx.ribbonCount, 0);
  assert.ok(r.made.filter((m) => m.draws !== undefined).every((m) => m.destroyed));
});

test('with no smoke layer a ribbon is a harmless no-op', () => {
  const fx = createBossFx({ PIXI: { Graphics: class {}, BlurFilter: class {} }, ground: () => null, smoke: () => null, glow: () => null });
  const h = fx.ribbon();
  assert.doesNotThrow(() => { h.draw(band); h.destroy(); fx.dropRibbons(); fx.clear(); });
  assert.equal(fx.ribbonCount, 0);
});
