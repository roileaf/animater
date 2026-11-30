// Paulomat (Discord): a psychic boss arrival's circle "seems to be fitted to the wrong scale variable", clearest on a giant
// rat burrowing in. The mind's tremble (psychic, and void) rings the creature with a dark haze whose clear inner edge was
// sized from its squares, so on art scaled bigger or smaller than them (or still rising out of the ground) the edge cut
// across the creature. It now rings the art as drawn, around the art's own middle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlastReactions, artMiddle, HAZE_SIZE, FIRE_SIZE } from '../../scripts/engines/motion/blast-reactions.mjs';
import { arrivalTimeline } from '../../scripts/engines/showcase/boss-arrivals.mjs';

// A fake PIXI that records where each drawn mesh is put and how big.
function stage(mesh, footprint) {
  const drawn = [];
  class Geometry { addAttribute() { return this; } addIndex() { return this; } }
  class Mesh { constructor(g, shader) { this.shader = shader; this.at = null; this.size = null; this.position = { set: (x, y) => { this.at = { x, y }; } }; this.scale = { set: (s) => { this.size = s; } }; drawn.push(this); } destroy() { this.destroyed = true; } }
  class Filter { constructor(v, f, uniforms) { this.uniforms = uniforms; } }
  const PIXI = { Geometry, Mesh, Filter, Shader: { from: (v, frag, uniforms) => ({ frag, uniforms }) }, BLEND_MODES: { ADD: 1 } };
  const layer = createBlastReactions({ PIXI, root: () => ({ addChild() {} }), meshOf: () => mesh, sizeOf: () => footprint, grid: () => 100 });
  return { layer, drawn };
}
// A token's art: `squares` at a 100px grid, drawn at `scale` (its texture scale times any arrival's scale).
const token = ({ squares = 1, scale = 1, x = 500, y = 500, anchorX = 0.5, anchorY = 0.5, flip = 1, rotation = 0 } = {}) => ({
  tint: 0xffffff, destroyed: false, filters: null, rotation, position: { x, y }, anchor: { x: anchorX, y: anchorY },
  scale: { x: flip * scale, y: scale }, width: squares * 100 * scale, height: squares * 100 * scale,
});

test('the haze rings the art as drawn, for any size and texture scale', () => {
  const cases = [
    ['Small, 1 square at 0.8', 1, 0.8], ['Tiny, half a square', 0.5, 1], ['Tiny, 1 square at 0.6', 1, 0.6],
    ['Medium', 1, 1], ['Large', 2, 1], ['Huge', 3, 1], ['1 square, art scaled to 2', 1, 2],
    ['a giant rat halfway out of the ground (burrow rise, 0.6)', 1, 0.8 * 0.6],
  ];
  for (const [name, squares, scale] of cases) {
    const mesh = token({ squares, scale }), { layer, drawn } = stage(mesh, squares * 100);
    layer.play('tremble', [{ id: 'a', x: 0, y: 0 }], { seconds: 2 }); layer.tick(0.3);
    const haze = drawn[0];
    assert.equal(haze.size, squares * 100 * scale * HAZE_SIZE, name);
    // The clear inner edge sits at 0.44 of the art across: inside the art, never cutting across it or floating off it.
    assert.ok(Math.abs(haze.size * haze.shader.uniforms.uR - squares * 100 * scale * 0.44) < 1e-6, name);
    assert.deepEqual(haze.at, { x: 500, y: 500 }, name);
  }
});

test('it follows the art as a burrowing boss rises: the haze grows with it, frame by frame', () => {
  const mesh = token({ scale: 0.6 }), { layer, drawn } = stage(mesh, 100);
  layer.play('tremble', [{ id: 'a', x: 0, y: 0 }], { seconds: 2 }); layer.tick(0.2);
  const first = drawn[0].size;
  mesh.width = mesh.height = 100; mesh.scale = { x: 1, y: 1 }; layer.tick(0.2);
  assert.ok(first < drawn[0].size); assert.equal(drawn[0].size, 100 * HAZE_SIZE);
});

test('around the art\'s own middle: a token hung off its middle, mirrored or turned', () => {
  // Hung by a point below its middle (anchorY 0.75): the art's middle is a quarter of it above where it is placed.
  assert.deepEqual(artMiddle(token({ anchorY: 0.75 })), { x: 500, y: 475 });
  assert.deepEqual(artMiddle(token({ anchorX: 0.25, flip: -1 })), { x: 475, y: 500 });
  const turned = artMiddle(token({ anchorY: 0.75, rotation: Math.PI / 2 }));
  assert.ok(Math.abs(turned.x - 525) < 1e-9 && Math.abs(turned.y - 500) < 1e-9);
  assert.deepEqual(artMiddle(token()), { x: 500, y: 500 }, 'hung by its middle, as tokens are by default');
  const mesh = token({ anchorY: 0.75 }), { layer, drawn } = stage(mesh, 100);
  layer.play('tremble', [{ id: 'a', x: 0, y: 0 }], { seconds: 2 }); layer.tick(0.3);
  assert.deepEqual(drawn[0].at, { x: 500, y: 475 });
});

test('the flames still keep to its squares (art scaled up burned several squares tall)', () => {
  const mesh = token({ scale: 3 }), { layer, drawn } = stage(mesh, 100);
  layer.play('burn', [{ id: 'a', x: 0, y: 0 }], { seconds: 2 }); layer.tick(0.3);
  assert.equal(drawn[0].size, 100 * FIRE_SIZE);
});

// (A void arrival is a dark plume instead; the void trembles creatures its blasts catch, and in a defeat.)
test('every arrival trembles a psychic boss at its reveal, through the same haze', () => {
  const modes = ['walk', 'fly', 'burrow', 'swim', 'climb', 'incorporeal', 'teleport', 'dormant', 'amorphous', 'swarm'];
  const noop = () => null, fx = new Proxy({}, { get: () => noop });
  for (const energy of ['psychic']) for (const mode of modes) {
    const reacts = [];
    const ctx = { fx, R: 50, grid: 100, at: { x: 500, y: 500 }, energy, weight: 'medium', seed: 1, texture: null, reach: 2000,
      react: (k, s) => reacts.push([k, s]), unhide: noop, flyover: noop, kick: noop, flinch: noop, lightsFor: noop, look: noop };
    const tl = arrivalTimeline(mode, ctx);
    for (const [, fn] of tl.events) fn();
    assert.deepEqual(reacts, [['tremble', 2]], `${mode} ${energy}`);
  }
});
