import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fireKindOf, fireTongues, underTile, tileDrawnAt, fireGlow } from '../../../scripts/engines/motion/light-flames.mjs';

test('a roof faded for a creature inside is not drawn, though its own alpha stays whole', () => {
  const at = { x: 5, y: 5 }, roof = { alpha: 1, elevation: 20 };
  assert.equal(tileDrawnAt(roof, [], at), 1, 'nobody under it');
  assert.equal(tileDrawnAt({ ...roof, state: { fade: 1 } }, [], at), 0, 'the fade Foundry does in its shader');
  assert.equal(tileDrawnAt({ ...roof, occludedAlpha: 0.25, state: { fade: 1 } }, [], at), 0.25, 'the tile says how far it fades');
  assert.equal(tileDrawnAt({ ...roof, alpha: 0.5 }, [], at), 0.5);
});

test('a radial or vision roof opens only where a creature below it reaches', () => {
  const at = { x: 5, y: 5 }, roof = { alpha: 1, elevation: 20 };
  const near = { elevation: 0, radial: () => true, vision: () => false }, sees = { elevation: 0, radial: () => false, vision: () => true };
  const far = { elevation: 0, radial: () => false, vision: () => false };
  assert.equal(tileDrawnAt({ ...roof, state: { radial: 1 } }, [near], at), 0);
  assert.equal(tileDrawnAt({ ...roof, state: { radial: 1 } }, [far], at), 1, 'out of reach, still drawn');
  assert.equal(tileDrawnAt({ ...roof, state: { vision: 1 } }, [sees], at), 0);
  assert.equal(tileDrawnAt({ ...roof, state: { vision: 1 } }, [far], at), 1);
  assert.equal(tileDrawnAt({ ...roof, state: { radial: 1 } }, [{ ...near, elevation: 30 }], at), 1, 'above the roof');
  assert.equal(tileDrawnAt({ ...roof, state: { radial: 1 } }, [near], null), 1, 'no place asked about');
});

test('a flame under a roof drawn now is hidden; a faded roof, a low tile or a gap in it hides nothing', () => {
  const roof = (over = {}) => ({ elevation: 20, alpha: 1, visible: true, covers: () => true, ...over }), at = { x: 5, y: 5 };
  assert.equal(underTile([roof()], at, 0), true);
  assert.equal(underTile([roof({ alpha: 0.1 })], at, 0), false, 'faded for someone inside');
  assert.equal(underTile([roof({ visible: false })], at, 0), false);
  assert.equal(underTile([roof({ elevation: 0 })], at, 0), false, 'a floor tile');
  assert.equal(underTile([roof()], at, 30), false, 'flying above the roof');
  assert.equal(underTile([roof({ covers: () => false })], at, 0), false, 'a gap in the leaves');
  assert.equal(underTile([], at, 0), false);
});

test('a torch light burns as a torch, a flame or fire light as a brazier, unless the light says', () => {
  assert.equal(fireKindOf('', 'torch'), 'torch');
  assert.equal(fireKindOf('', 'flame'), 'torch');
  assert.equal(fireKindOf(undefined, 'fire'), 'torch');
  assert.equal(fireKindOf('brazier', 'flame'), 'brazier');
  assert.equal(fireKindOf('bonfire', 'torch'), 'bonfire');
  assert.equal(fireKindOf('nonsense', 'flame'), 'torch');
});

test('a torch is one tongue; a brazier one big flame with smaller ones pressed to it, drawn in front; a bonfire wider and taller', () => {
  assert.deepEqual(fireTongues('torch', 100), [{ x: 0, y: 0, scale: 1 }]);
  const bed = fireTongues('brazier', 100), big = fireTongues('bonfire', 100);
  assert.equal(bed.length, 3); assert.equal(big.length, 5);
  const middle = bed[bed.length - 1];
  assert.ok(bed.every((t) => t === middle || t.scale < middle.scale), 'the tallest drawn last, in front');
  assert.ok(bed.every((t) => Math.hypot(t.x, t.y) <= 10), 'close enough to burn as one');
  assert.ok(Math.max(...big.map((t) => Math.abs(t.x))) > Math.max(...bed.map((t) => Math.abs(t.x))));
  assert.ok(big[big.length - 1].scale > middle.scale);
});

