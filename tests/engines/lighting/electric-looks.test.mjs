import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ELECTRIC_LOOKS, electricLookOf, electricAt, burstAt, halfOf, installElectricLooks, stillElectric, PIECES } from '../../../scripts/engines/lighting/electric-looks.mjs';
import { sparkOf, sparkPlace, sparkStops, sparksOf, letterSpans, glassTint } from '../../../scripts/engines/motion/electric-lamps.mjs';
import { isFireLight, sparksLight } from '../../../scripts/engines/distortion/fire-haze.mjs';
import { lightDance } from '../../../scripts/engines/playback/surrounding-light.mjs';

const LOOKS = Object.values(ELECTRIC_LOOKS).map((e) => e.look);
const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');

// Each time the whole light rises by a tenth from where it had sunk to: one flash.
const flashes = (look, options) => {
  const at = []; let lo = 9, hi = 0, up = false;
  for (let t = 0; t < 240; t += 0.01) {
    const v = electricAt(look, t, options).level;
    if (up) { hi = Math.max(hi, v); if (v < hi - 0.1) { up = false; lo = v; } } else { lo = Math.min(lo, v); if (v > lo + 0.1) { up = true; hi = v; at.push(t); } }
  }
  let most = 0; for (let a = 0, b = 0; b < at.length; b++) { while (at[b] - at[a] >= 1) a++; most = Math.max(most, b - a + 1); }
  return most;
};

test('no look flashes more than three times in any second, at any speed or intensity', () => {
  for (const look of LOOKS) for (const speed of [1, 5, 10]) for (const intensity of [1, 5, 10]) assert.ok(flashes(look, { speed, intensity }) <= 3, `${look} at speed ${speed}, intensity ${intensity}`);
});

test('a screen that wants no flashing gets none, and Speed 0 stands still', () => {
  for (const look of LOOKS) assert.ok(flashes(look, { calm: true, intensity: 10 }) <= 1, look);
  for (const look of LOOKS) assert.deepEqual(electricAt(look, 3, { speed: 0 }).levels, electricAt(look, 91.7, { speed: 0 }).levels, look);
  assert.equal(electricAt('sparking', 3, { speed: 0 }).burst, null, 'and throws nothing');
});

test('tube, strobe and sparking lamp go dark, which Foundry\'s flicker never does; one end of the tube is worn', () => {
  const low = (look) => { let v = 9; for (let t = 0; t < 60; t += 0.01) v = Math.min(v, electricAt(look, t).level); return v; };
  for (const look of ['tube', 'strobe', 'sparking']) assert.ok(low(look) < 0.12, look);
  for (let t = 0; t < 20; t += 0.1) { const { levels } = electricAt('tube', t); assert.ok(levels[0] < levels[5]); assert.equal(levels.length, PIECES); }
});

test('only the loose letter of a sign goes out', () => {
  const least = new Array(PIECES).fill(9);
  for (let t = 0; t < 120; t += 0.02) electricAt('neon', t).levels.forEach((v, i) => { least[i] = Math.min(least[i], v); });
  assert.ok(least[3] < 0.2); least.forEach((v, i) => { if (i !== 3) assert.ok(v > 0.8, `letter ${i}`); });
});

test('bursts come one after another and never run backwards', () => {
  let last = burstAt(0);
  for (let t = 0; t < 60; t += 0.01) { const b = burstAt(t); assert.ok(b.age >= 0); assert.ok(b.n === last.n || b.n === last.n + 1); last = b; }
});

test('a light with an electric look is no fire and makes no embers, whatever its Fire says', () => {
  for (const type of Object.keys(ELECTRIC_LOOKS)) { assert.equal(isFireLight({ animation: { type } }, {}), false, type); assert.ok(electricLookOf(type)); }
  assert.equal(electricLookOf('torch'), null); assert.equal(electricLookOf(null), null); assert.equal(electricLookOf('toString'), null);
  assert.equal(sparksLight({ animation: { type: 'animaterSparking' } }, { sparks: 'true' }), false, 'it throws its own');
  assert.equal(sparksLight({ animation: { type: 'animaterTube' } }, { sparks: 'true' }), true);
});

