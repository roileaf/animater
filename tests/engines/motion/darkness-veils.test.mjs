import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDarknessVeils, veilFragment } from '../../../scripts/engines/motion/darkness-veils.mjs';
import { DARK_BODIES } from '../../../scripts/engines/lighting/darkness-look-shaders.mjs';

const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');

test('the veil draws only the dark and the glow, never the map, and nothing where this screen can see', () => {
  for (const look of Object.keys(DARK_BODIES)) {
    const src = veilFragment(look);
    assert.ok(src.includes(DARK_BODIES[look]), look);
    assert.doesNotMatch(src, /primaryTexture|uMap/, 'no picture of what is under it');
    assert.match(src, /texture2D\(uVision, vSamplerUvs\)/);
    assert.match(src, /gl_FragColor = vec4\(\(C \* 0\.28 \* k \* \(1\.0 - k\) \+ max\(g, 0\.0\) \* lkPower\) \* fade, k \* fade\)/);
  }
});

class Node { constructor() { this.children = []; this.position = { set: (x, y) => { this.x = x; this.y = y; } }; this.scale = { set: (s) => { this.s = s; } }; }
  addChild(...c) { this.children.push(...c); return c[0]; } destroy() { this.destroyed = true; } }
class Graphics extends Node { clear() { this.drawn = []; return this; } beginFill() { return this; } endFill() { return this; } drawPolygon(p) { this.drawn.push(['poly', p.length]); return this; } drawCircle(...a) { this.drawn.push(['circle', ...a]); return this; } }
const PIXI = { Container: Node, Graphics, Mesh: class extends Node { constructor(g, shader) { super(); this.shader = shader; } }, Shader: class { constructor(p, u) { this.uniforms = u; } },
  Geometry: class { addAttribute() { return this; } addIndex() { return this; } }, Program: { from: (v, f, n) => ({ n }) }, Texture: { EMPTY: 'empty' } };

test('one veil a darkness, following its look, place, shape and clock, gone with it', () => {
  const root = new Node(), veils = createDarknessVeils({ PIXI, root: () => root, vision: () => 'vision', screen: () => [1400, 900] });
  const spec = { key: 'a', look: 'rift', x: 300, y: 200, radius: 180, shape: null, uniforms: { R: 180, T: 70, K: 1.2, lkPower: 1, uDir: [1, 0], lkPlace: [3, 4], C: [0.5, 0.2, 0.9] } };
  veils.sync([spec]); assert.equal(veils.count, 1);
  const box = root.children[0], mesh = box.children[0], u = mesh.shader.uniforms;
  assert.equal(box.mask, box.children[1]); assert.deepEqual(box.mask.drawn, [['circle', 300, 200, 180]]);
  assert.equal(mesh.x, 300); assert.equal(mesh.s, 180); assert.equal(u.T, 70); assert.equal(u.K, 1.2); assert.equal(u.uDir[0], 1); assert.ok(Math.abs(u.C[2] - 0.9) < 1e-6); assert.equal(u.uVision, 'vision'); assert.equal(u.screenDimensions[0], 1400);
  veils.sync([{ ...spec, shape: [0, 0, 400, 0, 400, 400, 0, 400], uniforms: { ...spec.uniforms, T: 71 } }]); assert.deepEqual(box.mask.drawn, [['poly', 8]], 'walls cut it'); assert.equal(u.T, 71);
  veils.sync([{ ...spec, look: 'eclipse' }]); assert.ok(box.destroyed, 'another look, another shader'); assert.equal(veils.count, 1);
  veils.sync([]); assert.equal(veils.count, 0);
});

test('drawn above the grey for players only where Foundry hides the darkness, and a light can say No', () => {
  assert.match(main, /createDarknessVeils\(\{ PIXI: globalThis\.PIXI, root: \(\) => canvas\.interface/);
  assert.match(main, /masked = canvas\.scene\?\.tokenVision && \(canvas\.effects\.visionSources\.some\(\(s\) => s\.active\) \|\| !game\.user\?\.isGM\)/);
  assert.match(main, /if \(seen === false \|\| seen === "false"\) continue;/);
  assert.match(main, /buttons\("darkSeen", "Players see it"/);
  assert.match(main, /show\("seen", !!darkLookOf\(v\)\)/);
});
