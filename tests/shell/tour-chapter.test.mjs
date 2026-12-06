import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playChapter, chapterSteps, openSettingsTab } from '../../scripts/shell/tour-chapter.mjs';
import { runTour, Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { isTouring, onTourChange, endTour } from '../../scripts/shell/tour-session.mjs';
import { tourClock } from '../../scripts/shell/tour-clock.mjs';
import { installTourSettings } from '../../scripts/shell/tour-settings.mjs';
import { installFakeDOM } from '../helpers/fake-dom.mjs';
import { optionStep } from '../../scripts/tours/tour-options.mjs';

const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const COLLECTIONS = { Actor: 'actors', Item: 'items', Combat: 'combats', JournalEntry: 'journal', Macro: 'macros' };
const flagged = (id, owner) => ({ id, flags: { animater: { practice: true, practiceOwner: owner } } });

// A fake world: the GM views `old`; leftovers of this user and of another user; a settings store and a log of
// everything that happens, in order.
function world({ leftovers = {} } = {}) {
  const log = [];
  const old = { id: 'old', flags: {} };
  const scenes = [old, ...(leftovers.scenes ?? [])];
  const store = new Map();
  const game = {
    user: { id: 'gm1', isGM: true },
    scenes: { get contents() { return scenes; }, get: (id) => scenes.find((s) => s.id === id) ?? null },
    settings: {
      settings: new Map([['animater.hoverExplain', { name: 'Explain animations on hover', hint: 'Hovering a token shows <what> plays.' }]]),
      menus: new Map(),
      get: (ns, key) => store.get(`${ns}.${key}`),
      set: async (ns, key, value) => { log.push(`set ${ns}.${key}`); store.set(`${ns}.${key}`, value); return value; },
    },
  };
  const foundry = { documents: { Scene: { deleteDocuments: async (ids) => { log.push(`delete scenes ${ids.join(',')}`); } } } };
  for (const [type, coll] of Object.entries(COLLECTIONS)) {
    game[coll] = { contents: leftovers[type] ?? [] };
    foundry.documents[type] = { deleteDocuments: async (ids) => { log.push(`delete ${type} ${ids.join(',')}`); game[coll].contents = game[coll].contents.filter((d) => !ids.includes(d.id)); } };
  }
  const canvas = { scene: old, ready: true };
  const warned = [];
  const ui = { notifications: { warn: (m) => warned.push(m) } };
  const practice = flagged('prac', 'gm1');
  const ops = {
    make: async () => { log.push('make'); scenes.push(practice); return practice; },
    go: async (scene) => { log.push(`go ${scene?.id}`); if (!scene) return false; canvas.scene = scene; return true; },
    drop: async (scene) => { log.push(`drop ${scene?.id}`); },
    scene: (id) => game.scenes.get(id),
  };
  const saved = Object.fromEntries(['game', 'foundry', 'canvas', 'ui'].map((k) => [k, globalThis[k]]));
  Object.assign(globalThis, { game, foundry, canvas, ui });
  const off = onTourChange((touring) => log.push(touring ? 'begin' : 'end'));
  const dom = installFakeDOM();
  return {
    log, store, canvas, warned, ops, practice, dom,
    button: (name) => dom.caption()?.querySelector(`[data-tour="${name}"]`) ?? null,
    restore() { off(); dom.restore(); endTour(); Object.assign(globalThis, saved); },
  };
}

// The real tour engine, without the lead before each step.
const run = (options) => runTour({ ...options, lead: 0 });
const chapterOf = (steps) => ({ id: 'ch1', title: 'Chapter', steps });
const find = (chapter) => (id) => (id === chapter.id ? chapter : undefined);

test('a chapter stays open while the GM clicks around: it runs the engine with stayOpen', async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  const w = world();
  let asked;
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run: (options) => { asked = options.stayOpen; return run(options); } });
    await settle();
    w.dom.fire('pointerdown', { isTrusted: true, target: {} });
    w.dom.fire('keydown', { key: 'Escape' });
    await settle();
    assert.equal(asked, true);
    assert.equal(isTouring(), true, 'a click outside the caption and Esc leave it running');
    w.button('stop').click();
    assert.equal(await result, 'stopped');
  } finally { w.restore(); }
});

