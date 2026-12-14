import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mirrorsOf } from '../../scripts/engines/motion/water-mirror.mjs';

// A performance reading of a farm scene: "the water mirror's look pass in skyTick calls movementFeelFloor() for every visible
// token, even when nothing has moved... about 13,300 rectangle checks a pass, 14.6 ms, 13.5 times a second", about a fifth of
// the main thread. The reading is only wanted where it can change what is drawn, and then it is kept.
const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
const square = (x, y, s) => [x, y, x + s, y, x + s, y + s, x, y + s];
const pond = square(1000, 1000, 600);
const token = (over = {}) => ({ id: 'a', texture: { valid: true }, x: 1300, y: 900, w: 100, h: 100, rotation: 0, alpha: 1, ...over });

// Since every creature shows one copy, down the map, wherever it stands (shakespar's token in a hole showed four), whether
// it is wading changes nothing, so the look pass reads no floor at all.
test('whether a token is dry changes nothing in its reflection, so the mirror reads no floor', () => {
  for (const at of [{}, { x: 1300, y: 1300 }]) assert.deepEqual(mirrorsOf(token({ ...at, dry: false }), [pond], { grid: 100 }), mirrorsOf(token({ ...at, dry: true }), [pond], { grid: 100 }));
  assert.equal(mirrorsOf(token({ x: 1300, y: 1300 }), [pond], { grid: 100 }).length, 1);
  assert.doesNotMatch(main, /mirrorDryOf|mirrorOverWater|forgetMirrorDry/);
});
