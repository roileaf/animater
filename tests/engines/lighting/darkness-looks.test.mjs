import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DARK_LOOKS, darkLookOf, darkFragment, stepDark, installDarkLooks } from '../../../scripts/engines/lighting/darkness-looks.mjs';
import { DARK_BODIES } from '../../../scripts/engines/lighting/darkness-look-shaders.mjs';
import { LIGHT_LOOKS, FANTASY, SCIFI } from '../../../scripts/engines/lighting/light-looks.mjs';

const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');

test('eight darkness looks, each with its shader, a name of its own and a heading', () => {
  const looks = Object.values(DARK_LOOKS);
  assert.equal(looks.length, 8);
  assert.deepEqual(new Set(looks.map((e) => e.look)), new Set(Object.keys(DARK_BODIES)));
  assert.equal(new Set(looks.map((e) => e.label)).size, 8);
  for (const e of looks) { assert.ok([FANTASY, SCIFI].includes(e.group)); assert.ok(Number.isInteger(e.color)); }
  for (const [look, body] of Object.entries(DARK_BODIES)) {
    assert.match(body, /void look\(vec2 q, vec2 p, float d, out float k, out vec3 g\)/, look);
    assert.equal([...body].filter((c) => c === '{').length, [...body].filter((c) => c === '}').length, look);
  }
  // Foundry's names and the light looks' are never taken.
  for (const type of Object.keys(DARK_LOOKS)) { assert.ok(!Object.hasOwn(LIGHT_LOOKS, type), type); assert.ok(!['magicalGloom', 'roiling', 'hole', 'denseSmoke'].includes(type)); }
  assert.equal(darkLookOf('animaterSwarm'), 'swarm'); assert.equal(darkLookOf('hole'), null); assert.equal(darkLookOf('toString'), null);
});

test("each joins Foundry's darkness list with a darkness shader, and keeps Foundry's own", () => {
  class AdaptiveDarknessShader { static SHADER_HEADER = 'H'; static FRAGMENT_BEGIN = 'B'; static FRAGMENT_END = 'E'; static PERCEIVED_BRIGHTNESS = ''; static get defaultUniforms() { return { color: [1, 1, 1] }; } get isRequired() { return true; } }
  const list = { hole: { label: 'Black Hole' } };
  installDarkLooks({ list, shaders: { AdaptiveDarknessShader }, drawable: () => false });
  assert.equal(list.hole.label, 'Black Hole');
  for (const [type, e] of Object.entries(DARK_LOOKS)) {
    const entry = list[type]; assert.equal(entry.label, e.label); assert.equal(entry.group, e.group);
    assert.ok(entry.darknessShader.prototype instanceof AdaptiveDarknessShader);
    const src = entry.darknessShader._createFragmentShader();
    assert.ok(src.startsWith('H')); assert.match(src, /void main\(\) \{\s+B/); assert.match(src, /E\s+\}$/); assert.ok(src.includes(DARK_BODIES[e.look]));
    assert.deepEqual(Object.keys(entry.darknessShader.defaultUniforms).sort(), ['C', 'K', 'R', 'T', 'color', 'lkPlace', 'lkPower', 'uDir'].sort());
    assert.equal(new entry.darknessShader().isRequired, false, 'waits for its shader');
  }
  assert.match(main, /installDarkLooks\(\{ list: CONFIG\.Canvas\.darknessAnimations/);
});

test("a look's clock follows Speed, and its uniforms follow the light", () => {
  const u = { uDir: [0, 0], lkPlace: [0, 0], C: [0, 0, 0] }, source = { animation: { seed: 0 }, data: { radius: 200, x: 100, y: 50, rotation: 90, alpha: 0.5, color: null }, layers: { darkness: { shader: { uniforms: u } } } };
  installDarkLooks({ list: {}, shaders: { AdaptiveDarknessShader: class {} }, grid: () => 100 });
  stepDark(source, DARK_LOOKS.animaterRift, 10); const t0 = u.T;
  stepDark(source, DARK_LOOKS.animaterRift, 10.05, { speed: 10 }); assert.ok(Math.abs(u.T - t0 - 0.1) < 1e-9);
  stepDark(source, DARK_LOOKS.animaterRift, 10.1, { speed: 0 }); assert.ok(Math.abs(u.T - t0 - 0.1) < 1e-9, 'Speed 0 stands still');
  stepDark(source, DARK_LOOKS.animaterRift, 10.15, { speed: 5, calm: true }); assert.ok(Math.abs(u.T - t0 - 0.1125) < 1e-9, 'a quarter pace with flashing off');
  assert.equal(u.R, 124); assert.equal(u.K, 1); assert.ok(Math.abs(u.uDir[0] + 1) < 1e-9); assert.equal(u.lkPower, 1);
  assert.ok(u.C[2] > u.C[0], 'its own violet when the light has no colour');
  source.data.color = 0xff0000; stepDark(source, DARK_LOOKS.animaterRift, 10.2); assert.equal(u.C[0], 1); assert.equal(u.C[1], 0);
});

test('the shader darkens the map as the scene is round it, then by the look, and adds the glow, inside the reach only', () => {
  const src = darkFragment('', '', '', 'eclipse');
  assert.match(src, /lkQ = \(vUvs \* 2\.0 - 1\.0\) \* R \/ max\(borderDistance/);
  assert.match(src, /finalColor = finalColor \* mix\(ambientDaylight, ambientDarkness, darknessLevel\) \* \(1\.0 - lkK\)/);
  assert.match(src, /if \( lkD < R/);
});