test('a finished chapter is marked watched; a stopped one is not', async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }, { kind: 'show', say: 'Two', show: async () => {} }]);
  let w = world();
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    assert.equal(isTouring(), true, 'the tour session is open while the chapter plays');
    w.button('next').click(); await settle();
    w.button('next').click();
    assert.equal(await result, 'finished');
    assert.deepEqual(w.store.get('animater.tourProgress')?.watched, ['ch1']);
    assert.ok(w.log.indexOf('set animater.tourProgress') > w.log.indexOf('end'), 'marked only after the tour ended');
    assert.equal(isTouring(), false);
  } finally { w.restore(); }

  w = world();
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('next').click(); await settle();
    w.button('stop').click();
    assert.equal(await result, 'stopped');
    assert.equal(w.store.get('animater.tourProgress'), undefined, 'a stopped chapter is not marked');
    assert.equal(w.canvas.scene.id, 'old');
  } finally { w.restore(); }
});

test('a window a step tracks is closed when the tour stops', async () => {
  const panel = { closed: 0, close: async () => { panel.closed++; } };
  const chapter = chapterOf([{ kind: 'setup', say: 'Opens a panel', show: async (hand, ctx) => { assert.equal(ctx.track(panel), panel); ctx.track(null); } }]);
  const w = world();
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    assert.equal(panel.closed, 0, 'open while the tour plays');
    w.button('stop').click();
    assert.equal(await result, 'stopped');
    assert.equal(panel.closed, 1, 'closed once, when the tour ends');
  } finally { w.restore(); }
});

test('a window the tour opened closes forced: an unsaved-changes confirm never stalls the tour with it left on', async () => {
  // As the workspace does: unforced, it waits on a "discard unsaved changes?" dialog nobody answers.
  const asked = [];
  const ws = { close: (options) => { asked.push(options); return options?.force ? Promise.resolve() : new Promise(() => {}); } };
  const chapter = chapterOf([{ kind: 'setup', say: 'Opens the workspace', show: async (hand, ctx) => { ctx.track(ws); } }]);
  const w = world();
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('stop').click();
    assert.equal(await result, 'stopped');
    assert.deepEqual(asked, [{ force: true }]);
    const { isTouring } = await import('../../scripts/shell/tour-session.mjs');
    assert.equal(isTouring(), false, 'the tour is over, so the next chapter can start');
  } finally { w.restore(); }
});

test('an error thrown inside a step still ends the tour, drops docs and returns to the old scene', async () => {
  const chapter = chapterOf([{
    kind: 'setup', say: 'Breaks',
    show: async (hand, ctx) => {
      assert.equal(ctx.scene.id, 'prac');
      globalThis.game.actors.contents.push(flagged('made-in-tour', 'gm1'));
      throw new Error('boom');
    },
  }]);
  const w = world();
  try {
    const result = await playChapter('ch1', w.ops, { find: find(chapter), run });
    assert.equal(result, 'stopped');
    assert.equal(isTouring(), false);
    assert.equal(w.canvas.scene.id, 'old');
    const tail = w.log.slice(w.log.indexOf('end'));
    assert.deepEqual(tail, ['end', 'delete Actor made-in-tour', 'go old', 'drop prac'], 'endTour, docs, old scene, then the practice scene');
    assert.equal(w.store.get('animater.tourProgress'), undefined);
  } finally { w.restore(); }
});

test("the practice scene's ground state on this screen goes with it; other scenes' stay", async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  const w = world();
  const items = new Map([['animater.ground.w1.prac', '{"wet":0}'], ['animater.ground.w1.old', '{"wet":1}']]);
  const savedLs = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: { removeItem: (k) => items.delete(k) }, configurable: true, writable: true });
  globalThis.game.world = { id: 'w1' };
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('stop').click();
    assert.equal(await result, 'stopped');
    assert.deepEqual([...items.keys()], ['animater.ground.w1.old']);
  } finally {
    if (savedLs) Object.defineProperty(globalThis, 'localStorage', savedLs); else delete globalThis.localStorage;
    w.restore();
  }
});

