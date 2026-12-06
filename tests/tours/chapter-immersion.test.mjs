import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { IMMERSION_STEPS } from '../../scripts/tours/chapter-immersion.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeHand, expectedOptions, assertCaptions, withGlobals, HINTS } from '../helpers/tour-chapter-checks.mjs';

test('S3 claims and covers both rows in order', () => {
  const chapter = chapterById('immersion');
  assert.equal(chapter.steps, IMMERSION_STEPS);
  const options = IMMERSION_STEPS.filter((s) => s.kind === 'option');
  assert.deepEqual(options.map((s) => [s.row, s.field]), expectedOptions(['immersionMenu', 'immersionForPlayers']));
  assert.equal(options.find((s) => s.row === 'immersionForPlayers').explainOnly, true);
  assert.ok(!options.find((s) => s.row === 'immersionMenu').explainOnly);
  const kinds = IMMERSION_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.deepEqual(kinds.slice(kinds.indexOf('option')), options.map(() => 'option'), 'the options come last');
  for (const step of IMMERSION_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(IMMERSION_STEPS) && IMMERSION_STEPS.every(Object.isFrozen));
});

// A world for S3. The immersion window opens (as the menu's own class) when the settings button is clicked or the
// class is rendered by code; `held` is a GM window already on screen when the tour began (tour-hold hides it).
function world({ held = false, missing = () => false } = {}) {
  const direct = [], sets = [], tracked = [], opened = [], made = [], closed = [], stopped = [];
  const instances = new Map();
  const values = new Map();
  class Immersion {
    constructor() { this.id = 'animater-immersion'; this.rendered = false; made.push(this); }
    async render() { this.rendered = true; instances.set(this.id, this); return this; }
    stop() { stopped.push(this); }
    async close() { closed.push(this); this.rendered = false; if (instances.get(this.id) === this) instances.delete(this.id); return this; }
  }
  let gm = null;
  if (held) { gm = new Immersion(); gm.rendered = true; instances.set(gm.id, gm); made.length = 0; }
  const ticks = new Map();
  const element = (sel) => {
    if (missing(sel)) return null;
    if (/#animater-immersion/.test(sel) && !instances.get('animater-immersion')?.rendered) return null;
    const tick = sel.match(/\[data-tick="(\w+)"\]/)?.[1];
    return { checked: tick ? ticks.get(tick) === true : false, disabled: false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) };
  };
  const over = {
    game: {
      user: { id: 'gm1', isGM: true },
      settings: {
        get: (ns, key) => values.get(key) ?? true,
        set: async (...args) => { direct.push(args); },
        menus: new Map([['animater.immersionMenu', { name: 'Choose your immersion', hint: 'H', type: Immersion }]]),
      },
      modules: { get: () => ({ api: {} }) },
      keybindings: { actions: new Map() },
    },
    document: { querySelector: element, querySelectorAll: () => [], dispatchEvent: () => true },
    foundry: { applications: { instances } },
    canvas: { clientCoordinatesFromCanvas: (p) => p },
    Hooks: { callAll() {} },
    ui: { notifications: { info() {} } },
  };
  const ctx = {
    scene: { tokens: [], regions: [], flags: {} },
    set: async (key, value) => { sets.push([key, value]); values.set(key, value); return value; },
    clock: () => {},
    doc: async () => null,
    openSettings: async (tab) => { opened.push(tab); return { setPosition() {} }; },
    track: (a) => { tracked.push(a); return a; },
    borrow: () => {},
  };
  // The hand: a click on the settings button opens a window as the settings window does; a tick ticks.
  const { hand, did } = fakeHand();
  const click = hand.click;
  hand.click = async (sel) => {
    await click(sel);
    if (/\[data-menu="immersionMenu"\]/.test(sel)) await new Immersion().render();
  };
  const tick = hand.tick;
  hand.tick = async (sel) => { await tick(sel); const id = sel.match(/\[data-tick="(\w+)"\]/)?.[1]; if (id) ticks.set(id, true); };
  return { over, ctx, hand, did, direct, sets, tracked, opened, made, closed, stopped, gm, instances };
}

const clicks = (did, re) => did.filter(([n, sel]) => n === 'click' && re.test(sel));

