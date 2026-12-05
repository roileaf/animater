import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beginTour, endTour, isTouring } from '../../scripts/shell/tour-session.mjs';
import { afterTour, holdNotice, TOUR_HOLD_DELAY, HELD_WINDOWS } from '../../scripts/shell/tour-hold.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MAIN = readFileSync(`${ROOT}scripts/main.mjs`, 'utf8');

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => {
  if (isTouring()) endTour();
  mock.timers.tick(TOUR_HOLD_DELAY * 10);
  mock.timers.reset();
  delete globalThis.ui;
  delete globalThis.foundry;
  mock.restoreAll();
});

test('afterTour runs at once when no tour runs', () => {
  const ran = [];
  afterTour(() => ran.push('a'));
  assert.deepEqual(ran, ['a']);
});

test('afterTour asked during a tour runs once, TOUR_HOLD_DELAY after it ends, in the order asked', () => {
  const ran = [];
  beginTour('u1');
  afterTour(() => ran.push('a'));
  afterTour(() => ran.push('b'));
  mock.timers.tick(TOUR_HOLD_DELAY * 3);
  assert.deepEqual(ran, []);
  endTour();
  mock.timers.tick(TOUR_HOLD_DELAY - 1);
  assert.deepEqual(ran, []);
  mock.timers.tick(1);
  assert.deepEqual(ran, ['a', 'b']);
  mock.timers.tick(TOUR_HOLD_DELAY * 3);
  assert.deepEqual(ran, ['a', 'b']);
});

test('a tour begun again inside the delay keeps the queue waiting until that one ends', () => {
  const ran = [];
  beginTour('u1');
  afterTour(() => ran.push('a'));
  endTour();
  mock.timers.tick(TOUR_HOLD_DELAY - 10);
  beginTour('u1');
  mock.timers.tick(TOUR_HOLD_DELAY * 3);
  assert.deepEqual(ran, []);
  endTour();
  mock.timers.tick(TOUR_HOLD_DELAY);
  assert.deepEqual(ran, ['a']);
});

test('a throwing fn does not stop the ones queued after it', () => {
  const ran = [], warns = [];
  mock.method(console, 'warn', (...a) => warns.push(a.join(' ')));
  beginTour('u1');
  afterTour(() => { throw new Error('boom'); });
  afterTour(() => ran.push('b'));
  endTour();
  mock.timers.tick(TOUR_HOLD_DELAY);
  assert.deepEqual(ran, ['b']);
  assert.ok(warns.some((w) => w.startsWith('Animater | tour hold:') && w.includes('boom')));
});

function fakeNotifications() {
  const live = new Set(), removed = [];
  return {
    live, removed,
    warn: (msg) => { const n = { msg }; live.add(n); return n; },
    has: (n) => live.has(n),
    remove: (n) => { removed.push(n); live.delete(n); },
  };
}

test('holdNotice shows outside a tour; when a tour begins the notice on screen is removed and shown again after it ends', () => {
  const notes = fakeNotifications();
  globalThis.ui = { notifications: notes };
  let shows = 0;
  holdNotice(() => { shows++; return ui.notifications.warn('jb2a'); });
  assert.equal(shows, 1);
  const first = [...notes.live][0];
  beginTour('u1');
  assert.deepEqual(notes.removed, [first]);
  assert.equal(notes.live.size, 0);
  assert.equal(shows, 1);
  endTour();
  mock.timers.tick(TOUR_HOLD_DELAY);
  assert.equal(shows, 2);
  assert.equal(notes.live.size, 1);
});

test('holdNotice asked during a tour shows only after it', () => {
  const notes = fakeNotifications();
  globalThis.ui = { notifications: notes };
  let shows = 0;
  beginTour('u1');
  holdNotice(() => { shows++; return ui.notifications.warn('jb2a'); });
  assert.equal(shows, 0);
  endTour();
  mock.timers.tick(TOUR_HOLD_DELAY);
  assert.equal(shows, 1);
});

test('a held window rendered when a tour begins is hidden and shown again after; a held window opened during the tour is not touched', () => {
  const mk = (id, display) => ({ id, rendered: true, element: { style: display === undefined ? {} : { display } } });
  const welcome = mk(HELD_WINDOWS[0]), immersion = mk(HELD_WINDOWS[1], 'flex'), other = mk('something-else', 'block');
  const instances = new Map([['a', welcome], ['b', immersion], ['c', other]]);
  globalThis.foundry = { applications: { instances } };
  beginTour('u1');
  assert.equal(welcome.element.style.display, 'none');
  assert.equal(immersion.element.style.display, 'none');
  assert.equal(other.element.style.display, 'block');
  const during = mk(HELD_WINDOWS[1]);
  instances.set('d', during);
  endTour();
  assert.ok(!welcome.element.style.display);
  assert.equal(immersion.element.style.display, 'flex');
  assert.equal(other.element.style.display, 'block');
  assert.ok(!during.element.style.display);
});

test('main.mjs hands the first-login prompts to the hold', () => {
  const lines = MAIN.split(/\r?\n/);
  const chain = lines.find((l) => l.includes('.then(offerImmersion)'));
  assert.ok(chain, 'chain line exists');
  assert.ok(chain.includes('afterTour(() =>') && chain.indexOf('afterTour(() =>') < chain.indexOf('welcome()'));
  assert.ok(/async function offerImmersion\(\) \{\r?\n  if \(isTouring\(\)\) return void afterTour\(/.test(MAIN));
  assert.ok(lines.some((l) => l.includes('holdNotice(() => ui.notifications.warn(') && l.includes('JB2A_MISSING')));
  const w = MAIN.slice(MAIN.indexOf('async function welcome() {'));
  assert.ok(w.slice(0, w.indexOf('DialogV2.confirm({') + 200).includes('id: `${ID}-welcome`'));
});