test('the tour turns the windows\' playback tuck off through its layer', async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  const w = world();
  globalThis.game.settings.settings.set('animater.tuckDuringPlayback', { name: 'Tuck' });
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    assert.equal(w.store.get('animater.tuckDuringPlayback'), false);
    w.button('stop').click();
    await result;
  } finally { w.restore(); }
});

test('a practice scene that cannot be made or shown ends cleanly with a warning', async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  let w = world();
  try {
    w.ops.make = async () => { throw new Error('no scene'); };
    assert.equal(await playChapter('ch1', w.ops, { find: find(chapter), run }), 'stopped');
    assert.equal(isTouring(), false);
    assert.equal(w.warned.length, 1);
    assert.ok(!w.log.some((l) => l.startsWith('drop prac')));
  } finally { w.restore(); }

  w = world();
  try {
    w.ops.go = async (scene) => { w.log.push(`go ${scene?.id}`); return scene?.id === 'old'; };
    assert.equal(await playChapter('ch1', w.ops, { find: find(chapter), run }), 'stopped');
    assert.equal(isTouring(), false);
    assert.deepEqual(w.warned, ["Animater: the tour's practice scene could not be shown, so the chapter stopped."]);
    assert.deepEqual(w.log.slice(-3), ['end', 'go old', 'drop prac']);
  } finally { w.restore(); }
});

test('the warning names the cause: the scene not made, or something else', async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  let w = world();
  try {
    w.ops.make = async () => { throw new Error('no scene'); };
    await playChapter('ch1', w.ops, { find: find(chapter), run });
    assert.deepEqual(w.warned, ["Animater: the tour's practice scene could not be made, so the chapter stopped."]);
  } finally { w.restore(); }
  w = world();
  try {
    assert.equal(await playChapter('ch1', w.ops, { find: find(chapter), run: async () => { throw new Error('engine'); } }), 'stopped');
    assert.deepEqual(w.warned, ['Animater: something went wrong in this tour chapter, so it stopped.']);
  } finally { w.restore(); }
});

test('with no scene on the canvas at the start, the active scene is shown again before the practice scene goes', async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  const w = world();
  try {
    w.canvas.scene = null;
    globalThis.game.scenes.active = globalThis.game.scenes.get('old');
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('stop').click();
    await result;
    assert.deepEqual(w.log.slice(-2), ['go old', 'drop prac']);
  } finally { w.restore(); }
});

test('Back puts a setting first written by a later step back to its real value', async () => {
  const chapter = chapterOf([
    { kind: 'show', say: 'One', show: async () => {} },
    { kind: 'show', say: 'Two', show: async (hand, ctx) => { await ctx.set('quality', 'low'); } },
  ]);
  const w = world();
  try {
    installTourSettings(globalThis.game, { invalidate: () => {} });
    w.store.set('animater.quality', 'high');
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('next').click(); await settle();
    assert.equal(globalThis.game.settings.get('animater', 'quality'), 'low', 'step two set it in the tour');
    w.button('back').click(); await settle();
    assert.equal(globalThis.game.settings.get('animater', 'quality'), 'high', 'back at step one it reads the real value');
    w.button('stop').click();
    await result;
    assert.equal(w.store.get('animater.quality'), 'high', 'never saved');
  } finally { w.restore(); }
});

test('a step missing its module says what turns it on; with showWithout it still shows what it can', async () => {
  const shown = [];
  const steps = chapterSteps(chapterOf([
    { kind: 'show', say: 'Gated.', needs: (a) => a('sequencer'), without: 'Turn Sequencer on.', show: () => shown.push('gated') },
    { kind: 'show', say: 'Partly.', needs: (a) => a('sequencer'), without: 'Turn Sequencer on.', showWithout: true, show: () => shown.push('partly') },
  ]), new Map(), {}, null, { active: () => false, env: { isGM: true, modules: new Set() } });
  assert.deepEqual(steps.map((s) => s.say), ['Gated. <em>Turn Sequencer on.</em>', 'Partly. <em>Turn Sequencer on.</em>']);
  await steps[0].show({ pause: async () => {} });
  await steps[1].show({ pause: async () => {} });
  assert.deepEqual(shown, ['partly']);
});

