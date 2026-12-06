import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { FINISHERS_STEPS, reuseFinisher } from '../../scripts/tours/chapter-finishers.mjs';
import { recipeSurface } from '../../scripts/tours/chapter-recipe-studio.mjs';
import { finisherSteps, practiceFinisher } from '../../scripts/ui/finisher-tour.mjs';
import { FINISHER_PRESET_GROUPS } from '../../scripts/ui/finisher-ui.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeHand, fakeWorkspace, assertCaptions, assertNoForbidden, withGlobals, HINTS } from '../helpers/tour-chapter-checks.mjs';

class FakePointer extends Event { constructor(type, { bubbles, cancelable, ...o } = {}) { super(type, { bubbles, cancelable }); Object.assign(this, o); } }

// A world for the chapter: every element is on screen unless `missing` says otherwise. The workspace object is `w`:
// the GM's own (open, with a draft of theirs) or one the tour opens from the Animater button.
function world({ gmWorkspace = false, missing = () => false, combater = false } = {}) {
  const w = Object.assign(fakeWorkspace(), {
    selected: null, studio: false, stageIndex: 0,
    isStudio() { return ['recipes', 'finishers'].includes(this.page) && !!this.studio; },
    recipe() { return this.drafts.get(this.selected) ?? null; },
  });
  if (gmWorkspace) {
    w.drafts.set('gm-1', { id: 'gm-1', name: 'My finisher', stages: [{ stageId: 'a', kind: 'impact' }] });
    w.dirty.add('gm-1');
    Object.assign(w, { page: 'flash', selected: 'gm-1', studio: false, selectedWeapon: 'dagger', weaponMode: 'melee' });
  }
  const elements = new Map();
  const el = (sel) => {
    if (!elements.has(sel)) elements.set(sel, {
      sel, dataset: /data-kf-canvas/.test(sel) ? { kfView: '-1 -3 8 6' } : /data-studio-tl/.test(sel) ? { tlTotal: '2000' } : {}, value: '', events: [],
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 10 }), scrollIntoView() {}, closest: () => null,
      querySelector: (inner) => el(`${sel} ${inner}`),
      dispatchEvent(e) { this.events.push(e.type); return true; }, click() { this.events.push('click'); },
    });
    return elements.get(sel);
  };
  const document = { querySelector: (sel) => (missing(sel) ? null : el(sel)), querySelectorAll: () => [], dispatchEvent: () => true };
  w.root = document;
  const instances = new Map([['animater-workspace', { id: 'animater-workspace', rendered: gmWorkspace, hasFrame: true, workspace: w }]]);
  const previews = [], tracked = [], borrowed = [], held = [], sets = [], direct = [];
  const order = [];
  const api = { preview: async (r) => { previews.push(r); }, loadCatalogs: async () => { order.push('loadCatalogs'); } };
  const game = {
    user: { id: 'gm1', isGM: true },
    system: { id: 'pf2e', documentTypes: { Actor: { npc: {} } } },
    settings: { get: () => true, settings: new Map(), set: async (...args) => { direct.push(args); return args.at(-1); } },
    modules: { get: (id) => (id === 'animater' ? { id, active: true, api } : id === 'pf2e-combater' ? { id, active: combater } : undefined) },
    keybindings: { actions: new Map() },
  };
  const scene = { id: 'practice', tokens: [{ name: 'Aria', object: { control() {} } }, { name: 'Brute', object: { setTarget() {} } }], createEmbeddedDocuments: async () => [] };
  const ctx = {
    scene,
    set: async (key, value) => { sets.push([key, value]); return value; },
    clock: () => {}, doc: async () => null, openSettings: async () => null,
    track: (a) => { tracked.push(a); return a; },
    borrow: (fn) => { borrowed.push(fn); },
    hold: (key, holder) => { held.push([key, holder]); },
  };
  const over = { foundry: { applications: { instances } }, canvas: { clientCoordinatesFromCanvas: (p) => p }, Hooks: { callAll() {} }, PointerEvent: FakePointer, ui: {}, game, document };
  return { w, game, document, ctx, over, el, elements, previews, tracked, borrowed, held, sets, direct, order };
}
// A hand whose clicks act as the workspace would: a preset opens a new draft, Save keeps it (in the layered recipes
// setting, here a list) and drops the draft.
function studioHand(x) {
  const { hand, did } = fakeHand();
  const { click } = hand;
  let n = 0;
  x.saved = [];
  // The studio's surface, with the ruler scrub recorded instead of played out in real time.
  Object.assign(hand, recipeSurface(hand), { scrubTo: async (ms) => { did.push(['scrubTo', ms]); } });
  hand.click = async (sel) => {
    await click(sel);
    x.order?.push(sel);
    if (/data-action="new-finisher"\]\[data-preset\]/.test(sel)) {
      const id = `preset-${++n}`;
      x.w.drafts.set(id, { id, name: 'Launch', finisher: {}, stages: [] });
      x.w.dirty.add(id);
      Object.assign(x.w, { selected: id, studio: true, page: 'finishers' });
    }
    if (/data-action="save"\]$/.test(sel) && x.w.selected !== 'tour-practice') {
      x.saved.push(x.w.selected);
      x.w.drafts.delete(x.w.selected);
      x.w.dirty.delete(x.w.selected);
    }
    if (/data-action="select-weapon"\]$/.test(sel)) x.w.selectedWeapon = 'longsword';
    const page = /data-action="page"\]\[data-page="(\w+)"\]/.exec(sel)?.[1];
    if (page) { if (x.w.page === page && x.w.studio) x.w.studio = false; else x.w.page = page; }
  };
  return { hand, did };
}
async function runSteps(x, steps = FINISHERS_STEPS, times = 2) {
  const { hand, did } = studioHand(x);
  await withGlobals(x.over, async () => { for (const step of steps) for (let i = 0; i < times; i++) await step.show(hand, x.ctx); });
  return did;
}
const clicks = (did, re) => did.filter(([n, s]) => n === 'click' && re.test(s));
const chose = (did, re) => did.filter(([n, s]) => n === 'choose' && re.test(s)).map(([, , v]) => v);

