import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as wallShadows from '../../../scripts/engines/motion/wall-shadows.mjs';

const { visionerDaylight, VISIONER_DAYLIGHT } = wallShadows;
const main = fs.readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
const buildings = fs.readFileSync(new URL('../../../scripts/shell/painted-buildings.mjs', import.meta.url), 'utf8');

test('Visioner daylight sources are known by their sourceId', () => {
  assert.equal(VISIONER_DAYLIGHT, 'pf2e-visioner.daylight.');
  assert.equal(visionerDaylight({ sourceId: 'pf2e-visioner.daylight.abc.0' }), true);
  assert.equal(visionerDaylight({ sourceId: 'pf2e-visioner.daylight.animater.wall1' }), true);
  assert.equal(visionerDaylight({ sourceId: 'AmbientLight.xyz' }), false);
  assert.equal(visionerDaylight({ sourceId: 'globalLight' }), false);
  assert.equal(visionerDaylight(null), false);
  assert.equal(visionerDaylight({}), false);
});

test('Visioner daylight is no lamp: left out of the floors\' lights and a room\'s window glow', () => {
  assert.ok(/const floorLightSources = \(\) => \{[^\n]*visionerDaylight\(s\)\) continue;/.test(main), 'no lamp for the floors');
  assert.ok(main.includes('source.constructor?.name === "GlobalLightSource" || visionerDaylight(source)) continue;'), 'no lamp lighting a window glow');
});

test('Animater paints every shaft and glow, Visioner daylight there or not (its lights are rules-only)', () => {
  assert.equal('uncoveredOpenings' in wallShadows, false, 'no skipping helper');
  assert.ok(!main.includes('uncoveredOpenings') && !main.includes('visionerDaylights'), 'main skips nothing');
  assert.ok(main.includes('const shafts = every;'), 'all the shafts painted');
  assert.ok(/const glows = windowGlows\(/.test(main), 'all the glows painted');
});

test('main offers sunlight and the painted roofs to other modules; the roofs keep their name', () => {
  assert.ok(main.includes('sunlight: (scene) => apiSunlight(scene ?? canvas?.scene),'));
  assert.ok(main.includes('paintedRoofLayer: () =>'));
  assert.ok(main.includes('Hooks.callAll(`${ID}.sunlightChanged`, canvas.scene)'));
  assert.ok(buildings.includes('roofRoot.name = `animater.paintedRoofs`;'), 'the name Visioner finds them by');
  assert.ok(buildings.includes('roofLayer: () => (roofRoot && !roofRoot.destroyed ? roofRoot : null),'));
  // Worked out with the shafts, not each frame: kept by rebuildShafts alone.
  assert.equal(main.split('keepSunlight(').length - 1, 2, 'only the two calls in rebuildShafts');
});

test('a window\'s light is drawn again over the darkness by how dark its floor is: none lit, all of it dark, smooth between', () => {
  const { shaftLitShare } = wallShadows;
  assert.equal(shaftLitShare(0), 0);
  assert.equal(shaftLitShare(0.2), 0);
  assert.equal(shaftLitShare(0.7), 1);
  assert.equal(shaftLitShare(1), 1, 'a room a region darkens fully');
  assert.equal(shaftLitShare(NaN), 0);
  for (let d = 0; d < 1; d += 0.01) assert.ok(shaftLitShare(d + 0.01) >= shaftLitShare(d) && shaftLitShare(d + 0.01) - shaftLitShare(d) < 0.05, `smooth at ${d.toFixed(2)}`);
});

test('main draws the shafts over the darkness too, by the darkness under each, with the floor shafts\' own look', () => {
  assert.ok(main.includes('shaftLitRoot.zIndex = 99984;') && main.includes('canvas.effects.addChild(shaftLitRoot);'), 'over the lighting, under the fog');
  assert.ok(main.includes('windowShaftLayer.build(drawn);') && main.includes('shaftLitArgs = drawn; buildLitShafts();'), 'the same shafts, colour and strength');
  assert.ok(main.includes('share = shaftLitShare(darknessAt('), 'each by the darkness on its floor');
  assert.ok(main.includes('Hooks.on("lightingRefresh", () => { if (shaftLitArgs) buildLitShafts(); });'), 'looked at again as the darkness changes');
  assert.ok(main.includes('keepToSight(shaftLitRoot, canvas)'), 'only where this screen sees');
});