test('option steps take their caption from the setting registration', () => {
  const registry = new Map([
    ['animater.hoverExplain', { name: 'Explain animations on hover', hint: 'Hovering a token shows <what> plays.' }],
    ['animater.quality', { name: 'Quality', hint: 'How much is drawn.' }],
  ]);
  const shown = [];
  const ctx = { tag: 'ctx' };
  const steps = chapterSteps(chapterOf([
    { kind: 'option', row: 'hoverExplain', show: (hand, c) => shown.push([hand, c]) },
    { kind: 'option', field: 'quality', explainOnly: true },
    { kind: 'show', say: 'Plain words' },
  ]), registry, ctx);
  assert.equal(steps[0].say, '<b>Explain animations on hover</b> — Hovering a token shows &lt;what&gt; plays.');
  assert.equal(steps[1].say, '<b>Quality</b> — How much is drawn.');
  assert.equal(steps[2].say, 'Plain words');
  steps[0].show('hand');
  assert.deepEqual(shown, [['hand', ctx]], 'each step is shown with the hand and the chapter context');
  assert.doesNotThrow(() => steps[1].show('hand'), 'a step without a show does nothing');
});

test('two chapters started at once play one: the second is refused before anything is cleared or made', async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  const w = world();
  try {
    const first = playChapter('ch1', w.ops, { find: find(chapter), run });
    const second = playChapter('ch1', w.ops, { find: find(chapter), run });
    assert.equal(await second, 'stopped', 'the double click is refused');
    await settle();
    assert.equal(w.log.filter((l) => l === 'make').length, 1, 'one practice scene');
    assert.equal(w.log.filter((l) => l === 'begin').length, 1, 'one session');
    w.button('stop').click();
    assert.equal(await first, 'stopped');
    // Released once the first has begun and ended: the next start plays.
    const again = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    assert.equal(isTouring(), true);
    w.button('stop').click();
    await again;
  } finally { w.restore(); }
});

test('after a reload mid-chapter, the leftover practice scene is never the one to return to, and goes once left', async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  const stale = flagged('stale', 'gm1');
  const w = world({ leftovers: { scenes: [stale] } });
  try {
    // F5 during a chapter: Foundry loads the GM straight back onto their practice scene.
    w.canvas.scene = stale;
    globalThis.game.scenes.active = globalThis.game.scenes.get('old');
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    assert.ok(!w.log.includes('delete scenes stale'), 'not cleared while it is on the canvas');
    w.button('stop').click();
    await result;
    assert.equal(w.canvas.scene.id, 'old', 'back on the active scene, not the stale practice one');
    assert.deepEqual(w.log.slice(-3), ['go old', 'drop prac', 'drop stale'], 'the stale practice scene is dropped once left');
  } finally { w.restore(); }
});

test("another GM's practice scene on the canvas is skipped as the return scene but never deleted", async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  const theirs = flagged('theirs', 'gm2');
  const w = world({ leftovers: { scenes: [theirs] } });
  try {
    w.canvas.scene = theirs;
    globalThis.game.scenes.active = globalThis.game.scenes.get('old');
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('stop').click();
    await result;
    assert.equal(w.canvas.scene.id, 'old');
    assert.ok(!w.log.includes('drop theirs'));
  } finally { w.restore(); }
});

test('leftover practice scenes and docs of this user are cleared before starting', async () => {
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
  const w = world({ leftovers: {
    scenes: [flagged('mine', 'gm1'), flagged('theirs', 'gm2')],
    Actor: [flagged('a1', 'gm1'), flagged('a2', 'gm2')],
    Macro: [flagged('m1', 'gm1')],
  } });
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    assert.deepEqual(w.log.slice(0, w.log.indexOf('begin') + 1), ['delete scenes mine', 'delete Actor a1', 'delete Macro m1', 'begin']);
    w.button('stop').click();
    await result;
  } finally { w.restore(); }
});

