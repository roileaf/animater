import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginTour, endTour } from '../../scripts/shell/tour-session.mjs';
import { installTourSettings, tourValue, tourWrites, resetTourWrites } from '../../scripts/shell/tour-settings.mjs';

// A fake game.settings: real storage, a registry with onChange handlers, and a hook log.
function fakeWorld() {
  const store = new Map([['animater.quality', 'high'], ['calendaria.showMini', true]]);
  const changes = [];
  const settings = {
    settings: new Map([
      ['animater.quality', { onChange: (v) => changes.push(['animater.quality', v]) }],
      ['calendaria.showMini', {}],
    ]),
    get(ns, key) { return store.get(`${ns}.${key}`); },
    async set(ns, key, value) { store.set(`${ns}.${key}`, value); return value; },
  };
  const hooks = [];
  const game = { settings, user: { id: 'gm1' } };
  globalThis.game = game;
  globalThis.Hooks = { callAll: (name, ...args) => hooks.push([name, ...args]) };
  let invalidations = 0;
  installTourSettings(game, { invalidate: () => { invalidations += 1; } });
  return { game, store, changes, hooks, invalidations: () => invalidations };
}

test('get returns the layer value while touring and the real value after', async () => {
  const w = fakeWorld();
  beginTour('gm1');
  await w.game.settings.set('animater', 'quality', 'low');
  assert.equal(w.game.settings.get('animater', 'quality'), 'low');
  assert.deepEqual(tourValue('animater', 'quality'), { has: true, value: 'low' });
  assert.deepEqual(tourValue('animater', 'other'), { has: false });
  endTour();
  assert.equal(w.game.settings.get('animater', 'quality'), 'high');
  assert.deepEqual(tourValue('animater', 'quality'), { has: false });
});

test('set during a tour saves nothing, for animater and calendaria keys alike', async () => {
  const w = fakeWorld();
  beginTour('gm1');
  assert.equal(await w.game.settings.set('animater', 'quality', 'low'), 'low');
  assert.equal(await w.game.settings.set('calendaria', 'showMini', false), false);
  assert.equal(w.store.get('animater.quality'), 'high');
  assert.equal(w.store.get('calendaria.showMini'), true);
  assert.deepEqual(tourWrites(), [
    { namespace: 'animater', key: 'quality', value: 'low' },
    { namespace: 'calendaria', key: 'showMini', value: false },
  ]);
  endTour();
  assert.deepEqual(tourWrites(), []);
  await w.game.settings.set('animater', 'quality', 'medium');
  assert.equal(w.store.get('animater.quality'), 'medium', 'outside a tour, set saves');
});

test('set during a tour runs onChange and fires updateSetting with tour:true', async () => {
  const w = fakeWorld();
  beginTour('gm1');
  const before = w.invalidations();
  await w.game.settings.set('animater', 'quality', 'low');
  assert.deepEqual(w.changes, [['animater.quality', 'low']]);
  assert.deepEqual(w.hooks, [['updateSetting', { key: 'animater.quality', value: 'low', tour: true }, { value: 'low' }, {}, 'gm1']]);
  assert.equal(w.invalidations(), before + 1);
  endTour();
});

test('endTour replays onChange and updateSetting with the real values', async () => {
  const w = fakeWorld();
  beginTour('gm1');
  await w.game.settings.set('animater', 'quality', 'low');
  await w.game.settings.set('calendaria', 'showMini', false);
  w.changes.length = 0; w.hooks.length = 0;
  const before = w.invalidations();
  endTour();
  assert.deepEqual(w.changes, [['animater.quality', 'high']]);
  assert.deepEqual(w.hooks, [
    ['updateSetting', { key: 'animater.quality', value: 'high', tour: true }, { value: 'high' }, {}, 'gm1'],
    ['updateSetting', { key: 'calendaria.showMini', value: true, tour: true }, { value: true }, {}, 'gm1'],
  ]);
  assert.ok(w.invalidations() > before);
});

test('a real change during the tour shows after Stop', async () => {
  const w = fakeWorld();
  beginTour('gm1');
  await w.game.settings.set('animater', 'quality', 'low');
  // Another GM saves a new value: Foundry updates the real storage underneath the layer.
  w.store.set('animater.quality', 'ultra');
  assert.equal(w.game.settings.get('animater', 'quality'), 'low', 'the tour still sees its own value');
  w.changes.length = 0;
  endTour();
  assert.equal(w.game.settings.get('animater', 'quality'), 'ultra');
  assert.deepEqual(w.changes, [['animater.quality', 'ultra']]);
});