test('a sconce in the map\'s foreground picture leaves its flame showing, a roof does not', () => {
  const at = { x: 500, y: 500 }, reach = 100;
  // Its picture only within this far of the fire, and along one side as a wall would be.
  const patch = (r, wall = false) => (p) => Math.hypot(p.x - at.x, p.y - at.y) <= r || (wall && p.x > at.x + 10);
  const foreground = (covers) => [{ elevation: 20, covers, fixtureReach: reach }];
  assert.equal(underTile(foreground(patch(30)), at), false, 'a sconce alone');
  assert.equal(underTile(foreground(patch(30, true)), at), false, 'a sconce on a wall');
  assert.equal(underTile(foreground(patch(1000)), at), true, 'a roof');
  assert.equal(underTile(foreground(() => false), at), false, 'nothing drawn there');
  assert.equal(underTile([{ elevation: 20, covers: patch(30) }], at), true, 'a small tile a GM placed still hides it');
  assert.equal(underTile([{ elevation: 0, covers: patch(1000), fixtureReach: reach }], at, 5), false, 'nothing below the fire hides it');
});

test("a fire's halo and heart: sized by its flame and its bed, fading with its heat", () => {
  const torch = fireGlow({ unit: 20 });
  assert.equal(torch.halo.size, 36);
  assert.ok(Math.abs(torch.halo.y + 5.4) < 1e-9, "a little above the root");
  assert.equal(torch.halo.alpha, 0.16);
  assert.ok(Math.abs(torch.heart.w - 8) < 1e-9 && Math.abs(torch.heart.h - 3.2) < 1e-9);
  assert.ok(Math.abs(torch.heart.alpha - 0.35) < 1e-9);
  // a bed spreads both; a taller flicker grows the halo
  const bed = fireGlow({ unit: 20, spread: 10, tall: 1.2 });
  assert.ok(bed.halo.size > torch.halo.size && bed.heart.w > torch.heart.w && bed.heart.h > torch.heart.h);
  assert.ok(Math.abs(bed.halo.size - 2 * 30 * 0.92) < 1e-9);
  // dying down: both fade to nothing
  const out = fireGlow({ unit: 20, heat: 0 });
  assert.equal(out.halo.alpha, 0); assert.equal(out.heart.alpha, 0);
  assert.ok(Math.abs(fireGlow({ unit: 20, heat: 0.5 }).halo.alpha - 0.08) < 1e-9);
});

import { FLAME_VIEWS, flameViewOf, topFire, topFlameMesh } from '../../../scripts/engines/motion/light-flames.mjs';
import { readFileSync } from 'node:fs';

test('a fire light is seen from above unless the table asks for the side', () => {
  assert.deepEqual(FLAME_VIEWS, ['above', 'side']);
  assert.equal(flameViewOf(undefined), 'above');
  assert.equal(flameViewOf('nonsense'), 'above');
  assert.equal(flameViewOf('side'), 'side');
});

test('from above, a bonfire reaches further than a brazier, a brazier than a torch, and a pot burns only round its rim', () => {
  const unit = 20, torch = topFire('torch', unit), brazier = topFire('brazier', unit), bonfire = topFire('bonfire', unit), pot = topFire('pot', unit);
  assert.ok(bonfire.radius > brazier.radius && brazier.radius > torch.radius);
  assert.ok(topFire('lantern', unit).radius < torch.radius, 'a lantern burns smaller than an open torch');
  assert.equal(brazier.hole, 0);
  assert.ok(pot.hole > 0 && pot.hole < 1, 'the pot covers the middle of its fire');
  assert.ok(topFire('torch', 0).radius >= 2, 'never vanishes');
});

test('without shaders there is no fire from above to draw, and nothing throws', () => {
  assert.equal(topFlameMesh({}, 'bonfire', 20), null);
});

