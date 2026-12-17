import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { floorLights, createLightFade, createSteadyLights, LIGHT_FADE } from '../../../scripts/engines/motion/floor-looks.mjs';

// Roi: "whats up with the light changing when i pan the canvas??" Water and lit floors take only the few lights nearest the
// middle of the screen; panning swapped which, and a light's glow on the water went out or came on at once.

const strengthOf = (got, x) => { for (let i = 0; i < got.count; i++) if (got.lights[i * 4] === x) return got.lights[i * 4 + 3]; return 0; };

test('lights whose glow reaches the view come before ones nearer its middle that do not', () => {
  const view = { x: 0, y: 0, w: 1000, h: 200 }; // the middle is 500, 100
  const off = { x: 500, y: 400, radius: 100 }, inView = { x: 990, y: 100, radius: 100 };
  const got = floorLights([off, inView], view, 1);
  assert.equal(got.count, 1);
  assert.equal(got.lights[0], 990, 'the one in view, though further from the middle');
});

// The Forge's Lower Cellblock: 17 lights reached the view, 5 stood in it; two standing off it with radii of 4000 px took
// places from one standing in the water on screen.
test('a light standing in the view comes before one standing off it, however far that one reaches', () => {
  const view = { x: 0, y: 0, w: 1000, h: 1000 };
  const huge = { x: 500, y: -100, radius: 5000 }, here = { x: 950, y: 950, radius: 300 };
  assert.equal(floorLights([huge, here], view, 1).lights[0], 950);
});

test('every light on screen lights: twenty in view, twenty lit, on water and floors alike', () => {
  const view = { x: 0, y: 0, w: 2000, h: 1000 }, many = Array.from({ length: 20 }, (_, i) => ({ x: 50 + i * 95, y: 500, radius: 300 }));
  assert.equal(floorLights(many, view).count, 20);
  const water = readFileSync(new URL('../../../scripts/engines/motion/water-engine.mjs', import.meta.url), 'utf8');
  assert.match(water, /MOST_LIGHTS = MOST_FLOOR_LIGHTS/, 'the water takes as many as the floors');
});

test('a light picked fades in, and one dropped fades out while the new one fades in', () => {
  const fade = createLightFade(), view = { x: 0, y: 0, w: 1000, h: 1000 };
  const a = { x: 100, y: 500, radius: 300, strength: 1 }, b = { x: 900, y: 500, radius: 300, strength: 0.5 };
  fade.pick([a, b], { ...view, x: -400 }, 1); // a is nearer the middle
  assert.equal(strengthOf(fade.step(0), 100), 0, 'starts dark');
  const part = strengthOf(fade.step(LIGHT_FADE / 2), 100);
  assert.ok(part > 0.2 && part < 0.8, `halfway: ${part}`);
  assert.equal(strengthOf(fade.step(LIGHT_FADE), 100), 1, 'then whole');
  fade.pick([a, b], { ...view, x: 800 }, 1); // panned well past a: now b
  const mid = fade.step(LIGHT_FADE / 2);
  assert.equal(mid.count, 2, 'both while one goes and the other comes');
  assert.ok(strengthOf(mid, 100) > 0 && strengthOf(mid, 100) < 1);
  assert.ok(strengthOf(mid, 900) > 0 && strengthOf(mid, 900) < 0.5, 'its own strength, scaled');
  const after = fade.step(LIGHT_FADE);
  assert.equal(after.count, 1);
  assert.equal(strengthOf(after, 900), 0.5);
});

// Roi: "lights still show weird when panning". With more lights on screen than it can take, the nearest the middle won, so
// panning kept trading them. One that is lit keeps its place while its glow still reaches the view.
test('a lit light keeps its place while it is still on screen, though another is now nearer the middle', () => {
  const fade = createLightFade(), view = { x: 0, y: 0, w: 1000, h: 1000 };
  const a = { x: 300, y: 500, radius: 200 }, b = { x: 700, y: 500, radius: 200 };
  fade.pick([a, b], { ...view, x: -200 }, 1); fade.step(LIGHT_FADE); // a nearer the middle (300)
  fade.pick([a, b], { ...view, x: 200 }, 1); // the middle is now 700, on b; a is still in view
  const got = fade.step(LIGHT_FADE);
  assert.equal(got.count, 1);
  assert.equal(got.lights[0], 300, 'a stays');
  fade.pick([a, b], { ...view, x: 900 }, 1); // a is gone from the view
  assert.equal(fade.step(LIGHT_FADE * 2).lights[0], 700);
});

