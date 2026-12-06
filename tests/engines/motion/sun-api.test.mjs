import test from 'node:test';
import assert from 'node:assert/strict';
import { compassFromScreen, publicSun, sunMoved, sceneSun, COMPASS } from '../../../scripts/engines/motion/sun.mjs';

test('screen degrees toward the sun turn into compass degrees clockwise from map-north', () => {
  assert.equal(compassFromScreen(COMPASS.n), 0);
  assert.equal(compassFromScreen(COMPASS.ne), 45);
  assert.equal(compassFromScreen(COMPASS.e), 90);
  assert.equal(compassFromScreen(COMPASS.se), 135);
  assert.equal(compassFromScreen(COMPASS.s), 180);
  assert.equal(compassFromScreen(COMPASS.sw), 225);
  assert.equal(compassFromScreen(COMPASS.w), 270);
  assert.equal(compassFromScreen(COMPASS.nw), 315);
  // Any turn of the circle, in range.
  assert.equal(compassFromScreen(-450), 0);
  assert.equal(compassFromScreen(630), 0);
  assert.equal(compassFromScreen(NaN), null);
});

test('the public sun says where it sits and the way its light travels, frozen', () => {
  const sun = publicSun({ angle: COMPASS.nw, height: 55, strength: 1 }, 'fixed');
  assert.deepEqual({ ...sun }, { from: 315, toward: 135, height: 55, strength: 1, moon: false, mode: 'fixed' });
  assert.ok(Object.isFrozen(sun));
  const moon = publicSun({ angle: COMPASS.e, height: 20, strength: 0.2, moon: true }, 'time');
  assert.equal(moon.moon, true);
  assert.equal(moon.from, 90);
  assert.equal(moon.toward, 270);
  assert.equal(moon.mode, 'time');
});

test('no sunlight is null: no sun, none mode, overcast, nothing to shine', () => {
  assert.equal(publicSun(null, 'time'), null);
  assert.equal(publicSun(undefined, 'fixed'), null);
  assert.equal(publicSun({ angle: 0, height: 40, strength: 0 }, 'fixed'), null);
  assert.equal(publicSun({ angle: NaN, height: 40, strength: 1 }, 'fixed'), null);
  assert.equal(publicSun({ angle: 0, height: 40, strength: 1 }, 'none'), null);
  // The resolution the shadows use: mode none, night with no moon, a fully covered sky.
  assert.equal(publicSun(sceneSun({ mode: 'none' }), 'none'), null);
  assert.equal(publicSun(sceneSun({ mode: 'time' }, { clock: { day: 0, sunrise: 0.25, sunset: 0.75, moon: 0 } }), 'time'), null);
  assert.equal(publicSun(sceneSun({ mode: 'fixed', from: 'n' }, { clock: { day: 0.5, sunrise: 0.25, sunset: 0.75, sky: 0 } }), 'fixed'), null);
});

test('a time-of-day sun at noon sits due south, light travelling north', () => {
  const sun = publicSun(sceneSun({ mode: 'time' }, { clock: { day: 0.5, sunrise: 0.25, sunset: 0.75 } }), 'time');
  assert.ok(Math.abs(sun.from - 180) < 0.5);
  assert.ok(sun.toward < 0.5 || sun.toward > 359.5);
  assert.ok(sun.height > 30);
});

test('the sun counts as moved only past the thresholds, or on gaining, losing or swapping its light', () => {
  const a = publicSun({ angle: 0, height: 40, strength: 0.8 }, 'fixed');
  assert.equal(sunMoved(a, a), false);
  assert.equal(sunMoved(null, null), false);
  assert.equal(sunMoved(a, null), true);
  assert.equal(sunMoved(null, a), true);
  assert.equal(sunMoved(a, publicSun({ angle: 0.5, height: 40.5, strength: 0.81 }, 'fixed')), false);
  assert.equal(sunMoved(a, publicSun({ angle: 1, height: 40, strength: 0.8 }, 'fixed')), true);
  assert.equal(sunMoved(a, publicSun({ angle: 0, height: 41, strength: 0.8 }, 'fixed')), true);
  assert.equal(sunMoved(a, publicSun({ angle: 0, height: 40, strength: 0.82 }, 'fixed')), true);
  assert.equal(sunMoved(a, publicSun({ angle: 0, height: 40, strength: 0.8, moon: true }, 'fixed')), true);
  // Across north: 359.5 to 0.2 is under a degree.
  const b = publicSun({ angle: -90.5, height: 40, strength: 0.8 }, 'fixed'), c = publicSun({ angle: -89.8, height: 40, strength: 0.8 }, 'fixed');
  assert.equal(sunMoved(b, c), false);
});
