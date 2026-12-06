import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginTour, endTour } from '../../scripts/shell/tour-session.mjs';
import { setTourClock, tourClock, clearTourClock, mixCalendarWeather, onTourClockChange, replaceTourClock } from '../../scripts/shell/tour-clock.mjs';

test('tourClock is null outside a tour', () => {
  endTour();
  setTourClock({ hour: 12 });
  assert.equal(tourClock(), null);
  clearTourClock();
});

test('tourClock is null while touring until something is set', () => {
  beginTour('gm1');
  assert.equal(tourClock(), null);
  endTour();
});

test('set values read back while touring and clear on endTour', () => {
  beginTour('gm1');
  setTourClock({ hour: 21, season: 'winter' });
  setTourClock({ weather: { id: 'snow' } });
  assert.deepEqual(tourClock(), { hour: 21, season: 'winter', weather: { id: 'snow' } });
  setTourClock({ weather: null });
  assert.deepEqual(tourClock(), { hour: 21, season: 'winter' });
  endTour();
  assert.equal(tourClock(), null);
  beginTour('gm1');
  assert.equal(tourClock(), null, 'a new tour starts with a clean clock');
  endTour();
});

test('with a tour weather set, the calendar weather mix-in is skipped', () => {
  let asked = 0;
  const calendar = () => { asked++; return { id: 'rain' }; };
  assert.deepEqual(mixCalendarWeather({ weather: { id: 'snow' } }, calendar), { id: 'snow' });
  assert.equal(asked, 0);
  // A tour clock without a weather: the calendar's is still left out, the scene's own stands alone.
  assert.equal(mixCalendarWeather({ hour: 3 }, calendar), null);
  assert.equal(asked, 0);
  // No tour clock: the calendar's, as ever.
  assert.deepEqual(mixCalendarWeather(null, calendar), { id: 'rain' });
  assert.equal(asked, 1);
});

test('a change to the tour clock tells its listeners, so the sun and weather redraw', () => {
  const heard = [];
  const off = onTourClockChange(() => heard.push(tourClock()));
  beginTour('gm1');
  setTourClock({ hour: 6 });
  assert.deepEqual(heard, [{ hour: 6 }]);
  endTour();
  assert.deepEqual(heard, [{ hour: 6 }, null], 'the end of the tour redraws the real clock');
  off();
  beginTour('gm1');
  setTourClock({ hour: 7 });
  endTour();
  assert.equal(heard.length, 2, 'unsubscribed');
});

test('replaceTourClock swaps the whole clock with one redraw', () => {
  let heard = 0;
  beginTour('gm1');
  setTourClock({ hour: 6, season: 'winter' });
  const off = onTourClockChange(() => { heard += 1; });
  replaceTourClock({ hour: 20, weather: null });
  assert.deepEqual(tourClock(), { hour: 20 });
  assert.equal(heard, 1);
  replaceTourClock(null);
  assert.equal(tourClock(), null);
  assert.equal(heard, 2);
  off();
  endTour();
});

test('the tour clock holds the ground too: how wet it is and how much snow lies, on this screen only', () => {
  beginTour('gm1');
  setTourClock({ weather: { id: 'rain' }, ground: { wet: 0.8, snow: 0 } });
  assert.deepEqual(tourClock(), { weather: { id: 'rain' }, ground: { wet: 0.8, snow: 0 } });
  replaceTourClock({ ground: { wet: 0, snow: 1 } });
  assert.deepEqual(tourClock(), { ground: { wet: 0, snow: 1 } });
  setTourClock({ ground: null });
  assert.equal(tourClock(), null);
  endTour();
});

test('a clock set outside a tour (a step finishing after Stop) is ignored, so the next tour starts clean', () => {
  endTour();
  const heard = [];
  const off = onTourClockChange(() => heard.push('redraw'));
  setTourClock({ hour: 12 });
  replaceTourClock({ season: 'winter' });
  assert.deepEqual(heard, [], 'nothing to redraw');
  beginTour('gm1');
  assert.equal(tourClock(), null, 'nothing carried into the next tour');
  endTour();
  off();
});