test('a throwing onChange does not break the tour or the replay', async () => {
  const w = fakeWorld();
  w.game.settings.settings.get('calendaria.showMini').onChange = () => { throw new Error('bad'); };
  const warn = console.warn; console.warn = () => {};
  try {
    beginTour('gm1');
    assert.equal(await w.game.settings.set('calendaria', 'showMini', false), false);
    endTour();
  } finally { console.warn = warn; }
  assert.equal(w.hooks.filter(h => h[1].key === 'calendaria.showMini').length, 2);
});

test('installTourSettings twice wraps once', async () => {
  const w = fakeWorld();
  const { get, set } = w.game.settings;
  installTourSettings(w.game, { invalidate: () => {} });
  assert.equal(w.game.settings.get, get);
  assert.equal(w.game.settings.set, set);
  beginTour('gm1');
  await w.game.settings.set('animater', 'quality', 'low');
  assert.equal(w.changes.length, 1, 'onChange ran once');
  assert.equal(w.hooks.length, 1, 'updateSetting fired once');
  endTour();
});

test('resetTourWrites puts the layer back to a snapshot: a dropped key reads and announces its real value', async () => {
  const w = fakeWorld();
  beginTour('gm1');
  await w.game.settings.set('calendaria', 'showMini', false);
  const snap = tourWrites();
  await w.game.settings.set('animater', 'quality', 'low');
  await w.game.settings.set('calendaria', 'showMini', 'later');
  w.changes.length = 0; w.hooks.length = 0;
  const before = w.invalidations();
  resetTourWrites(snap);
  assert.equal(w.game.settings.get('animater', 'quality'), 'high', 'the key first set after the snapshot reads its real value');
  assert.equal(w.game.settings.get('calendaria', 'showMini'), false, 'a snapshot key gets its snapshot value back');
  assert.deepEqual(tourWrites(), snap);
  assert.deepEqual(w.changes, [['animater.quality', 'high']]);
  assert.deepEqual(w.hooks, [
    ['updateSetting', { key: 'animater.quality', value: 'high', tour: true }, { value: 'high' }, {}, 'gm1'],
    ['updateSetting', { key: 'calendaria.showMini', value: false, tour: true }, { value: false }, {}, 'gm1'],
  ]);
  assert.equal(w.invalidations(), before + 1, 'invalidated once');
  assert.equal(w.store.get('animater.quality'), 'high', 'nothing saved');
  endTour();
});

test('core settings (world time among them) are saved for real during a tour; the rest stay on this screen', async () => {
  const w = fakeWorld();
  beginTour('gm1');
  await w.game.settings.set('core', 'time', 3600);
  await w.game.settings.set('animater', 'quality', 'low');
  assert.equal(w.store.get('core.time'), 3600, 'the world clock keeps moving');
  assert.deepEqual(tourValue('core', 'time'), { has: false });
  assert.equal(w.store.get('animater.quality'), 'high');
  endTour();
});

test('a wrapper put on ClientSettings.prototype after Animater installed the layer is still called outside a tour', async () => {
  // Foundry's game.settings is a ClientSettings instance: get and set live on the prototype, where libWrapper wraps them.
  const store = new Map([['bbmm.synced', 'real']]);
  class ClientSettings {
    constructor() { this.settings = new Map(); }
    get(ns, key) { return store.get(`${ns}.${key}`); }
    async set(ns, key, value) { store.set(`${ns}.${key}`, value); return value; }
  }
  const saved = { get: ClientSettings.prototype.get, set: ClientSettings.prototype.set };
  const game = { settings: new ClientSettings(), user: { id: 'gm1' } };
  const savedGame = globalThis.game;
  globalThis.game = game;
  try {
    installTourSettings(game, { invalidate: () => {} });
    // Another module's init, after Animater's.
    const calls = [];
    ClientSettings.prototype.get = function (ns, key) { calls.push(['get', key]); return key === 'forced' ? 'forced by the wrapper' : saved.get.call(this, ns, key); };
    ClientSettings.prototype.set = async function (ns, key, value) { calls.push(['set', key]); return saved.set.call(this, ns, key, value); };
    assert.equal(game.settings.get('bbmm', 'forced'), 'forced by the wrapper');
    await game.settings.set('bbmm', 'synced', 'new');
    assert.deepEqual(calls, [['get', 'forced'], ['set', 'synced']]);
    assert.equal(store.get('bbmm.synced'), 'new');
    // While touring the layer still answers first and saves nothing.
    beginTour('gm1');
    await game.settings.set('bbmm', 'synced', 'tour');
    assert.equal(game.settings.get('bbmm', 'synced'), 'tour');
    assert.equal(store.get('bbmm.synced'), 'new');
    endTour();
    assert.equal(game.settings.get('bbmm', 'synced'), 'new');
  } finally { endTour(); globalThis.game = savedGame; }
});
