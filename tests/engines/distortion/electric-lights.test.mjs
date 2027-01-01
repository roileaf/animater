import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isFireLight, hazesLight, sparksLight, smokesLight, fireFlagsOf } from '../../../scripts/engines/distortion/fire-haze.mjs';
import { hazeFires } from '../../../scripts/engines/motion/lamp-air.mjs';
import { skyNeedsBuilding } from '../../../scripts/engines/motion/sky-light.mjs';

// silentbrad (Discord): a spaceship's lights, set to Foundry's "Flickering Light" (its key is "torch"), smoked and drew moths.
const flickering = { animation: { type: 'torch' } };
const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
const smoke = readFileSync(new URL('../../../scripts/shell/smoke.mjs', import.meta.url), 'utf8');

test('an electric light is no fire, however it flickers', () => {
  const own = { fireKind: 'electric' };
  for (const type of ['torch', 'flame', 'fire', 'candle', 'flicker']) assert.equal(isFireLight({ animation: { type } }, own), false, type);
  assert.equal(smokesLight(flickering, own), false);
  assert.equal(sparksLight(flickering, own), false);
  assert.equal(hazesLight(flickering, own), false);
  assert.equal(isFireLight(flickering, { fireKind: 'torch' }), true, 'every other kind burns as before');
  assert.equal(isFireLight(flickering, {}), true);
});

test('an effect set to On stays on an electric light (a sparking cable, a steaming lamp)', () => {
  assert.equal(sparksLight(flickering, { fireKind: 'electric', sparks: 'true' }), true);
  assert.equal(smokesLight(flickering, { fireKind: 'electric', smoke: 'true' }), true);
});

test('a scene of electric lights: those left on Auto are electric, one given a fire still burns', () => {
  const ship = { electricLights: true };
  assert.equal(isFireLight(flickering, fireFlagsOf({}, ship)), false);
  assert.equal(isFireLight(flickering, fireFlagsOf(undefined, ship)), false);
  assert.equal(isFireLight(flickering, fireFlagsOf({ fireKind: '' }, ship)), false, 'Auto, as the form saves it');
  assert.equal(isFireLight(flickering, fireFlagsOf({ fireKind: 'bonfire' }, ship)), true);
  assert.equal(fireFlagsOf({ sparks: 'true' }, ship).sparks, 'true', 'its own switches kept');
  for (const off of [{}, undefined, null, { electricLights: false }]) assert.equal(isFireLight(flickering, fireFlagsOf({}, off)), true, 'off unless ticked');
});

test('the haze gathers only from fires whose Smoke is not Off', () => {
  const lights = [{ x: 1, fire: true, smokes: true }, { x: 2, fire: true, smokes: false }, { x: 3, fire: false, smokes: true }, { x: 4, fire: true }];
  assert.deepEqual(hazeFires(lights).map((l) => l.x), [1, 4]);
});

test('main.mjs asks with the light\'s own choice wherever a placed light may be a fire', () => {
  const calls = [...main.matchAll(/(?<!\w)(isFireLight|hazesLight|sparksLight|smokesLight)\(([^()]*)/g)].map((m) => m[0]);
  const bare = calls.filter((c) => !c.includes(','));
  assert.deepEqual(bare, ['isFireLight(data'], 'only a creature\'s own light goes by its animation alone');
  assert.match(main, /smokeAir\.setup\(airField, hazeFires\(lampLights\)\.map/);
  assert.match(main, /smokes: smokesLight\(d, own\)/);
  assert.match(smoke, /isFireLight\(d\.config \?\? \{\}, fireFlagsOf\(/);
});

test('the choice is offered on the light, in the Flames window and for the scene', () => {
  assert.equal([...main.matchAll(/\["electric", "Electric/g)].length, 2);
  assert.match(main, /sceneRowHTML\(\{ key: "electricLights", label: "Lights here are electric"/);
  assert.match(main, /name="flags\.\$\{ID\}\.electricLights"/);
});

test('ticking the scene switch does not build the sky again', () => {
  assert.equal(skyNeedsBuilding({ flags: { animater: { electricLights: true } } }), false);
});

test('under water nothing burns: not a light given a fire, nor one with its flame, smoke or sparks turned On', () => {
  const sea = { underwater: 'sea' }, forced = { fireKind: 'bonfire', flame: 'true', smoke: 'true', sparks: true, heatHaze: 'true', fireSound: true, moths: 'true', soot: 'true', chimney: 'true', flameSize: 2 };
  const own = fireFlagsOf(forced, sea);
  for (const ask of [isFireLight, smokesLight, sparksLight, hazesLight]) { assert.equal(ask(flickering, own), false, ask.name); assert.equal(ask(flickering, fireFlagsOf(undefined, sea)), false, ask.name); }
  for (const key of ['flame', 'fireSound', 'moths', 'soot', 'chimney']) assert.equal(own[key], 'false', key);
  assert.equal(forced.flame, 'true', 'the light keeps its own choices for when the water goes');
  assert.equal(isFireLight(flickering, fireFlagsOf(forced, { underwater: '' })), true);
});

test('nor does a torch or lantern in hand, while a Light spell still shines', () => {
  assert.match(main, /const lightKindOf = \(token, data\) => \{ const kind = heldKindOf\(token, data\); return kind !== "orb" && underwaterOf\(canvas\?\.scene\?\.flags\?\.\[ID\]\) \? null : kind; \};/);
});