test('the context sets settings and the clock through the tour, and opens the settings window on a tab', async () => {
  let ctxSeen = null;
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async (hand, ctx) => { ctxSeen = ctx; await ctx.set('quality', 'low'); ctx.clock({ hour: 20 }); } }]);
  const w = world();
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    assert.equal(w.store.get('animater.quality'), 'low');
    assert.deepEqual(tourClock(), { hour: 20 });
    assert.equal(typeof ctxSeen.doc, 'function');
    assert.equal(typeof ctxSeen.openSettings, 'function');
    w.button('stop').click();
    await result;
    assert.equal(tourClock(), null, 'the clock is dropped with the tour');
  } finally { w.restore(); }
});

test('a step still running after Stop cannot write to the world: its set, clock and doc calls do nothing', async () => {
  let release;
  const slow = new Promise((r) => { release = r; });
  const outcome = {};
  const latePanel = { closed: 0, close: async () => { latePanel.closed++; } };
  const chapter = chapterOf([{
    kind: 'setup', say: 'Waits, then writes',
    show: async (hand, ctx) => {
      await slow;
      for (const [name, call] of [['set', () => ctx.set('weatherFade', 1)], ['clock', () => ctx.clock({ hour: 3 })], ['doc', () => ctx.doc('Actor', { name: 'late' })], ['track', () => ctx.track(latePanel)]]) {
        try { await call(); outcome[name] = 'ran'; } catch (err) { outcome[name] = err?.constructor?.name; }
      }
    },
  }]);
  const w = world();
  try {
    installTourSettings(globalThis.game, { invalidate: () => {} });
    w.store.set('animater.weatherFade', 30);
    const made = [];
    globalThis.foundry.documents.Actor.create = async (data) => { made.push(data); return data; };
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('stop').click();
    assert.equal(await result, 'stopped');
    release();
    await settle();
    assert.equal(w.store.get('animater.weatherFade'), 30, 'the real setting is unchanged');
    assert.ok(!w.log.includes('set animater.weatherFade'), 'nothing reached the real set');
    assert.equal(tourClock(), null);
    assert.deepEqual(made, [], 'no document made');
    assert.deepEqual(outcome, { set: 'Interrupted', clock: 'Interrupted', doc: 'Interrupted', track: 'Interrupted' });
    assert.equal(latePanel.closed, 1, 'a window the step opened after Stop is closed at once');
  } finally { w.restore(); }
});

test('an extra step (row and field both set) is captioned by its own field, not its row', () => {
  const registry = new Map([
    ['animater.weather', { name: 'Weather', hint: 'Rain and snow.' }],
    ['animater.weatherFade', { name: 'Weather fade', hint: 'How fast it eases in.' }],
  ]);
  const [step] = chapterSteps(chapterOf([{ kind: 'option', row: 'weather', field: 'weatherFade' }]), registry);
  assert.equal(step.say, '<b>Weather fade</b> — How fast it eases in.');
});

test('a settings window already open before the tour is redrawn after the tour ends, with the real values', async () => {
  const log = [];
  const instances = new Map();
  class Menu {
    element = { querySelector: () => ({ click: () => {} }) };
    async render(opts) { log.push(`render ${isTouring() ? 'touring' : 'real'}${opts?.force ? ' force' : ''}`); }
    bringToFront() {}
    async close() { log.push('close'); }
  }
  const mine = new Menu();
  instances.set('m', mine);
  const chapter = chapterOf([{ kind: 'setup', say: 'Settings', show: async (hand, ctx) => { assert.equal(await ctx.openSettings('weather'), mine); } }]);
  const w = world();
  try {
    globalThis.game.settings.menus = new Map([['animater.settingsWindow', { type: Menu }]]);
    globalThis.foundry.applications = { instances };
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('stop').click();
    await result;
    assert.deepEqual(log, ['render real'], 'not closed (it was the GM\'s), redrawn once, after the tour');
    // A second tour does not redraw it again unless the tour brings it forward.
    log.length = 0;
    const plain = chapterOf([{ kind: 'show', say: 'One', show: async () => {} }]);
    const again = playChapter('ch1', w.ops, { find: find(plain), run });
    await settle();
    w.button('stop').click();
    await again;
    assert.deepEqual(log, []);
  } finally { w.restore(); }
});