test('the setting is registered from above by default, listed under Flames on fire lights, and passed to every fire light', () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  const win = readFileSync(new URL('../../../scripts/ui/settings-window.mjs', import.meta.url), 'utf8');
  const reg = main.slice(main.indexOf('registerSetting("lightFlamesView"'), main.indexOf('registerSetting("heardStepsPlace"'));
  assert.match(reg, /default: "above"/);
  assert.match(reg, /choices: \{ above: "From above", side: "From the side" \}/);
  assert.match(main, /flameViewOf\(hotSetting\("lightFlamesView"\)\)/);
  assert.ok(main.includes('kind, grid, view: flameView, speed: '), 'each fire light is told its view and speed');
  assert.match(win, /world: "lightFlames", local: "lightFlamesLocal", extras: \["lightFlamesView"\]/);
});

test('fires seen from above take the way the air moves, and their sparks keep one size', () => {
  const src = readFileSync(new URL('../../../scripts/engines/motion/light-flames.mjs', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('u.uSpark = (f.grid * 0.032) / r'), 'a spark is a fixed part of a square, not of the fire');
  assert.ok(src.includes('uniform vec2 uWind;'));
  assert.ok(main.includes('return l ? fireAirAt(key, l.center.x, l.center.y) : 0;'), 'fires are told the way the air moves');
  assert.ok(main.includes('const fireLeanAt = (key, x, y) => fireAirAt(key, x, y).x;'), 'side-on flames lean as before');
});

import { topPace, TOP_PACE } from '../../../scripts/engines/motion/light-flames.mjs';

test("a fire seen from above burns at half pace at the light's default speed, faster or slower by its Speed", () => {
  assert.equal(topPace(5), TOP_PACE);
  assert.equal(topPace(undefined), TOP_PACE, 'a light with no speed burns at the default');
  assert.ok(TOP_PACE < 1, "slower than the shader's own clock");
  assert.ok(topPace(1) < topPace(5) && topPace(5) < topPace(10));
  assert.equal(topPace(50), topPace(10), 'never past the slider');
});

test('a scene can say for itself how its fire lights are seen', () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  const tab = readFileSync(new URL('../../../scripts/ui/scene-tab.mjs', import.meta.url), 'utf8');
  assert.ok(main.includes('const sceneView = canvas.scene?.flags?.[ID]?.fireView;'));
  assert.ok(main.includes('sceneView === "above" || sceneView === "side" ? sceneView : hotSetting("lightFlamesView")'), 'the scene wins, else the world setting');
  assert.ok(main.includes('sceneSelect("fireView", str("fireView"), [["", `World setting (${worldView})`], ["above", "From above here"], ["side", "From the side here"]])'));
  assert.ok(tab.includes('"acoustics", "fireView"'), 'listed under The place');
});

import { flameScaleOf, FLAME_SCALE, flameDetail, flameUnit, TOP_SPAN } from '../../../scripts/engines/motion/light-flames.mjs';

test('flame size is a slider up to 400%, and scenes saved with the old fixed sizes keep theirs', () => {
  assert.equal(FLAME_SCALE.max, 4, 'tops out at 400%');
  assert.ok(FLAME_SCALE.min > 0 && FLAME_SCALE.min <= 0.4, 'still small enough for a candle');
  // The old buttons saved strings: each reads as the same size.
  for (const [saved, size] of [['0.4', 0.4], ['0.6', 0.6], ['0.8', 0.8], ['1.25', 1.25], ['1.5', 1.5], ['2', 2]]) assert.equal(flameScaleOf(saved), size, saved);
  for (const asLight of ['', null, undefined, 'nonsense', 0, -2, NaN]) assert.equal(flameScaleOf(asLight), 1, `as its light: ${String(asLight)}`);
  assert.equal(flameScaleOf(4), 4);
  assert.equal(flameScaleOf('3.5'), 3.5, 'the slider saves numbers or numeric strings');
  assert.equal(flameScaleOf(9), 4, 'never past 400%');
  assert.equal(flameScaleOf(0.01), FLAME_SCALE.min);
  // 400% really is four times the unit (the old code stopped at 3).
  const grid = 100, base = flameUnit(1, grid);
  assert.equal(Math.round(base * flameScaleOf(4)), Math.round(base * 4));
});

