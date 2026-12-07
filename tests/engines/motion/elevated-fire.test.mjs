import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Discord (Sherp): a fire on a 10 ft bridge (a Define Surface region) showed to a creature below it, while the plain
// light beside it was hidden. Foundry tests a point with no elevation at the floor's base height, so every fire is
// asked about at its own height, and Foundry's surfaces then hide it from below.
const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');

test('a fire light is looked for at its own height', () => {
  const sync = main.slice(main.indexOf('const syncLightFlames = () => {'), main.indexOf('lightFlames.sync(list);'));
  assert.match(sync, /testVisibility\?\.\(\{ x: light\.center\.x, y: light\.center\.y, elevation: Number\(light\.document\.elevation\) \|\| 0 \}/);
  assert.doesNotMatch(sync, /testVisibility\?\.\(light\.center/);
});

test('a fire a break started, and the sparks off a fire, are looked for at their height too', () => {
  const seen = main.slice(main.indexOf('const fireSeenHere = '), main.indexOf('const fireSeenHere = ') + 400);
  assert.match(seen, /testVisibility\?\.\(\{ x: at\.x, y: at\.y, elevation: Number\(elevation\) \|\| 0 \}/);
  assert.match(main, /testVisibility\?\.\(\{ x: l\.x, y: l\.y, elevation: Number\(l\.elevation\) \|\| 0 \}, \{ tolerance: grid \* 0\.1 \}\)/);
});