test('finishers is a written chapter: a show step, both Show me tours, then the page', () => {
  const chapter = chapterById('finishers');
  assert.equal(chapter.steps, FINISHERS_STEPS);
  assert.deepEqual([...chapter.claims.surfaces], ['workspace.finishers']);
  assert.equal(FINISHERS_STEPS[0].kind, 'show');
  assert.ok(FINISHERS_STEPS.slice(1).every((s) => s.kind === 'setup'));
  assert.equal(FINISHERS_STEPS.length, 1 + 8 + 5 + 5);
  assert.ok(Object.isFrozen(FINISHERS_STEPS) && FINISHERS_STEPS.every(Object.isFrozen));
});

test('finishers reuses both Show me tours without intro or outro', () => {
  for (const t of ['flying', 'shattering']) {
    assert.deepEqual(reuseFinisher(t).map((s) => s.say), finisherSteps(t).slice(1, -1).map((s) => s.say));
  }
  const reused = FINISHERS_STEPS.filter((s) => s.reused).map((s) => s.say);
  assert.deepEqual(reused, [...finisherSteps('flying').slice(1, -1), ...finisherSteps('shattering').slice(1, -1)].map((s) => s.say));
  assert.ok(!reused.some((say) => /Press <b>(Next|Finish)<\/b>/.test(say)), 'no step says Press Next or Finish');
});

