import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { SETUP_STEPS } from '../../scripts/tours/chapter-setup.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeHand, assertCaptions, withGlobals } from '../helpers/tour-chapter-checks.mjs';

test('S2 claims only workspace.setup and is show then setup', () => {
  const chapter = chapterById('setup');
  assert.equal(chapter.steps, SETUP_STEPS);
  assert.deepEqual({ ...chapter.claims, surfaces: [...chapter.claims.surfaces] }, { surfaces: ['workspace.setup'] });
  assert.equal(SETUP_STEPS.filter((s) => s.kind === 'option').length, 0, 'no option steps');
  assert.equal(SETUP_STEPS[0].kind, 'show');
  assert.ok(SETUP_STEPS.slice(1).every((s) => s.kind === 'setup'));
  for (const step of SETUP_STEPS) assert.equal(typeof step.show, 'function');
});

// A world for S2: a page where every element is on screen (disabled where `disabled` says), the workspace instance
// (if any), and a ctx that records its writes.
function world({ disabled = () => false, missing = () => false, instance, preview, active = () => true } = {}) {
  const direct = [], previews = [], sets = [], tracked = [], borrowed = [], plain = [];
  const token = (name) => ({ name, object: { center: { x: 100, y: 100 }, control() {}, setTarget() {} } });
  const instances = new Map();
  if (instance) instances.set('animater-workspace', instance);
  const over = {
    game: {
      user: { id: 'gm1', isGM: true },
      settings: { get: () => true, set: async (...args) => { direct.push(args); } },
      modules: { get: (id) => ({ active: active(id), api: { preview: preview ?? (async (r) => { previews.push(r); }) } }) },
      keybindings: { actions: new Map() },
    },
    document: {
      querySelector: (sel) => (missing(sel) ? null : { disabled: disabled(sel), click: () => { plain.push(sel); } }),
      querySelectorAll: (sel) => (/an-dependency/.test(sel) ? [{}, {}] : []),
      dispatchEvent: () => true,
    },
    foundry: { applications: { instances } },
    canvas: { clientCoordinatesFromCanvas: (p) => p },
    Hooks: { callAll() {} },
  };
  const ctx = {
    scene: { tokens: [token('Aria'), token('Brute')], regions: [], flags: {} },
    set: async (key, value) => { sets.push([key, value]); return value; },
    clock: () => {},
    doc: async () => null,
    openSettings: async () => ({ setPosition() {} }),
    track: (a) => { tracked.push(a); return a; },
    borrow: (f) => { borrowed.push(f); },
  };
  return { over, ctx, direct, previews, sets, tracked, borrowed, plain };
}

const clicked = (did, re) => did.some(([n, sel]) => n === 'click' && re.test(sel));

test('its steps run on a fake hand and ctx with no direct writes', async () => {
  const w = world();
  const { hand, did } = fakeHand();
  await withGlobals(w.over, async () => {
    for (const step of SETUP_STEPS) await step.show(hand, w.ctx);
  });
  assert.equal(w.direct.length, 0, 'no step calls game.settings.set itself');
  assert.ok(w.previews.some((r) => r?.name === 'Ember shot'), 'the show step previews Ember shot');
  assert.ok(clicked(did, /\[data-action="page"\]\[data-page="setup"\]/), 'the Setup page is opened');
  assert.ok(clicked(did, /\[data-action="use-every-catalog"\]/));
  assert.ok(clicked(did, /\[data-action="restore-starters"\]/));
  assert.ok(clicked(did, /\[data-action="page"\]\[data-page="recipes"\]/), 'the added starters are shown');
  // (Every step runs here, the FXMaster and no-FXMaster versions both: Tokenshade twice in each.)
  assert.equal(did.filter(([n, sel]) => n === 'click' && /catalog-fx-toggle.*catalogTokenFx/.test(sel)).length, 4, 'Tokenshade filters off, then back');
  assert.equal(did.filter(([n, sel]) => n === 'click' && /catalog-fx-toggle.*catalogSceneFx/.test(sel)).length, 2, 'FXMaster off, then back');
  assert.equal(did.filter(([n, sel]) => n === 'click' && /\[data-action="automation"\]/.test(sel)).length, 2, 'own recipes off, then back');
});

