import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fireLayerElevation } from '../../../scripts/engines/motion/lamp-air.mjs';

test("the fires' smoke and moths are drawn at the highest fire, never below the floor shown", () => {
  assert.equal(fireLayerElevation([], 0), 0);
  assert.equal(fireLayerElevation([{ fire: true, elevation: 10 }], 0), 10, 'a fire on a 10 ft walkway smokes over its tile');
  assert.equal(fireLayerElevation([{ fire: true, elevation: 0 }, { fire: true, elevation: 10 }], 0), 10);
  assert.equal(fireLayerElevation([{ fire: true, elevation: 5 }], 20), 20, 'the level shown is the floor');
  assert.equal(fireLayerElevation([{ fire: false, elevation: 30 }], 0), 0, 'a lamp that is not a fire');
  assert.equal(fireLayerElevation([{ fire: true, carried: true, elevation: 30 }], 0), 0, "a creature's torch");
  assert.equal(fireLayerElevation([{ fire: true }], 0), 0);
});

test("the smoke and moth layers take the fires' height, and each fire light carries its own", () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.ok(main.includes('smokeRootOf = floorLayer("roomSmoke", 760, fireLift)'));
  assert.ok(main.includes('const underAboveOf = floorLayer("underAbove", 765, fireLift);'));
  assert.ok(main.includes('elevation: Number(source.object?.document?.elevation ?? d.elevation) || 0,'));
  assert.ok(main.includes('try { smokeRootOf(); underAboveOf(); } catch'), 'raised again when the lights change');
});