test('reused steps carry the studio surface', async () => {
  for (const step of FINISHERS_STEPS.filter((s) => s.reused)) assert.equal(step.surface, recipeSurface);
  const x = world();
  const steps = chapterSteps(chapterById('finishers'), new Map(), x.ctx, null, { env: { isGM: true, systemId: 'pf2e', modules: new Set(), jb2a: false, sequencer: false }, active: () => true });
  assert.equal(steps.length, FINISHERS_STEPS.length - 1, 'Available to is left out without PF2e Combater');
  // Made before the workspace is open (the engine makes a step's hand before its show runs).
  await withGlobals(x.over, () => {
    const surface = steps[1].surface(fakeHand().hand);
    for (const key of ['openSettings', 'closeSettings', 'pathPoint', 'dragKeyframe', 'pointAt', 'scrubTo', 'find']) assert.equal(typeof surface[key], 'function', key);
  });
  const withCombater = chapterSteps(chapterById('finishers'), new Map(), x.ctx, null, { env: { isGM: true, systemId: 'pf2e', modules: new Set(['pf2e-combater']), jb2a: false, sequencer: false }, active: () => true });
  assert.equal(withCombater.length, FINISHERS_STEPS.length);
  const dnd = chapterSteps(chapterById('finishers'), new Map(), x.ctx, null, { env: { isGM: true, systemId: 'dnd5e', modules: new Set(), jb2a: false, sequencer: false }, active: () => true });
  assert.equal(dnd.length, FINISHERS_STEPS.length - 2, 'the catalog dropdown is PF2e only');
});

test('without JB2A the finishers on the map play with core art, never a blank field', async () => {
  const x = world();
  await withGlobals(x.over, () => FINISHERS_STEPS[0].show(fakeHand().hand, x.ctx));
  const played = x.previews.filter((r) => /^Practice: /.test(r.name));
  assert.equal(played.length, 2);
  assert.ok(played.every((r) => r.stages.every((s) => s.assets.every((a) => !/^jb2a\./.test(a)))), 'core art only');
});

test('runs on fakes, writes only through ctx', async () => {
  const x = world();
  const did = await runSteps(x);
  assert.equal(x.direct.length, 0, 'no step calls game.settings.set itself');
  assert.equal(x.sets.length, 0);
  assert.ok(x.tracked.some((a) => a?.id === 'animater-workspace'), 'a workspace the tour opened closes with it');
  assert.ok(x.previews.some((r) => r.name === 'Practice: Thunder shove') && x.previews.some((r) => r.name === 'Practice: Shattered'), 'both finishers play on the map first');
  const holds = x.held.filter(([key]) => key === 'studio');
  assert.ok(holds.length >= 2, 'the practice draft is held for Back and Replay');
  assert.ok(!x.w.dirty.has('tour-practice'), 'never marked unsaved');
  // The page.
  assert.deepEqual(chose(did, /select\[data-finisher-default\]$/), ['by-damage-type', '', 'by-damage-type', ''], 'the default set, then back (twice: Replay)');
  assert.deepEqual(chose(did, /select\[data-finisher-default-ending\]$/), ['vanish', '', 'vanish', '']);
  for (const name of Object.keys(FINISHER_PRESET_GROUPS)) assert.ok(did.some(([n, s]) => n === 'moveTo') && x.elements.has(`#animater-workspace [data-preset-group="${name}"]`), name);
  assert.ok(chose(did, /select\[data-field="finisher\.success"\]/).includes('critical'));
  assert.ok(chose(did, /input\[data-field="finisher\.knockback"\]/).includes('2'));
  assert.ok(chose(did, /select\[data-field="finisher\.ending"\]/).includes('body'));
  assert.ok(did.some(([n, s, v]) => n === 'type' && /input\[data-finisher-add\]/.test(s) && v === 'Longsword'));
  // Step 5's preset draft goes again; step 8's is saved and linked, then unlinked.
  assert.deepEqual([...x.w.drafts.keys()], ['tour-practice'], 'no preset draft is left behind');
  assert.equal(x.saved.length, 2, 'one preset saved per run');
  assert.deepEqual(chose(did, /select\[data-finisher-link\]/), [x.saved[0], '', x.saved[1], '']);
  assert.ok(clicks(did, /data-action="select-weapon"\]$/).length >= 1);
  assertNoForbidden(did);
});