test('a disabled button is pointed at, never clicked', async () => {
  const w = world({ disabled: (sel) => /use-every-catalog/.test(sel) });
  const { hand, did } = fakeHand();
  const step = SETUP_STEPS.find((s) => /every catalog/.test(s.say));
  await withGlobals(w.over, () => step.show(hand, w.ctx));
  assert.ok(!clicked(did, /use-every-catalog/), 'not clicked');
  assert.ok(did.some(([n]) => n === 'press'), 'pressed (pointed at)');
});

test('while reviewing a player, Add missing starter recipes is not clicked', async () => {
  // It would save the starters into that player's user flags.
  const instance = { id: 'animater-workspace', rendered: true, workspace: { render() {}, host: { reviewing: () => ({ userName: 'Bo' }) } } };
  const w = world({ instance });
  const { hand, did } = fakeHand();
  await withGlobals(w.over, async () => {
    for (const step of SETUP_STEPS) await step.show(hand, w.ctx);
  });
  assert.ok(!clicked(did, /restore-starters/), 'not clicked');
  assert.ok(!clicked(did, /data-page="recipes"/), 'no recipes page to show');
  assert.equal(w.borrowed.length, 1, 'the GM workspace is borrowed once');
  assert.ok(!w.tracked.includes(instance), 'and never tracked');
});

test('without JB2A the show step still runs', async () => {
  const w = world({ preview: async () => { throw new Error('no JB2A'); } });
  const { hand } = fakeHand();
  await withGlobals(w.over, async () => {
    for (const step of SETUP_STEPS) await step.show(hand, w.ctx);
  });
  assert.equal(w.direct.length, 0);
});

test('without JB2A the cast is a core-art stand-in, never a blank field', async () => {
  const w = world({ active: (id) => id === 'sequencer' || id === 'animater' });
  await withGlobals(w.over, () => SETUP_STEPS[0].show(fakeHand().hand, w.ctx));
  assert.equal(w.previews.length, 1);
  assert.ok(w.previews[0].stages.length > 0 && w.previews[0].stages.every((s) => s.assets.every((a) => !/^jb2a\./.test(a))), 'core art only');
});

test('without Sequencer the show says what turns it on, still points at the checks, and plays nothing', async () => {
  const w = world({ active: (id) => id !== 'sequencer' });
  const [show] = chapterSteps(chapterById('setup'), new Map(), w.ctx, null, { active: (id) => id !== 'sequencer', env: { isGM: true, modules: new Set() } });
  assert.match(show.say, /Sequencer; turn it on in Manage Modules/);
  const { hand, did } = fakeHand();
  await withGlobals(w.over, () => show.show(hand));
  assert.ok(did.some(([n]) => n === 'press'), 'the checks are pointed at');
  assert.equal(w.previews.length, 0, 'no cast');
});

// The runner's interruption (Next, Back or Stop during a pause).
class Interrupted extends Error {}
function interrupting(ms) {
  const { hand, did } = fakeHand();
  const pause = hand.pause;
  hand.pause = async (t) => { if (t === ms) throw new Interrupted(); return pause(t); };
  return { hand, did };
}
const fxStep = SETUP_STEPS.find((s) => /Tokenshade filters/.test(s.say));
const ownStep = SETUP_STEPS.find((s) => /Your own recipes/.test(s.say));

const SWITCHES = [[fxStep, 900, /catalogTokenFx/, 'catalogTokenFx'], [ownStep, 1200, /data-action="automation"/, 'automatic']];

test('cut by Next or Back between the two presses, the switch goes back through the layer, never by a click', async () => {
  for (const [step, ms, re, key] of SWITCHES) {
    const w = world();
    const { hand, did } = interrupting(ms);
    await withGlobals(w.over, () => assert.rejects(step.show(hand, w.ctx), Interrupted));
    assert.equal(did.filter(([n, sel]) => n === 'click' && re.test(sel)).length, 1, 'one press before the cut');
    assert.equal(w.plain.filter((sel) => re.test(sel)).length, 0, 'no plain click flips it back');
    assert.deepEqual(w.sets.at(-1), [key, true], 'the value it started from, through ctx.set');
    assert.equal(w.direct.length, 0, 'nothing reaches game.settings.set');
  }
});