test('its steps run on a fake hand and ctx with no direct writes, and never press Save', async () => {
  const w = world();
  await withGlobals(w.over, async () => {
    for (const step of IMMERSION_STEPS) await step.show(w.hand, w.ctx);
    // Back and Replay run a step again.
    for (const step of IMMERSION_STEPS) await step.show(w.hand, w.ctx);
  });
  assert.equal(w.direct.length, 0, 'no step calls game.settings.set itself');
  assert.equal(clicks(w.did, /data-save/).length, 0, 'Save is never clicked');
  assert.ok(w.did.some(([n]) => n === 'press'), 'Save is pointed at');
  assert.ok(w.made.length > 0 && w.made.every((app) => w.tracked.includes(app)), 'every immersion window it opens is tracked');
  assert.ok(w.sets.some(([key]) => key === 'immersionForPlayers'), 'immersionForPlayers through ctx.set');
  for (const p of ['animations', 'drama', 'everything']) assert.ok(clicks(w.did, new RegExp(`data-profile="${p}"`)).length, `profile ${p} clicked`);
  assert.equal(clicks(w.did, /data-profile="drama"/).length, 4, 'drama in, then out (twice over)');
  assert.ok(w.opened.every((tab) => tab === 'ground'), 'the Ground & tracks tab');
  for (const id of ['weather', 'blood', 'feet', 'aftermath', 'dayshift']) assert.ok(clicks(w.did, new RegExp(`data-feature="${id}"\\] \\.an-imm-name`)).length, `${id} shown`);
  assert.ok(w.did.some(([n, sel, v]) => n === 'choose' && /data-scene="outdoors"/.test(sel) && v === 'on'));
  assert.ok(w.did.some(([n, sel, v]) => n === 'choose' && /data-scene="tracks"/.test(sel) && v === 'gm'));
  assert.ok(w.did.filter(([n, sel]) => n === 'click' || n === 'tick' || n === 'choose').every(([, sel]) => !/#animater-immersion/.test(sel) || sel.startsWith('#animater-immersion ')), 'clicks inside the window are scoped to it');
});

test('the immersion window it opens is closed by the step', async () => {
  for (const step of [IMMERSION_STEPS[0], IMMERSION_STEPS.find((s) => /Nothing is kept/.test(s.say ?? '')), IMMERSION_STEPS.find((s) => s.row === 'immersionMenu')]) {
    const w = world();
    await withGlobals(w.over, () => step.show(w.hand, w.ctx));
    assert.ok(w.made.length >= 1, 'a window was opened');
    assert.ok(w.made.every((app) => w.closed.includes(app)), 'and closed');
    assert.equal(w.instances.size, 0);
  }
});

test('a GM immersion window already open (held by the tour) is never replaced, clicked into or closed', async () => {
  const w = world({ held: true });
  await withGlobals(w.over, async () => {
    for (const step of IMMERSION_STEPS) await step.show(w.hand, w.ctx);
  });
  assert.equal(w.made.length, 0, 'no second window with its id');
  assert.ok(!w.closed.includes(w.gm), 'not closed');
  assert.ok(!w.tracked.includes(w.gm), 'not tracked');
  assert.equal(w.stopped.length, 0, 'its example is left alone');
  assert.equal(w.instances.get('animater-immersion'), w.gm);
  assert.equal(clicks(w.did, /data-menu="immersionMenu"|#animater-immersion/).length, 0, 'only pointed at');
});

test('a demo is stopped when the step is interrupted', async () => {
  class Interrupted extends Error {}
  const w = world();
  const step = IMMERSION_STEPS.find((s) => /watch it here/.test(s.say ?? ''));
  w.hand.pause = async (ms) => { if (ms === 2600) throw new Interrupted(); };
  await withGlobals(w.over, () => assert.rejects(step.show(w.hand, w.ctx), Interrupted));
  assert.equal(w.stopped.length, 1, "the window's example is stopped");
});

test('when the window never comes, the steps end quietly', async () => {
  const w = world({ missing: (sel) => /#animater-immersion/.test(sel) });
  await withGlobals(w.over, async () => {
    for (const step of IMMERSION_STEPS) await step.show(w.hand, w.ctx);
  });
  assert.equal(clicks(w.did, /#animater-immersion /).length, 0, 'nothing clicked inside a window that is not there');
  assert.equal(w.direct.length, 0);
});

test("the menu row's caption comes from the menu", () => {
  const steps = chapterSteps(chapterById('immersion'), new Map(), {}, new Map([['animater.immersionMenu', { name: 'Choose your immersion', hint: 'H' }]]));
  const i = IMMERSION_STEPS.findIndex((s) => s.row === 'immersionMenu');
  assert.ok(steps[i].say.startsWith('<b>Choose your immersion</b>'));
});

test('captions', () => {
  assert.ok(HINTS.includes('each immersion feature explain'), "the menu's hint is among the hints");
  assertCaptions(IMMERSION_STEPS);
});

// Seen live: a splatter from the examples still on the field two steps later, and the examples played half under the
// window with the camera wherever it was.
test('every step starts on a clean floor, and the examples frame the field left of the window', async () => {
  const w = world();
  const cleared = [], pans = [];
  w.over.game.modules.get = () => ({ api: { debug: { floorBlood: { clear: () => cleared.push('blood') } }, clearGroundMarks: (o) => cleared.push(['marks', o]) } });
  w.ctx.scene = { id: 'practice', tokens: [{ name: 'Aria', x: 1000, y: 800, width: 1, height: 1 }], regions: [], flags: {} };
  w.over.canvas = { ...w.over.canvas, scene: { id: 'practice' }, animatePan: async (t) => { pans.push(t); } };
  await withGlobals(w.over, async () => {
    for (const step of IMMERSION_STEPS) await step.show(w.hand, w.ctx);
  });
  assert.equal(cleared.filter((c) => c === 'blood').length, IMMERSION_STEPS.length, 'the floor blood wiped at each step');
  assert.ok(cleared.some((c) => Array.isArray(c) && c[1].everyone === false), 'ground marks cleared on this screen only');
  assert.ok(pans.length >= 1, 'the examples frame the field');
});