test('a player cannot play a chapter', async () => {
  let ran = false;
  const chapter = chapterOf([{ kind: 'show', say: 'One', show: async () => { ran = true; } }]);
  const w = world();
  try {
    globalThis.game.user.isGM = false;
    assert.equal(await playChapter('ch1', w.ops, { find: find(chapter), run }), 'stopped');
    assert.equal(ran, false);
    assert.deepEqual(w.log, [], 'no tour, no practice scene, nothing cleared');
  } finally { w.restore(); }
});

test('openSettingsTab opens the Animater settings window and clicks the tab button', async () => {
  const clicked = [];
  const instances = new Map();
  class Menu {
    rendered = false;
    element = { querySelector: (sel) => ({ click: () => clicked.push(sel) }) };
    async render() { this.rendered = true; instances.set('m', this); }
    bringToFront() { clicked.push('front'); }
  }
  const saved = { game: globalThis.game, foundry: globalThis.foundry };
  globalThis.game = { settings: { menus: new Map([['animater.settingsWindow', { type: Menu }]]) } };
  globalThis.foundry = { applications: { instances } };
  try {
    const app = await openSettingsTab('sun');
    assert.ok(app instanceof Menu && app.rendered);
    assert.deepEqual(clicked, ['[data-tab-button="sun"]']);
    const again = await openSettingsTab('weather');
    assert.equal(again, app, 'an open window is reused');
    assert.deepEqual(clicked.slice(1), ['front', '[data-tab-button="weather"]']);
  } finally { Object.assign(globalThis, saved); }
});

test("a menu row's option step is captioned from the menu registration", () => {
  const settings = new Map();
  const menus = new Map([['animater.immersionMenu', { name: 'Choose your immersion', hint: 'Pick how much <b>Animater</b> does.' }]]);
  const [step] = chapterSteps(chapterOf([{ kind: 'option', row: 'immersionMenu' }]), settings, {}, menus);
  assert.equal(step.say, '<b>Choose your immersion</b> — Pick how much &lt;b&gt;Animater&lt;/b&gt; does.');
  const [bare] = chapterSteps(chapterOf([{ kind: 'option', row: 'immersionMenu' }]), settings);
  assert.equal(bare.say, '', 'without the menus there is nothing to caption it with');
});

test('an option step with neither a setting nor a menu registration takes its caption from caption()', () => {
  const caption = () => ({ name: 'Buttons', hint: 'Which <ones>.' });
  const [step] = chapterSteps(chapterOf([{ kind: 'option', row: 'buttons', caption, say: 'plain' }]), new Map());
  assert.equal(step.say, '<b>Buttons</b> — Which &lt;ones&gt;.');
  const registry = new Map([['animater.buttons', { name: 'Registered', hint: 'Wins.' }]]);
  const [reg] = chapterSteps(chapterOf([{ kind: 'option', row: 'buttons', caption }]), registry);
  assert.equal(reg.say, '<b>Registered</b> — Wins.');
  const [broken] = chapterSteps(chapterOf([{ kind: 'option', row: 'buttons', caption: () => { throw new Error('not loaded'); }, say: 'plain' }]), new Map());
  assert.equal(broken.say, 'plain', 'a caption() that throws falls back to the step\'s own words');
});

