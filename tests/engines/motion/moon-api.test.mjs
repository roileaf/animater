import test from 'node:test';
import assert from 'node:assert/strict';
import { MOON_PHASES, phaseFromPosition, phaseKey, moonNow, moonMoved, moonFromClock, publicSun, sceneSun, compassFromScreen, COMPASS } from '../../../scripts/engines/motion/sun.mjs';

test('a position through the cycle names its phase', () => {
  assert.deepEqual([0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map(phaseFromPosition), MOON_PHASES);
  assert.equal(phaseFromPosition(0.97), 'new');
  assert.equal(phaseFromPosition(0.05), 'new');
  assert.equal(phaseFromPosition(0.07), 'waxing-crescent');
  assert.equal(phaseFromPosition(1.5), 'full');
  assert.equal(phaseFromPosition(undefined), null);
});

test('calendar phase names and icons are normalized; an unsided one is null', () => {
  assert.equal(phaseKey('Waxing Gibbous'), 'waxing-gibbous');
  assert.equal(phaseKey('waning_crescent'), 'waning-crescent');
  assert.equal(phaseKey('First Quarter'), 'first-quarter');
  assert.equal(phaseKey('Third Quarter'), 'last-quarter');
  assert.equal(phaseKey('last-quarter'), 'last-quarter');
  assert.equal(phaseKey('Full Moon'), 'full');
  assert.equal(phaseKey('New Moon'), 'new');
  assert.equal(phaseKey('gibbous'), null);
  assert.equal(phaseKey(''), null);
  assert.equal(phaseKey(null), null);
});

const clock = (day, more = {}) => ({ day, sunrise: 0.25, sunset: 0.75, moon: 1, sky: 1, moonKnown: true, phase: 'full', ...more });

test('no calendar moon is null; a known one is frozen with every field', () => {
  assert.equal(moonNow({ mode: 'time' }, { clock: null }), null);
  assert.equal(moonNow({ mode: 'time' }, { clock: { ...clock(0), moonKnown: false } }), null);
  const m = moonNow({ mode: 'time' }, { clock: clock(0) });
  assert.ok(Object.isFrozen(m));
  assert.deepEqual(Object.keys(m).sort(), ['from', 'height', 'lit', 'phase', 'strength', 'toward', 'up']);
  assert.equal(m.phase, 'full');
  assert.equal(moonNow({ mode: 'time' }, { clock: clock(0, { phase: 'nonsense' }) }).phase, null);
});

test('with the sun on the clock the moon crosses the night sky as its shadows do; by day it is down, still placed', () => {
  for (const day of [0.8, 0.9, 0, 0.1, 0.2]) {
    const m = moonNow({ mode: 'time' }, { clock: clock(day) }), shadow = sceneSun({ mode: 'time' }, { clock: clock(day) });
    assert.equal(m.up, true);
    assert.ok(Math.abs(m.from - compassFromScreen(shadow.angle)) < 0.01, `from at ${day}`);
    assert.ok(Math.abs(m.height - shadow.height) < 0.01);
    assert.ok(Math.abs(m.strength - shadow.strength) < 0.001, 'the shadows\' strength');
    assert.equal(m.toward, (m.from + 180) % 360);
  }
  // Midnight: due south, light toward the north.
  const midnight = moonNow({ mode: 'time' }, { clock: clock(0) });
  assert.equal(midnight.from, 180);
  assert.equal(midnight.toward, 0);
  const noon = moonNow({ mode: 'time' }, { clock: clock(0.5) });
  assert.equal(noon.up, false);
  assert.ok(noon.height < 0);
  assert.equal(noon.strength, 0);
  assert.ok(Number.isFinite(noon.from));
  // Continuous through moonrise and moonset.
  for (let d = 0; d < 1; d += 0.002) {
    const a = moonNow({ mode: 'time' }, { clock: clock(d) }), b = moonNow({ mode: 'time' }, { clock: clock(d + 0.002) });
    assert.ok(Math.abs(a.height - b.height) < 2, `height smooth at ${d}`);
    assert.ok(Math.abs(((b.from - a.from + 540) % 360) - 180) < 3, `bearing smooth at ${d}`);
  }
});

test('its strength follows phase, height, clouds and the scene; nothing with no sun or underground', () => {
  const at = (more, flags = { mode: 'time' }, opts = {}) => moonNow(flags, { clock: clock(0, more), ...opts }).strength;
  assert.ok(Math.abs(at({ moon: 0.5 }) - at({}) / 2) < 0.001);
  assert.ok(Math.abs(at({ sky: 0.5 }) - at({}) / 2) < 0.001);
  assert.equal(at({ sky: 0 }), 0);
  assert.equal(at({}, { mode: 'none' }), 0);
  assert.equal(at({}, { mode: 'time' }, { dark: true }), 0);
  assert.ok(Math.abs(at({}, { mode: 'time', strength: 0.5 }) - at({}) / 2) < 0.001);
  // East turned: the scene's own compass.
  assert.equal(moonNow({ mode: 'time', east: 's' }, { clock: clock(0) }).from, 270);
});

test('a fixed sun\'s moon stands where the scene puts it by night, under the horizon by day', () => {
  const night = moonNow({ mode: 'fixed', from: 'ne', height: 'mid' }, { clock: clock(0) });
  assert.equal(night.from, 45);
  assert.equal(night.height, 40);
  assert.equal(night.up, true);
  const shadow = sceneSun({ mode: 'fixed', from: 'ne', height: 'mid' }, { clock: clock(0) });
  assert.ok(Math.abs(night.strength - shadow.strength) < 0.001);
  const day = moonNow({ mode: 'fixed', from: 'ne', height: 'mid' }, { clock: clock(0.5) });
  assert.equal(day.up, false);
  assert.equal(day.height, -40);
  assert.equal(day.strength, 0);
});

test('api.sun\'s moon carries its phase and lit; the sun\'s does not', () => {
  const c = clock(0, { moon: 0.8, phase: 'waxing-gibbous' });
  const moon = publicSun(moonFromClock(c), 'time', c);
  assert.equal(moon.moon, true);
  assert.equal(moon.phase, 'waxing-gibbous');
  assert.equal(moon.lit, 0.8);
  const sun = publicSun({ angle: COMPASS.s, height: 50, strength: 1 }, 'time', c);
  assert.equal('phase' in sun, false);
  assert.equal('lit' in sun, false);
  assert.equal(publicSun(moonFromClock(c), 'time', { ...c, phase: undefined }).phase, null);
});

test('the moon counts as moved past sunMoved\'s steps, on rising or setting, or a new phase', () => {
  const a = moonNow({ mode: 'time' }, { clock: clock(0) });
  assert.equal(moonMoved(a, a), false);
  assert.equal(moonMoved(null, a), true);
  assert.equal(moonMoved(a, null), true);
  assert.equal(moonMoved(null, null), false);
  assert.equal(moonMoved(a, moonNow({ mode: 'time' }, { clock: clock(0, { phase: 'waning-gibbous' }) })), true);
  assert.equal(moonMoved(a, moonNow({ mode: 'time' }, { clock: clock(0.001) })), false, 'a minute and a half later');
  assert.equal(moonMoved(a, moonNow({ mode: 'time' }, { clock: clock(0.02) })), true, 'half an hour later');
  assert.equal(moonMoved(moonNow({ mode: 'time' }, { clock: clock(0.249) }), moonNow({ mode: 'time' }, { clock: clock(0.251) })), true, 'it sets');
});

import fs from 'node:fs';
test('main offers api.moon, tells of it with animater.moonChanged, and its clock carries the phase', () => {
  const main = fs.readFileSync(new URL('../../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.ok(main.includes('moon: (scene) => apiMoon(scene ?? canvas?.scene),'));
  assert.ok(main.includes('Hooks.callAll(`${ID}.moonChanged`, scene, moon)'));
  assert.ok(main.includes('return { day, sunrise: rise, sunset: set, moon, sky, phase, moonKnown };'));
  assert.ok(main.includes('return publicSun(sceneSun(flags, { defaults, clock }), mode, clock);'), 'api.sun\'s moon gets its phase and lit');
});