test('a big flame is drawn with finer licks, not stretched ones, and stays inside its own quad', () => {
  assert.equal(flameDetail(1), 1);
  assert.equal(flameDetail(0.4), 1, 'a small flame keeps the look it had');
  assert.equal(flameDetail(4), 2, 'licks half as big again in its radii at 400%');
  const src = readFileSync(new URL('../../../scripts/engines/motion/light-flames.mjs', import.meta.url), 'utf8');
  assert.match(src, /uniform float uDetail;/);
  assert.match(src, /vec2 pw = \(qs - wn \* t \* 0\.4 \* wk\) \* uDetail \+ uSeed;/, 'the flame pattern is sampled finer');
  // The quad is laid in the fire's own radii, so a bigger unit makes a bigger quad: the flame can't reach its edge.
  const small = topFire('bonfire', 23), big = topFire('bonfire', 23 * 4);
  assert.ok(Math.abs(big.radius / small.radius - 4) < 1e-9);
  assert.ok(TOP_SPAN / 2 >= 2.5, 'room past the ragged edge (about 1.1 radii) for the smoke');
});

test('the light config and the Flames dialog offer the slider; the render list no longer stops at 3x', () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /<range-picker name="flags\.\$\{ID\}\.flameSize" value="\$\{sizeNow\}" min="\$\{FLAME_SCALE\.min\}" max="\$\{FLAME_SCALE\.max\}"/);
  assert.match(main, /<range-picker name="flameSize" value="1" min="\$\{FLAME_SCALE\.min\}" max="\$\{FLAME_SCALE\.max\}"/);
  assert.doesNotMatch(main, /"Huge \(200%\)"|\["2", "200%", "Huge"\]/, 'the fixed sizes are gone');
  assert.doesNotMatch(main, /Math\.min\(3, Number\(own\.flameSize\)\)/);
  assert.match(main, /flameScaleOf\(own\.flameSize\)\), scale: flameScaleOf\(own\.flameSize\)/);
  assert.match(main, /flame: fire \? flameScaleOf\(own\.flameSize\) : 1,/, 'sparks and moths are told the flame size');
  assert.match(main, /fireSize\(d, grid\) \* flameScaleOf\(own\.flameSize\)/, 'and the smoke');
});

test('a roof a Define Surface region opens is open there, with nobody selected too', () => {
  const at = { x: 5, y: 5 }, roof = { alpha: 1, elevation: 10, state: { surface: 1 } };
  const open = { elevation: 10, surface: () => true }, elsewhere = { elevation: 10, surface: () => false };
  assert.equal(tileDrawnAt(roof, [open], at), 0);
  assert.equal(tileDrawnAt(roof, [elsewhere], at), 1, 'another room is opened, not this one');
  assert.equal(tileDrawnAt({ ...roof, state: { fade: 0 } }, [open], at), 1, 'a roof not told to open with surfaces');
  assert.equal(tileDrawnAt({ ...roof, elevation: 5 }, [open], at), 1, 'a tile under the surface');
  assert.equal(tileDrawnAt({ ...roof, sameHeight: false }, [open], at), 1, "a level's own picture opens only for a surface below it");
  assert.equal(tileDrawnAt({ ...roof, sameHeight: false, elevation: 20 }, [open], at), 0);
});

test('the flame and the chimney ask the same question of a roof', () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /occludedSurfaces/);
  assert.equal(main.split('tileDrawnAt({').length - 1, 1, 'worked out in one place');
  assert.match(main, /reduce\(\(m, r\) => Math\.max\(m, meshDrawnAt\(r\.mesh, point\)\), 0\)/);
});

test("a coloured light's embers, ground glow and sparks take its colour", () => {
  const src = readFileSync(new URL('../../../scripts/engines/motion/light-flames.mjs', import.meta.url), 'utf8');
  const frag = src.slice(src.indexOf('const TOP_FRAG'), src.indexOf('const TOP_VERT'));
  assert.match(frag, /inTint\(vec3\(1\.0, 0\.5, 0\.15\)\) \* glow/);
  assert.match(frag, /inTint\(vec3\(0\.9, 0\.25, 0\.05\)\) \* coal/);
  assert.match(frag, /inTint\(mix\(vec3\(1\.0, 0\.85, 0\.45\), vec3\(1\.0, 0\.35, 0\.08\), life\)\) \* sk/);
});