test('shadows follow the light down to nothing', () => {
  assert.deepEqual(lightDance('animaterTube', {}, {}), { brightness: 1, sway: 0 }, 'before its first frame, steady');
  assert.deepEqual(lightDance('animaterStrobe', { electric: { level: 0.03 } }, {}), { brightness: 0.03, sway: 0 });
});

test('the looks join Foundry\'s list under one heading, and set their shaders', () => {
  const list = {}, Base = class { static get defaultUniforms() { return { ratio: 1 }; } };
  installElectricLooks({ list, shaders: { AdaptiveIlluminationShader: Base, AdaptiveColorationShader: Base }, now: () => 61000, grid: () => 100, scaleOf: () => 1, steady: () => false });
  assert.deepEqual(Object.values(list).map((e) => e.label), ['Failing tube', 'Alarm strobe', 'Neon sign', 'Sparking lamp']);
  for (const e of Object.values(list)) assert.equal(e.group, 'Animater: sci-fi and modern');
  const a = list.animaterNeon.illuminationShader.defaultUniforms, b = list.animaterNeon.illuminationShader.defaultUniforms;
  assert.equal(a.ratio, 1); assert.equal(a.elLevel.length, PIECES); assert.notEqual(a.elLevel, b.elLevel, 'no two lights share one list');
  const source = { data: { radius: 500, rotation: 90, animation: { type: 'animaterNeon' } }, animation: { seed: 4 }, layers: { illumination: { shader: { uniforms: a } }, coloration: {} } };
  list.animaterNeon.animation.call(source, 16, { speed: 5, intensity: 5 });
  assert.ok(Math.abs(a.elAlong[1] - 1) < 1e-9); assert.ok(Math.abs(a.elHalf - 0.22) < 1e-9); assert.equal(source.animation.electric.levels.length, PIECES);
  stillElectric(source); assert.equal(a.elLevel[3], 0.25);
  assert.equal(stillElectric({ data: { animation: { type: 'torch' } } }), null);
});

test('a lamp is never longer than its light allows', () => {
  assert.equal(halfOf(1, 1, 100, 1000), 0.1); assert.equal(halfOf(1, 4, 100, 100), 0.6);
});

test('sparks fly out, slow, and die at a wall', () => {
  const s = sparkOf(7, 2), far = (t) => Math.hypot(sparkPlace(s, t).x, sparkPlace(s, t).y);
  assert.equal(far(0), 0); assert.ok(far(0.1) > 0.1); assert.ok(far(0.2) - far(0.1) < far(0.1));
  assert.deepEqual(sparkOf(7, 2), s, 'the same each time'); assert.equal(sparkStops(s, () => true), s.life);
  assert.ok(sparkStops(s, () => false) <= 0.05); assert.ok(sparksOf(10) > sparksOf(5) && sparksOf(5) > sparksOf(1));
});

test('letters fill the sign, and glass goes from grey to nearly white', () => {
  const spans = letterSpans(100); assert.equal(spans.length, PIECES); assert.ok(Math.abs(spans.at(-1).x + spans.at(-1).w / 0.82 / 2 - 100) < 0.5);
  assert.ok((glassTint(0xff2050, 1) >> 16) > 240); assert.ok((glassTint(0xff2050, 0) >> 16) < 80);
});

test('main.mjs wires them: registered at init, no flame on them, drawn with the flames, steady when asked', () => {
  assert.match(main, /installElectricLooks\(\{ list: CONFIG\.Canvas\.lightAnimations/);
  assert.match(main, /if \(electricLookOf\(src\.data\?\.animation\?\.type\)\) continue;/);
  assert.match(main, /electricLamps\.tick\(\)/);
  assert.match(main, /electricLamps\.clear\(\)/);
});