test('stopped between the two presses after the layer is gone, nothing is written and nothing is clicked', async () => {
  // Stop: the session has ended by the time the finally runs, so ctx.set throws (tour-chapter's alive guard) and a
  // click on the GM's own workspace would save for real.
  for (const [step, ms, re] of SWITCHES) {
    const w = world();
    const { hand } = interrupting(ms);
    let touring = true;
    const set = w.ctx.set;
    w.ctx.set = async (...a) => { if (!touring) throw new Interrupted(); return set(...a); };
    hand.pause = ((pause) => async (t) => { if (t === ms) { touring = false; throw new Interrupted(); } return pause(t); })(hand.pause);
    await withGlobals(w.over, () => assert.rejects(step.show(hand, w.ctx), Interrupted));
    assert.equal(w.plain.filter((sel) => re.test(sel)).length, 0, 'no plain click');
    assert.equal(w.direct.length, 0, 'no game.settings.set');
  }
});

test('stopped after a press that only pointed, nothing is flipped back', async () => {
  const w = world({ disabled: (sel) => /automation/.test(sel) });
  const { hand, did } = interrupting(1200);
  await withGlobals(w.over, () => assert.rejects(ownStep.show(hand, w.ctx), Interrupted));
  assert.ok(!did.some(([n, sel]) => n === 'click' && /automation/.test(sel)));
  assert.equal(w.plain.length, 0);
});

test('when the Setup page never renders, the show step skips the aim and the preview', async () => {
  const w = world({ missing: (sel) => /data-setup="dependencies"|an-root/.test(sel) });
  const { hand } = fakeHand();
  await withGlobals(w.over, () => SETUP_STEPS[0].show(hand, w.ctx));
  assert.equal(w.previews.length, 0);
});

test('Add missing starter recipes waits for the Recipes page before going back to Setup', async () => {
  // A Recipes page that is slow to come: its New recipe button never shows here, so the wait runs its full length.
  const w = world({ missing: (sel) => /data-action="new"/.test(sel) });
  const { hand, did } = fakeHand();
  const step = SETUP_STEPS.find((s) => /starter recipes/.test(s.say));
  await withGlobals(w.over, () => step.show(hand, w.ctx));
  const rec = did.findIndex(([n, sel]) => n === 'click' && /data-page="recipes"/.test(sel));
  const back = did.findIndex(([n, sel], i) => i > rec && n === 'click' && /data-page="setup"/.test(sel));
  assert.ok(rec >= 0 && back > rec);
  assert.ok(did.slice(rec, back).filter(([n, ms]) => n === 'pause' && ms === 100).length >= 30, 'it waited for the Recipes page');
  assert.ok(did.slice(rec, back).some(([n, ms]) => n === 'pause' && ms === 1800));
});

test("the Setup page's dependency grid has its data hook", () => {
  const src = readFileSync(new URL('../../scripts/ui/workspace.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('class="an-setup-grid" data-setup="dependencies"'));
});

test('captions', () => {
  assertCaptions(SETUP_STEPS);
});

// The Setup page shows FXMaster's switch only while FXMaster is active, so only then does a caption name it.
test('FXMaster is named and switched only where FXMaster is active', () => {
  const shown = (mods) => SETUP_STEPS.filter((s) => !s.when || s.when({ modules: new Set(mods) }));
  const without = shown([]), withIt = shown(['fxmaster']);
  assert.ok(!without.some((s) => /FXMaster/.test(s.say)), 'no caption names it without it');
  assert.ok(without.some((s) => /Tokenshade filters can join/.test(s.say)));
  assert.equal(withIt.filter((s) => /Tokenshade/.test(s.say)).length, 1, 'one switch step either way');
  assert.ok(withIt.some((s) => /FXMaster scene effects/.test(s.say)));
});

// Seen live: the first cast played wherever the GM's camera was.
test('the show frames the two tokens before the cast', async () => {
  const w = world();
  const log = [];
  w.ctx.scene.id = 'practice';
  w.ctx.scene.tokens = w.ctx.scene.tokens.map((t, i) => ({ ...t, x: 1000 + 500 * i, y: 800, width: 1, height: 1 }));
  w.over.canvas = { ...w.over.canvas, scene: { id: 'practice' }, animatePan: async (t) => { log.push(['pan', t]); } };
  const preview = w.over.game.modules.get;
  w.over.game.modules.get = (id) => { const m = preview(id); return { ...m, api: { preview: async () => { log.push(['cast']); } } }; };
  const { hand } = fakeHand();
  await withGlobals(w.over, async () => { await SETUP_STEPS[0].show(hand, w.ctx); });
  const cast = log.findIndex(([k]) => k === 'cast');
  assert.ok(cast > 0 && log.slice(0, cast).some(([k]) => k === 'pan'), 'framed, then cast');
});