test("the GM's studio and weapon come back after the chapter", async () => {
  const x = world({ gmWorkspace: true });
  await runSteps(x);
  assert.ok(!x.tracked.some((a) => a?.id === 'animater-workspace'), "the GM's workspace is never tracked");
  await withGlobals(x.over, () => { for (const redraw of x.borrowed) redraw(); });
  assert.equal(x.w.page, 'flash');
  assert.equal(x.w.selected, 'gm-1');
  assert.deepEqual([...x.w.drafts.keys()], ['gm-1']);
  assert.equal(x.w.selectedWeapon, 'dagger', 'the weapon the GM had selected');
});

test('Back restores the practice draft', async () => {
  const x = world();
  const { hand } = studioHand(x);
  const { type } = hand;
  // Typing a stage name edits the practice draft, as the studio would.
  hand.type = async (sel, v) => { await type(sel, v); if (/data-field="label"/.test(sel)) x.w.recipe().stages[x.w.stageIndex].label = v; };
  const flying = FINISHERS_STEPS.filter((s) => s.reused).slice(0, 8);
  await withGlobals(x.over, async () => {
    await flying[0].show(hand, x.ctx);
    assert.equal(x.w.selected, 'tour-practice');
    assert.equal(x.w.page, 'finishers');
    const [, holder] = x.held.findLast(([key]) => key === 'studio');
    const before = holder.snapshot();
    await flying[1].show(hand, x.ctx);
    assert.equal(x.w.recipe().stages[0].label, 'hit', 'the step named the stage');
    Object.assign(x.w, { page: 'recipes', studio: false });
    holder.restore(before);
    assert.equal(x.w.recipe().stages[0].label, '', 'Back puts the draft back as it was');
    assert.deepEqual([x.w.page, x.w.studio, x.w.selected], ['finishers', true, 'tour-practice'], 'on the Finishers page');
    // The steps after it keep building on the same draft: no fresh one.
    const draft = x.w.recipe();
    await flying[2].show(hand, x.ctx);
    assert.equal(x.w.recipe(), draft);
  });
});

test('the first step of each Show me tour starts a fresh practice finisher', async () => {
  const x = world();
  const reused = FINISHERS_STEPS.filter((s) => s.reused);
  await runSteps(x, reused.slice(0, 2), 1);
  assert.equal(x.w.recipe().name, practiceFinisher('flying').name);
  await runSteps(x, reused.slice(8, 9), 1);
  assert.equal(x.w.recipe().name, practiceFinisher('shattering').name);
});

test("the studio's play left running by the last Show me step stops when the page steps begin", async () => {
  const x = world();
  let stopped = 0;
  x.w.stopEditorPreview = () => { stopped++; };
  x.w.studioPlaying = true;
  await runSteps(x, FINISHERS_STEPS.filter((s) => !s.reused).slice(1, 2), 1);
  assert.equal(stopped, 1);
  assert.equal(x.w.studioPlaying, false);
});

test('the catalog step loads the catalogs once, before the save and the weapons page', async () => {
  const x = world();
  const link = FINISHERS_STEPS.at(-1);
  assert.match(link.say, /^A catalog entry/);
  await runSteps(x, [link], 2);
  assert.equal(x.order.filter((o) => o === 'loadCatalogs').length, 1, 'once a play');
  const at = (re) => x.order.findIndex((o) => re.test(o));
  assert.equal(x.order[0], 'loadCatalogs');
  assert.ok(at(/data-action="save"\]$/) > 0 && at(/data-page="weapons"\]/) > at(/data-action="save"\]$/), 'loaded before the save, saved before the weapons page');
});

test('a Back across the tours with the window moved keeps each tour its own draft', async () => {
  const x = world();
  const reused = FINISHERS_STEPS.filter((s) => s.reused);
  // Flying built up to its last step, held there; then shattering entered.
  await runSteps(x, reused.slice(0, 7), 1);
  x.w.recipe().stages[0].label = 'built';
  const [, holder] = x.held.findLast(([key]) => key === 'studio');
  const beforeLast = holder.snapshot();
  await runSteps(x, [reused[7], reused[8]], 1);
  assert.equal(x.w.recipe().name, practiceFinisher('shattering').name);
  // Back to flying's last step puts its draft back; the GM moves the window before it plays again.
  holder.restore(beforeLast);
  Object.assign(x.w, { page: 'recipes', studio: false });
  await runSteps(x, [reused[7]], 1);
  assert.equal(x.w.recipe().name, practiceFinisher('flying').name);
  assert.equal(x.w.recipe().stages[0].label, 'built', 'the flying draft as Back left it, not a fresh one');
  // A shattering step finding the flying draft starts its own.
  Object.assign(x.w, { page: 'recipes', studio: false });
  await runSteps(x, [reused[9]], 1);
  assert.equal(x.w.recipe().name, practiceFinisher('shattering').name);
});

