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
function world({ itemTypes = { spell: {} }, preview, sequence, active = () => true } = {}) {
  const direct = [], previews = [], events = [], sets = [], docs = [], tracked = [], borrowed = [], opened = [];
  const values = new Map();
  const token = (name) => ({ name, object: { center: { x: 100, y: 100 }, control() {}, setTarget() {} } });
  const over = {
    game: {
      user: { id: 'gm1', isGM: true },
      settings: { get: (ns, key) => values.get(key) ?? true, set: async (...args) => { direct.push(args); } },
      modules: { get: (id) => ({ active: active(id), api: { preview: preview ?? (async (r) => { previews.push(r); }) } }) },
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

test("the first demo is never blank: a core-art stand-in without JB2A, and without Sequencer a line saying what turns it on", async () => {
  const noJb2a = world({ active: (id) => id === 'sequencer' || id === 'animater' });
  await withGlobals(noJb2a.over, () => WHAT_ANIMATER_IS_STEPS[0].show(fakeHand().hand, noJb2a.ctx));
  assert.equal(noJb2a.previews.length, 1);
  assert.ok(noJb2a.previews[0].stages.every((s) => s.assets.every((a) => !/^jb2a\./.test(a))), 'core art only');
  const { chapterSteps } = await import('../../scripts/shell/tour-chapter.mjs');
  const [first] = chapterSteps(chapterById('what-animater-is'), new Map(), {}, null, { active: (id) => id !== 'sequencer', env: { isGM: true, modules: new Set() } });
  assert.match(first.say, /Sequencer; turn it on in Manage Modules/);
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

// The runner's interruption (Next, Back or Stop during a pause).
class Interrupted extends Error {}
const hoverStep = WHAT_ANIMATER_IS_STEPS.find((s) => s.kind === 'setup' && /Hover/.test(s.say));
const activityStep = WHAT_ANIMATER_IS_STEPS.find((s) => s.kind === 'setup' && /Activity/.test(s.say));
const optionStep = WHAT_ANIMATER_IS_STEPS.find((s) => s.kind === 'option');

// A hand whose pause of `ms` throws Interrupted; the hover hook calls are recorded.
function interrupting(w, ms) {
  const hovers = [];
  w.over.Hooks = { callAll: (name, obj, on) => { if (name === 'hoverToken') hovers.push(on); } };
  const { hand } = fakeHand();
  const pause = hand.pause;
  hand.pause = async (t) => { if (t === ms) throw new Interrupted(); return pause(t); };
  return { hand, hovers };
}

test('stopped while Shift is held, the hover step lets go of Shift and ends the hover', async () => {
  const w = world();
  const { hand, hovers } = interrupting(w, 2000);
  await withGlobals(w.over, async () => {
    await assert.rejects(hoverStep.show(hand, w.ctx), Interrupted);
  });
  assert.deepEqual(w.events.filter((e) => e instanceof FakeKey).map((e) => e.type), ['keydown', 'keyup']);
  assert.deepEqual(hovers, [true, false]);
});

test('stopped before Shift, the hover step ends the hover and sends no stray keyup', async () => {
  const w = world();
  const { hand, hovers } = interrupting(w, 2200);
  await withGlobals(w.over, async () => {
    await assert.rejects(hoverStep.show(hand, w.ctx), Interrupted);
  });
  assert.equal(w.events.filter((e) => e instanceof FakeKey).length, 0);
  assert.deepEqual(hovers, [true, false]);
});

test('stopped mid option step, the hover still ends', async () => {
  const w = world();
  const { hand, hovers } = interrupting(w, 1800);
  await withGlobals(w.over, async () => {
    await assert.rejects(optionStep.show(hand, w.ctx), Interrupted);
  });
  assert.deepEqual(hovers, [true, false]);
});

test('the hover step turns Explain on hover on through ctx when the GM has it off', async () => {
  const w = world();
  await w.ctx.set('hoverExplain', false);
  w.sets.length = 0;
  const order = [];
  w.over.Hooks = { callAll: (name) => { if (name === 'hoverToken') order.push('hover'); } };
  const set = w.ctx.set;
  w.ctx.set = async (k, v) => { order.push(`set ${k}=${v}`); return set(k, v); };
  const { hand } = fakeHand();
  await withGlobals(w.over, () => hoverStep.show(hand, w.ctx));
  assert.deepEqual(order.slice(0, 2), ['set hoverExplain=true', 'hover']);
  assert.equal(w.direct.length, 0);
});

test('the Activity step waits for the page and clicks no filter when it never renders', async () => {
  const w = world();
  w.over.document = { ...w.over.document, querySelector: (sel) => (/data-activity="now"/.test(sel) ? null : {}) };
  const { hand, did } = fakeHand();
  await withGlobals(w.over, () => activityStep.show(hand, w.ctx));
  assert.ok(!did.some(([n, sel]) => n === 'click' && /activity-filter/.test(sel)));
  assert.ok(did.filter(([n]) => n === 'pause').length >= 30, 'it waited for the page');
});

test("the glow's play() is not awaited (Sequencer resolves it at the effect's end)", async () => {
  class Seq {
    effect() { const fx = new Proxy({}, { get: (_, name) => (name === 'play' ? () => new Promise(() => {}) : () => fx) }); return fx; }
  }
  const w = world({ sequence: Seq });
  const { hand } = fakeHand();
  const done = await withGlobals(w.over, () => Promise.race([hoverStep.show(hand, w.ctx).then(() => 'done'), new Promise((r) => setTimeout(() => r('hung'), 500))]));
  assert.equal(done, 'done');
});

test('captions', () => {
  assertCaptions(WHAT_ANIMATER_IS_STEPS);
});

// Seen live: the cast and the hover played wherever the GM's camera was, and the option's settings window covered the
// right half of the map while the tooltip went off and on.
test('the cast and the hover frame the tokens, and the option hides its settings window while it plays', async () => {
  const w = world();
  const pans = [];
  w.ctx.scene.id = 'practice';
  w.ctx.scene.tokens = w.ctx.scene.tokens.map((t, i) => ({ ...t, x: 1000 + 500 * i, y: 800, width: 1, height: 1 }));
  w.over.canvas = { ...w.over.canvas, scene: { id: 'practice' }, animatePan: async (t) => { pans.push(t); } };
  const settingsEl = { style: { visibility: '' }, classList: { toggle() {} }, getBoundingClientRect: () => ({ left: 1040, width: 540 }) };
  const settings = { rendered: true, hasFrame: true, element: settingsEl, setPosition() {} };
  w.over.foundry.applications.instances.set('animater-settings', settings);
  w.ctx.openSettings = async () => settings;
  const seen = [];
  w.over.Hooks = { callAll: (name, _t, on) => { if (name === 'hoverToken' && on) seen.push(settingsEl.style.visibility); } };
  const { hand } = fakeHand();
  await withGlobals(w.over, async () => {
    await WHAT_ANIMATER_IS_STEPS[0].show(hand, w.ctx);
    assert.ok(pans.length >= 1, 'the cast frames the tokens');
    pans.length = 0;
    await WHAT_ANIMATER_IS_STEPS.at(-1).show(hand, w.ctx);
  });
  assert.ok(pans.length >= 1, 'the option frames Aria beside its window');
  assert.deepEqual(seen, ['hidden'], 'the settings window is hidden while the tooltip demo plays');
  assert.equal(settingsEl.style.visibility, '', 'and back after');
});