test('a step whose module is not active says what turns it on and plays nothing', async () => {
  const log = [];
  const hand = { pause: async (ms) => { log.push(['pause', ms]); } };
  const steps = [{ kind: 'setup', say: 'Splatter.', without: 'Needs Splatter.', needs: (active) => active('splatter'), show: async () => { log.push('shown'); } }];
  const [off] = chapterSteps(chapterOf(steps), new Map(), {}, null, { active: () => false });
  assert.ok(off.say.endsWith(' <em>Needs Splatter.</em>'), off.say);
  await off.show(hand);
  assert.deepEqual(log, [['pause', 1200]], 'its own show never ran, the hand paused once');
  log.length = 0;
  const [on] = chapterSteps(chapterOf(steps), new Map(), {}, null, { active: (id) => id === 'splatter' });
  assert.equal(on.say, 'Splatter.');
  await on.show(hand);
  assert.deepEqual(log, ['shown']);
});

test('a borrowed redraw runs once after the tour ended', async () => {
  const log = [];
  const chapter = chapterOf([{ kind: 'setup', say: 'Borrows', show: async (hand, ctx) => { ctx.borrow(() => { log.push(`redraw ${isTouring() ? 'touring' : 'real'}`); }); } }]);
  const w = world();
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    assert.deepEqual(log, [], 'not while the tour plays');
    w.button('stop').click();
    await result;
    assert.deepEqual(log, ['redraw real']);
  } finally { w.restore(); }
});

test('borrow after Stop runs the redraw at once and throws Interrupted', async () => {
  const log = [];
  let late = null;
  const chapter = chapterOf([{ kind: 'setup', say: 'Late', show: async (hand, ctx) => { late = ctx; await new Promise((r) => setTimeout(r, 60)); } }]);
  const w = world();
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('stop').click();
    await result;
    assert.throws(() => late.borrow(() => { log.push('redraw'); }), Interrupted);
    assert.deepEqual(log, ['redraw']);
    assert.equal(log.length, 1, 'and only once');
  } finally { w.restore(); }
});

const envOf = (systemId, extra = {}) => ({ isGM: true, systemId, modules: new Set(), jb2a: false, sequencer: false, ...extra });

test('a step whose when is false is left out', () => {
  const chapter = chapterOf([
    { kind: 'show', say: 'Always' },
    { kind: 'show', say: 'Needs JB2A', when: (env) => env.jb2a },
    { kind: 'show', say: 'Sees the env', when: (env) => env.systemId === 'pf2e' },
  ]);
  assert.deepEqual(chapterSteps(chapter, new Map(), {}, null, { env: envOf('pf2e') }).map((s) => s.say), ['Always', 'Sees the env']);
  assert.deepEqual(chapterSteps(chapter, new Map(), {}, null, { env: envOf('dnd5e', { jb2a: true }) }).map((s) => s.say), ['Always', 'Needs JB2A']);
});

test('an option step inherits its row\'s when: npcAbilities is left out on dnd5e and kept on pf2e', () => {
  const registry = new Map([['animater.npcAbilities', { name: 'NPC abilities', hint: 'Animates them.' }]]);
  const chapter = chapterOf([{ kind: 'show', say: 'One' }, { kind: 'option', row: 'npcAbilities' }, { kind: 'option', row: 'automatic' }]);
  assert.deepEqual(chapterSteps(chapter, registry, {}, null, { env: envOf('dnd5e') }).map((s) => s.say), ['One', '']);
  assert.deepEqual(chapterSteps(chapter, registry, {}, null, { env: envOf('pf2e') }).map((s) => s.say), ['One', '<b>NPC abilities</b> — Animates them.', '']);
});

test("chapterSteps leaves out a kit option step whose row's when is false for this world", () => {
  const demo = async () => {};
  const chapter = chapterOf([optionStep('players', 'heroPointGlow', null, demo), optionStep('players', 'inspirationGlow', null, demo), optionStep('players', 'hopeGlow', null, demo), optionStep('players', 'victoryGlow', null, demo)]);
  const rows = (systemId) => chapterSteps(chapter, new Map(), {}, null, { env: envOf(systemId) }).length;
  assert.equal(rows('pf2e'), 1);
  assert.equal(rows('dnd5e'), 1);
  assert.equal(rows('daggerheart'), 1);
  assert.equal(rows('draw-steel'), 1);
  assert.equal(rows('swade'), 0);
});