test('a Back into the page steps with no Show me step played yet opens the shattering practice', async () => {
  const x = world();
  const settings = FINISHERS_STEPS.find((s) => /^In its settings/.test(s.say));
  const did = await runSteps(x, [settings], 1);
  assert.equal(x.w.selected, 'tour-practice');
  assert.equal(x.w.page, 'finishers');
  assert.equal(x.w.recipe().name, practiceFinisher('shattering').name);
  assert.ok(chose(did, /select\[data-field="finisher\.ending"\]/).length === 1);
});

test('a missing workspace ends the steps quietly', async () => {
  const x = world({ missing: (sel) => /#animater-workspace/.test(sel) });
  const did = await runSteps(x);
  assert.equal(x.direct.length, 0);
  assert.ok(!did.some(([n, sel]) => ['click', 'choose', 'type'].includes(n) && typeof sel === 'string' && /#animater-workspace .*data-(field|finisher|preset)/.test(sel)));
});

test('captions', () => {
  assertCaptions(FINISHERS_STEPS.filter((s) => !s.reused));
  for (const step of FINISHERS_STEPS.filter((s) => s.reused)) {
    const plain = step.say.replace(/<[^>]+>/g, '').toLowerCase();
    for (const hint of HINTS) assert.ok(!plain.includes(hint), `"${plain}" repeats a hint`);
  }
});

test('markup hooks for the chapter live in finisher-ui', () => {
  const src = readFileSync(new URL('../../scripts/ui/finisher-ui.mjs', import.meta.url), 'utf8');
  assert.ok(/data-preset-group="\$\{esc\(name\)\}"/.test(src), 'each preset group says its name');
  assert.ok(/class="an-finisher-players" data-finisher-players/.test(src), 'Available to has its hook');
  // The fields the chapter relies on stay named so.
  const ws = readFileSync(new URL('../../scripts/ui/workspace.mjs', import.meta.url), 'utf8');
  for (const name of ['selectedWeapon', 'weaponMode']) assert.ok(new RegExp(`\\bthis\\.${name}\\b`).test(ws), name);
});

test('without JB2A the Show me steps enter the practice finisher with core art, its name kept (never a Missing asset box)', async () => {
  const x = world();
  const jb2a = (r) => r.stages.some((s) => (s.assets ?? []).some((a) => /^jb2a\.|modules\/jb2a/i.test(a)));
  assert.ok(jb2a(practiceFinisher('flying')), 'the practice finisher itself uses JB2A art');
  const reused = FINISHERS_STEPS.filter((s) => s.reused);
  await runSteps(x, reused.slice(0, 1), 1);
  const draft = x.w.drafts.get('tour-practice');
  assert.equal(draft.name, practiceFinisher('flying').name, 'still known as the flying tour\'s draft');
  assert.ok(!jb2a(draft), 'core art in the studio');
});

test('the show frames Aria and Brute before the finishers play on them', async () => {
  const x = world();
  const pans = [];
  x.over.canvas = { ...x.over.canvas, scene: x.ctx.scene, animatePan: async (o) => { pans.push(o); } };
  await withGlobals(x.over, () => FINISHERS_STEPS[0].show(fakeHand().hand, x.ctx));
  assert.equal(pans.length, 1, 'framed once, before the previews');
  assert.ok(Math.abs(pans[0].x - 1550) < 1 && Math.abs(pans[0].y - 850) < 1, 'on Aria, Brute and where he is flung');
  assert.ok(x.previews.length === 2);
});
