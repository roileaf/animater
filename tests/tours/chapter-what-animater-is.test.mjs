import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { WHAT_ANIMATER_IS_STEPS } from '../../scripts/tours/chapter-what-animater-is.mjs';
import { fakeHand, expectedOptions, assertCaptions, withGlobals } from '../helpers/tour-chapter-checks.mjs';

test('S1 claims hoverExplain and covers it', () => {
  const chapter = chapterById('what-animater-is');
  assert.equal(chapter.steps, WHAT_ANIMATER_IS_STEPS);
  const options = WHAT_ANIMATER_IS_STEPS.filter((s) => s.kind === 'option');
  assert.deepEqual(options.map((s) => [s.row, s.field]), expectedOptions(['hoverExplain']));
  const kinds = WHAT_ANIMATER_IS_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.ok(kinds.includes('setup'));
  assert.deepEqual(kinds.slice(kinds.indexOf('option')), options.map(() => 'option'), 'the options come last');
  for (const step of WHAT_ANIMATER_IS_STEPS) assert.equal(typeof step.show, 'function');
});

// A KeyboardEvent stand-in: bubbles is false unless asked for, as in a browser.
class FakeKey {
  constructor(type, init = {}) { this.type = type; this.key = init.key; this.bubbles = init.bubbles ?? false; }
}

// A world for S1: what it set directly, what it previewed, what it dispatched, and a ctx that records its writes.
function world({ itemTypes = { spell: {} }, preview, sequence } = {}) {
  const direct = [], previews = [], events = [], sets = [], docs = [], tracked = [], borrowed = [], opened = [];
  const values = new Map();
  const token = (name) => ({ name, object: { center: { x: 100, y: 100 }, control() {}, setTarget() {} } });
  const over = {
    game: {
      user: { id: 'gm1', isGM: true },
      settings: { get: (ns, key) => values.get(key) ?? true, set: async (...args) => { direct.push(args); } },
      modules: { get: () => ({ api: { preview: preview ?? (async (r) => { previews.push(r); }) } }) },
      system: { documentTypes: { Item: itemTypes } },
      keybindings: { actions: new Map() },
    },
    document: { querySelector: () => ({}), querySelectorAll: () => [], dispatchEvent: (e) => { events.push(e); return true; } },
    KeyboardEvent: FakeKey,
    foundry: { applications: { instances: new Map() } },
    canvas: { clientCoordinatesFromCanvas: (p) => p },
    Hooks: { callAll() {} },
    Sequence: sequence,
  };
  const ctx = {
    scene: { tokens: [token('Aria'), token('Brute')], regions: [], flags: {} },
    set: async (key, value) => { sets.push([key, value]); values.set(key, value); return value; },
    clock: () => {},
    doc: async (type, data) => { docs.push([type, data]); return { sheet: { id: 's', render() {}, close() {} } }; },
    openSettings: async (tab) => { opened.push(tab); return { setPosition() {} }; },
    track: (a) => { tracked.push(a); return a; },
    borrow: (f) => { borrowed.push(f); },
  };
  return { over, ctx, direct, previews, events, sets, docs, tracked, borrowed, opened };
}

test('its steps run on a fake hand and ctx and only write through ctx', async () => {
  const w = world();
  const { hand, did } = fakeHand();
  await withGlobals(w.over, async () => {
    for (const step of WHAT_ANIMATER_IS_STEPS) await step.show(hand, w.ctx);
    // Back and Replay run a step again.
    for (const step of WHAT_ANIMATER_IS_STEPS) await step.show(hand, w.ctx);
  });
  assert.equal(w.direct.length, 0, 'no step calls game.settings.set itself');
  assert.ok(w.sets.some(([key]) => key === 'hoverExplain'), 'hoverExplain is set through ctx.set');
  assert.ok(w.docs.some(([type, data]) => type === 'Item' && data.type === 'spell'), 'a practice spell is made through ctx.doc');
  assert.ok(w.previews.some((r) => r?.name === 'Ember shot'), 'the show step previews Ember shot');
  assert.ok(w.opened.every((tab) => tab === 'interface'), 'the option step opens the Interface tab');
  assert.ok(did.some(([n, sel]) => n === 'click' && sel.endsWith('[data-action="activity-filter"][data-filter="blocked"]')), 'the hand clicks the Blocked filter');
  assert.ok(!did.some(([n, sel]) => n === 'click' && /activity-exclude/.test(sel)), 'Exclude is never clicked');
});

test('without Sequencer, JB2A or a spell type it still runs', async () => {
  const w = world({ itemTypes: { gear: {} }, preview: async () => { throw new Error('no JB2A'); } });
  const { hand } = fakeHand();
  await withGlobals(w.over, async () => {
    assert.equal(globalThis.Sequence, undefined);
    for (const step of WHAT_ANIMATER_IS_STEPS) await step.show(hand, w.ctx);
  });
  assert.ok(w.docs.some(([type, data]) => type === 'Item' && data.type === 'gear'), 'the first Item type the system has');
  assert.equal(w.direct.length, 0);
});

test('with Sequencer the glow plays on this screen only, tagged as an Animater play', async () => {
  const plays = [];
  class Seq {
    constructor(opts) { this.opts = opts; this.calls = []; }
    effect() { const s = this; const fx = new Proxy({}, { get: (_, name) => (name === 'play' ? async () => { plays.push(s); } : (...args) => { s.calls.push([name, ...args]); return fx; }) }); return fx; }
  }
  const w = world({ sequence: Seq });
  const { hand } = fakeHand();
  await withGlobals(w.over, async () => {
    for (const step of WHAT_ANIMATER_IS_STEPS) await step.show(hand, w.ctx);
  });
  assert.ok(plays.length >= 2, 'the glow plays for the hover steps');
  for (const seq of plays) {
    assert.equal(seq.opts.moduleName, 'animater');
    assert.ok(seq.calls.some(([name, on]) => name === 'locally' && on === true), 'locally');
    const override = seq.calls.find(([name]) => name === 'addOverride')?.[1];
    const data = await override(null, { moduleName: 'animater' });
    assert.equal(data.animaterRecipe.name, 'Practice glow');
  }
});

test('the Shift press stays off the window', async () => {
  const w = world();
  const { hand } = fakeHand();
  await withGlobals(w.over, async () => {
    for (const step of WHAT_ANIMATER_IS_STEPS) await step.show(hand, w.ctx);
  });
  const keys = w.events.filter((e) => e instanceof FakeKey);
  assert.deepEqual(keys.map((e) => e.type), ['keydown', 'keyup']);
  assert.ok(keys.every((e) => e.key === 'Shift' && e.bubbles === false));
});

test("the item sheet's Animation button is only pointed at when the GM's own workspace was open before the tour", async () => {
  // Clicking it re-renders the whole workspace window (openForItem -> open()), which would lose the GM's drafts.
  const w = world();
  const app = { id: 'animater-workspace', rendered: true, render() { throw new Error('never re-rendered'); }, workspace: { render() {} } };
  w.over.foundry.applications.instances.set('animater-workspace', app);
  const { hand, did } = fakeHand();
  await withGlobals(w.over, async () => {
    for (const step of WHAT_ANIMATER_IS_STEPS) await step.show(hand, w.ctx);
  });
  assert.ok(!did.some(([n, sel]) => n === 'click' && /animater-open|animaterOpen/.test(sel)), 'the Animation button is not clicked');
  assert.ok(!w.tracked.includes(app), 'the GM workspace is never tracked');
  assert.equal(w.borrowed.length, 1, 'borrowed once');
});

test('captions', () => {
  assertCaptions(WHAT_ANIMATER_IS_STEPS);
});
