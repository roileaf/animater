import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seaWindOf, seaCalmFloor } from '../../../scripts/engines/motion/water-engine.mjs';
import { SEA_WAVES } from '../../../scripts/engines/motion/region-steps.mjs';
import { floorFlags } from '../../../scripts/engines/regions/floor-detect.mjs';
import { tokenBreaksWaves } from '../../../scripts/engines/motion/river-rocks.mjs';
import { readFileSync } from 'node:fs';

test('seaWindOf: a sea set to its own waves ignores the weather', () => {
  assert.equal(seaWindOf('', 0.3), 0.3, 'with the wind: the weather\'s');
  assert.equal(seaWindOf(undefined, 0.8), 0.8);
  assert.equal(seaWindOf('calm', 1), 0.05);
  assert.equal(seaWindOf('choppy', 0), 0.35);
  assert.equal(seaWindOf('rough', 0), 0.7);
  assert.equal(seaWindOf('stormy', 0), 1);
  assert.equal(seaWindOf('nonsense', 0.4), 0.4, 'an unknown word: the weather\'s');
});

test('seaCalmFloor: only a calm sea lies flatter than the sea\'s usual least swell', () => {
  assert.equal(seaCalmFloor(''), 0.45);
  assert.equal(seaCalmFloor('stormy'), 0.45);
  assert.ok(seaCalmFloor('calm') < 0.45);
});

test('SEA_WAVES: with the wind first, then calm to stormy', () => {
  assert.deepEqual(SEA_WAVES.map(([v]) => v), ['', 'calm', 'choppy', 'rough', 'stormy']);
});

test('floorFlags: a detected sea keeps its waves, other water drops them', () => {
  assert.equal(floorFlags('water', { waterKind: 'sea', seaWaves: 'rough' }).seaWaves, 'rough');
  assert.equal(floorFlags('water', { waterKind: 'sea', seaWaves: 'bogus' }).seaWaves, undefined);
  assert.equal(floorFlags('water', { waterKind: 'river', seaWaves: 'rough' }).seaWaves, undefined);
});

// Roi: "waves arent crashing on tokens". Off by default each sea, so a whole party wading costs nothing where it is not wanted;
// a token ticked "Waves break on it" counts in every sea, as before.
test('tokenBreaksWaves: a ticked token always; any token in a sea switched to break on tokens', () => {
  assert.equal(tokenBreaksWaves({}, {}), false, 'off by default');
  assert.equal(tokenBreaksWaves(undefined, undefined), false);
  assert.equal(tokenBreaksWaves({ wavesBreak: true }, {}), true, 'a ticked ship, as before');
  assert.equal(tokenBreaksWaves({}, { tokensBreak: true }), true, 'any token in a sea switched on');
  assert.equal(tokenBreaksWaves({}, { tokensBreak: 'true' }), false, 'only a real yes');
});

test('the sea hands its switch to the hulls, and a moving token in a switched-on sea brings the sea round it again', () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /hulls: kind === "sea" \? hullsOver\(areas, own\)/);
  assert.match(main, /tokenBreaksWaves\(doc\?\.flags\?\.\[ID\], sea\)/);
  assert.match(main, /const tokensBreakHere = \(\) =>/);
});