test('a mirror row\'s option step is captioned from its SETTINGS_TABS title and about', () => {
  const [volumes] = chapterSteps(chapterOf([{ kind: 'option', row: 'volumes' }]), new Map());
  assert.ok(volumes.say.startsWith('<b>Volumes</b> — Every Animater sound'), volumes.say);
  const [buttons] = chapterSteps(chapterOf([{ kind: 'option', row: 'controlButtons' }]), new Map());
  assert.ok(buttons.say.startsWith('<b>'), 'a checklist row too');
  // Escaped like any other caption.
  assert.ok(!/<(?!\/?b>)/.test(volumes.say.replace(/^<b>[^<]*<\/b>/, '')), volumes.say);
  // A registration or the step's own caption() still wins.
  const [own] = chapterSteps(chapterOf([{ kind: 'option', row: 'volumes', caption: () => ({ name: 'Own', hint: 'Mine.' }) }]), new Map());
  assert.equal(own.say, '<b>Own</b> — Mine.');
  // A mirrored setting shown as a field takes its own registration, not the row's title.
  const [field] = chapterSteps(chapterOf([{ kind: 'option', row: 'volumes', field: 'fireVolume' }]), new Map([['animater.fireVolume', { name: 'Fire volume', hint: 'How loud.' }]]));
  assert.equal(field.say, '<b>Fire volume</b> — How loud.');
});

test("a step's surface gets the hand and ctx", () => {
  const ctx = { tag: 'ctx' };
  const seen = [];
  const [own, plain] = chapterSteps(chapterOf([
    { kind: 'setup', say: 'Own', surface: (hand, c) => { seen.push([hand, c]); return { extra: true }; } },
    { kind: 'setup', say: 'Plain' },
  ]), new Map(), ctx, null, { env: envOf('pf2e') });
  assert.deepEqual(own.surface('hand'), { extra: true });
  assert.deepEqual(seen, [['hand', ctx]]);
  assert.equal(plain.surface, undefined, 'no surface: the tour\'s own is used');
});

test('Back restores a holder registered before that step\'s snapshot, and leaves one registered later alone', async () => {
  const holder = () => {
    const h = { value: 0, restored: [], snapshot: () => h.value, restore: (s) => { h.restored.push(s); h.value = s; } };
    return h;
  };
  const a = holder(), b = holder();
  let ctxSeen = null;
  const chapter = chapterOf([
    { kind: 'setup', say: 'One', show: async (hand, ctx) => { ctxSeen = ctx; ctx.hold('a', a); a.value = 1; } },
    { kind: 'setup', say: 'Two', show: async (hand, ctx) => { ctx.hold('b', b); a.value = 2; b.value = 5; } },
    { kind: 'setup', say: 'Three', show: async () => { a.value = 3; b.value = 6; } },
  ]);
  const w = world();
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    assert.equal(typeof ctxSeen.env?.systemId, 'string', 'ctx.env is the tour env');
    w.button('next').click(); await settle();
    w.button('next').click(); await settle();
    assert.deepEqual([a.value, b.value], [3, 6]);
    w.button('back').click(); await settle();
    assert.deepEqual(a.restored, [1], 'a was held when step two was snapshotted: put back as it was then');
    assert.deepEqual(b.restored, [], 'b came later: not touched');
    w.button('stop').click();
    await result;
  } finally { w.restore(); }
});

test('ctx.hold after Stop throws Interrupted', async () => {
  let late = null;
  const chapter = chapterOf([{ kind: 'setup', say: 'Late', show: async (hand, ctx) => { late = ctx; await new Promise((r) => setTimeout(r, 60)); } }]);
  const w = world();
  try {
    const result = playChapter('ch1', w.ops, { find: find(chapter), run });
    await settle();
    w.button('stop').click();
    await result;
    assert.throws(() => late.hold('studio', { snapshot: () => 1, restore() {} }), Interrupted);
  } finally { w.restore(); }
});
