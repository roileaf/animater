import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { SETUP_STEPS } from '../../scripts/tours/chapter-setup.mjs';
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
function world({ disabled = () => false, instance, preview } = {}) {
  const direct = [], previews = [], sets = [], tracked = [], borrowed = [];
  const token = (name) => ({ name, object: { center: { x: 100, y: 100 }, control() {}, setTarget() {} } });
  const instances = new Map();
  if (instance) instances.set('animater-workspace', instance);
  const over = {
    game: {
      user: { id: 'gm1', isGM: true },
      settings: { get: () => true, set: async (...args) => { direct.push(args); } },
      modules: { get: () => ({ api: { preview: preview ?? (async (r) => { previews.push(r); }) } }) },
      keybindings: { actions: new Map() },
    },
    document: {
      querySelector: (sel) => ({ disabled: disabled(sel) }),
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
  return { over, ctx, direct, previews, sets, tracked, borrowed };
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
  assert.equal(did.filter(([n, sel]) => n === 'click' && /catalog-fx-toggle.*catalogTokenFx/.test(sel)).length, 2, 'Tokenshade filters off, then back');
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

test("the Setup page's dependency grid has its data hook", () => {
  const src = readFileSync(new URL('../../scripts/ui/workspace.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('class="an-setup-grid" data-setup="dependencies"'));
});

test('captions', () => {
  assertCaptions(SETUP_STEPS);
});
