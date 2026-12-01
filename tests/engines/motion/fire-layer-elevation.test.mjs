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
  assert.ok(main.includes('try { smokeRootOf(); underAboveOf(); mothShadowsOf(); } catch'), 'raised again when the lights change');
});

import { fireSparksOf } from '../../../scripts/engines/motion/lamp-air.mjs';

test("a fire's sparks carry its height, so a tile it stands on does not hide them", () => {
  const [spark] = fireSparksOf([{ fire: true, x: 50, y: 50, radius: 300, elevation: 10 }], null, 100);
  assert.equal(spark.elevation, 10);
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.ok(main.includes("flameCovered(`spark:${l.x},${l.y}`, l, Math.max(Number(canvas.level?.elevation?.base) || 0, Number(l.elevation) || 0))"), 'tested at the fire, not the floor');
});

test("the trail of smoke over a fire and its moths' shadows rise with it", () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  const life = readFileSync(new URL('../../../scripts/engines/motion/underground-life.mjs', import.meta.url), 'utf8');
  assert.ok(main.includes('const fireSmokeRootOf = floorLayer("fireSmoke", 900, (base) => fireLayerElevation(smokeFrame.filter((f) => !f.chimney), base));'));
  assert.ok(main.includes('layer: createMovementFeelLayer({ PIXI: globalThis.PIXI, root: fireSmokeRootOf }),'), 'not the breath vapor on the floor');
  assert.ok(main.includes('fire: true, carried: !!token, elevation,'), 'each smoking fire says its height; a carried torch does not lift it');
  assert.ok(main.includes('const mothShadowsOf = floorLayer("mothShadows", 649, fireLift);'));
  assert.ok(main.includes("shadowFloor: mothShadowsOf"));
  assert.ok(life.includes("(shadowFloor ?? floor)()"), 'a moth shadow falls on the lifted floor');
});
