// Roi: "The waves rerender on every movement." With a sea's "Waves break on tokens" on, every token's move changed the
// sea's hulls, and the hulls were part of the key that says whether a water is the same: the whole sea was dropped and
// built again (its shape, its shore, its depth, its flow, a new mesh) for one token's step. A move now changes only the
// picture of where the hulls are, on the sea already drawn.
import test from 'node:test';
import assert from 'node:assert/strict';

function fakePIXI() {
  const programs = new Map();
  class Program { static from(v, f) { const k = v + f; if (!programs.has(k)) programs.set(k, { vertexSrc: v, fragmentSrc: f, glPrograms: {} }); return programs.get(k); } }
  class Geometry { addAttribute() { return this; } addIndex() { return this; } }
  class Mesh { constructor(g, shader) { this.shader = shader; this.visible = true; this.renderable = true; } destroy() { this.gone = true; } }
  let made = 0;
  const texture = () => { made++; const t = { valid: true, destroyed: false, baseTexture: {}, destroy() { t.destroyed = true; } }; return t; };
  return {
    Program, Geometry, Mesh, Buffer: function () {}, BaseTexture: Object.assign(function () { return {}; }, { fromBuffer: () => ({}) }),
    Texture: Object.assign(function () { return texture(); }, { EMPTY: {}, WHITE: { white: true }, fromBuffer: () => texture() }),
    SCALE_MODES: { LINEAR: 1, NEAREST: 0 }, WRAP_MODES: { CLAMP: 0, REPEAT: 1 }, MIPMAP_MODES: { ON: 1 }, ALPHA_MODES: { NO_PREMULTIPLIED_ALPHA: 0 },
    Shader: { from: (v, f, uniforms) => ({ uniforms, program: Program.from(v, f) }) }, get made() { return made; },
  };
}
const layer = () => { const c = { children: [], addChild: (m) => { c.children.push(m); m.parent = c; }, removeChild: (m) => { c.children = c.children.filter((x) => x !== m); } }; return c; };

test('a token moving in a sea swaps only where the waves break, on the sea already drawn', async () => {
  const { createWaterEngine } = await import('../../../scripts/engines/motion/water-engine.mjs');
  const saved = { document: globalThis.document, ImageData: globalThis.ImageData };
  // (A 2d canvas that reads back a token's picture as solid wherever anything was drawn.)
  const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(t.drew ? 255 : 0) }) : k === 'drawImage' ? () => { t.drew = true; } : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  globalThis.document = { createElement: () => ({ getContext: () => ctx2d, width: 0, height: 0 }) };
  globalThis.ImageData = class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } };
  try {
    const PIXI = fakePIXI(), root = layer();
    const water = createWaterEngine({ PIXI, root: () => root, grid: () => 100, ready: () => true });
    const floor = { floor: { texture: { valid: true }, rect: { x: 0, y: 0, width: 2000, height: 2000 } } };
    const sea = (hulls) => ({ id: 'ocean', areas: [Object.assign([0, 0, 1600, 0, 1600, 1600, 0, 1600], { holes: [] })], kind: 'sea', waves: 1.57, hulls });
    const token = (x) => ({ id: 'token.fromin', src: 'fromin.webp', source: { width: 256, height: 256 }, x, y: 800, width: 100, height: 100 });

    water.sync([sea([])], floor);
    const [mesh] = root.children;
    assert.equal(mesh.shader.uniforms.uHullOn, 0, 'no token, no break');

    water.sync([sea([token(400)])], floor);
    assert.deepEqual(root.children, [mesh], 'the same sea: not built again for a token stepping in');
    assert.equal(mesh.gone, undefined);
    assert.equal(mesh.shader.uniforms.uHullOn, 1, 'the waves break on it');
    const first = mesh.shader.uniforms.uHull;

    water.sync([sea([token(700)])], floor);
    assert.deepEqual(root.children, [mesh], 'nor for it moving on');
    assert.notEqual(mesh.shader.uniforms.uHull, first, 'where they break moves with it');
    assert.equal(first.destroyed, true, 'the old picture let go');

    const before = PIXI.made;
    water.sync([sea([token(700)])], floor);
    assert.equal(PIXI.made, before, 'nothing redrawn when nothing moved');

    water.sync([sea([])], floor);
    assert.deepEqual(root.children, [mesh]);
    assert.equal(mesh.shader.uniforms.uHullOn, 0, 'gone from the sea: no break');
  } finally { Object.assign(globalThis, saved); }
});

// Roi's Fromin (1 square, scale 0.8, a round portrait) on an 8088-wide sea: the hull was blurred by 0.9 of a square,
// more than the token itself, and its picture's see-through corners thinned it further: the field came out empty
// (max 0) and no wave ever broke on it. Each hull is now taken as solid where it is drawn, and blurred by at most a
// part of its own size, so a small token keeps a hard edge for the waves and a ship still gets its wide one.
test('a hull is blurred by at most a part of its own size', async () => {
  const { hullBlur } = await import('../../../scripts/engines/motion/water-engine.mjs');
  const k = 1024 / 8088, wide = 100 * k * 0.9;
  const fromin = { width: 80, height: 80, scaleX: 1, scaleY: 1 };
  assert.ok(hullBlur(wide, fromin, k) <= 0.35 * 80 * k + 1e-9, 'a small token: about a third of its size');
  assert.ok(hullBlur(wide, fromin, k) >= 1, 'never no blur at all');
  const ship = { width: 600, height: 300, scaleX: 1, scaleY: 1 };
  assert.equal(hullBlur(wide, ship, k), wide, 'a ship: the full halo');
  assert.equal(hullBlur(wide, { ...fromin, scaleX: -1 }, k), hullBlur(wide, fromin, k), 'mirrored is the same size');
  assert.equal(hullBlur(0, ship, k), 0, 'no blur asked: none');
});

test('water told where to lie is drawn there, not with the map\'s', async () => {
  const { createWaterEngine } = await import('../../../scripts/engines/motion/water-engine.mjs');
  const saved = { document: globalThis.document, ImageData: globalThis.ImageData };
  const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  globalThis.document = { createElement: () => ({ getContext: () => ctx2d, width: 0, height: 0 }) };
  globalThis.ImageData = class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } };
  try {
    const root = layer(), own = layer(), water = createWaterEngine({ PIXI: fakePIXI(), root: () => root }), areas = [[0, 0, 100, 0, 100, 100, 0, 100]];
    water.sync([{ id: 'pit', areas, kind: 'still', root: own }, { id: 'pond', areas, kind: 'still' }]);
    assert.equal(own.children.length, 1); assert.equal(root.children.length, 1);
    water.sync([]); assert.equal(own.children.length, 0);
  } finally { Object.assign(globalThis, saved); }
});