test('water counts only the lights whose glow reaches it', () => {
  const src = readFileSync(new URL('../../../scripts/engines/motion/water-engine.mjs', import.meta.url), 'utf8');
  assert.match(src, /lightFade\.pick\(sources\(\)\.filter\(reachesWater\), seen, mostLights\)/);
});

test('the fade never takes more than twice the lights asked for, and none when none are asked', () => {
  const fade = createLightFade(), view = { x: 0, y: 0, w: 1000, h: 1000 };
  const row = (y) => Array.from({ length: 6 }, (_, i) => ({ x: 100 + i * 150, y, radius: 300 }));
  fade.pick(row(100), view, 2); fade.step(LIGHT_FADE);
  fade.pick(row(900), { ...view, y: 800 }, 2);
  assert.ok(fade.step(0.01).count <= 4);
  fade.pick(row(100), view, 0);
  assert.equal(fade.step(LIGHT_FADE * 2).count, 0);
});

test('a light\'s colour stays with it as others come and go', () => {
  const fade = createLightFade(), view = { x: 0, y: 0, w: 1000, h: 1000 };
  const red = { x: 400, y: 500, radius: 300, color: [1, 0, 0] }, blue = { x: 600, y: 500, radius: 300, color: [0, 0, 1] };
  fade.pick([red, blue], view, 2); fade.step(LIGHT_FADE);
  fade.pick([blue], view, 2); const got = fade.step(LIGHT_FADE / 2);
  for (let i = 0; i < got.count; i++) assert.deepEqual([...got.colors.slice(i * 3, i * 3 + 3)], got.lights[i * 4] === 400 ? [1, 0, 0] : [0, 0, 1]);
});

test('water and the floors' + "'" + ' looks both light through the fade', () => {
  const src = (p) => readFileSync(new URL(`../../../scripts/engines/motion/${p}`, import.meta.url), 'utf8');
  for (const file of ['water-engine.mjs', 'floor-looks.mjs']) {
    const s = src(file);
    assert.match(s, /\.pick\((?:sources\(\)\.filter\(reachesWater\)|lights\(\)), (?:seen|view\(\)), mostLights\)/, file);
    assert.match(s, /= \w+\.step\(seconds\)/, file);
  }
});

// Snow on the ground catches only a few lights (each needs its own wall mask): it picked the nearest to the middle of the
// screen each look, so panning traded one lit light for another, as the water did.
test('snow keeps the lights it lights by while they are on screen, in their places', () => {
  const pick = createSteadyLights(), view = (x) => ({ x, y: 0, w: 1000, h: 1000 });
  const ls = [100, 400, 700, 950].map((x) => ({ x, y: 500, radius: 200 }));
  const first = pick.pick(ls, view(0), 3).map((l) => l.x);
  assert.deepEqual(first, [400, 700, 100], 'nearest the middle first');
  const panned = pick.pick(ls, view(60), 3).map((l) => l.x);
  assert.deepEqual(panned, first, 'a little pan: the same three, each in its own place');
  const off = pick.pick(ls, view(250), 3).map((l) => l.x);
  assert.deepEqual(off.slice(0, 2), [400, 700], 'the two still lit keep their places');
  assert.equal(off[2], 950, 'and the one that went off screen gives its place to one in it');
});

test('snow and snowy tiles pick through the steady picker, by the view', () => {
  const sky = readFileSync(new URL('../../../scripts/engines/motion/sky-light.mjs', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(sky, /snowPick\.pick\(lights\(\), view/);
  assert.doesNotMatch(main, /nearestLights\([^)]*stage\.pivot/);
  assert.doesNotMatch(main, /snowLights\(floorLightSources, stage\.pivot/);
});

// The same for the bats (each flies round "lamp 0" or "lamp 1" of the list) and the lamps the animals are shaded by: both
// took those nearest the middle of the screen, so panning sent bats to another lamp and changed animals' lamp shading.
test('bats and the animals\' lamps pick through the steady picker, by the view', () => {
  const main = readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /wildLampsPick\.pick\(wildLampsOut, viewNow\(\), 2\)/);
  assert.match(main, /lamps: animalLampsPick\.pick\(animalLamps, v, 6\), at: null/);
});
