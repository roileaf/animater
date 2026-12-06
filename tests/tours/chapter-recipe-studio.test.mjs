import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { RECIPE_STUDIO_STEPS, PRACTICE, recipeSurface } from '../../scripts/tours/chapter-recipe-studio.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { decodeShareCodes } from '../../scripts/core/recipe-share.mjs';
import { fakeHand, fakeWorkspace, assertCaptions, assertNoForbidden, withGlobals, runAll } from '../helpers/tour-chapter-checks.mjs';

class FakePointer extends Event { constructor(type, { bubbles, cancelable, ...o } = {}) { super(type, { bubbles, cancelable }); Object.assign(this, o); } }

// A world for the chapter: every element is on screen unless `missing` says otherwise. The workspace object is
// `w`: the GM's own (open, with a draft of theirs) or one the tour opens from the Animater button.
function world({ gmWorkspace = false, missing = () => false } = {}) {
  const w = Object.assign(fakeWorkspace(), {
    selected: null, studio: false, stageIndex: 0,
    isStudio() { return ['recipes', 'finishers'].includes(this.page) && !!this.studio; },
    recipe() { return this.drafts.get(this.selected) ?? null; },
  });
  const practiceDirty = [];
  const render = w.render;
  w.render = function () { if (this.dirty.has('tour-practice')) practiceDirty.push(this.page); return render.call(this); };
  if (gmWorkspace) {
    w.drafts.set('gm-1', { id: 'gm-1', name: 'My fireball', stages: [{ stageId: 'a', kind: 'impact' }] });
    w.dirty.add('gm-1');
    Object.assign(w, { page: 'flash', selected: 'gm-1', studio: false, inspectorTab: 'time', studioMuted: new Set(['sound']) });
  }
  const elements = new Map();
  const el = (sel) => {
    if (!elements.has(sel)) elements.set(sel, {
      sel, dataset: /data-kf-canvas/.test(sel) ? { kfView: '-1 -3 8 6' } : {}, value: '', events: [], sent: [], removed: false,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 10 }), scrollIntoView() {}, closest: () => null,
      querySelector: (inner) => el(`${sel} ${inner}`),
      dispatchEvent(e) { this.events.push(e.type); this.sent.push(e); return true; }, click() { this.events.push('click'); }, remove() { this.removed = true; },
    });
    return elements.get(sel);
  };
  const document = { querySelector: (sel) => (missing(sel) ? null : el(sel)), querySelectorAll: () => [], dispatchEvent: () => true };
  w.root = document;
  const instances = new Map([['animater-workspace', { id: 'animater-workspace', rendered: gmWorkspace, hasFrame: true, workspace: w }]]);
  const previews = [], tracked = [], borrowed = [], held = [], sets = [];
  const api = { preview: async (r) => { previews.push(r); } };
  const game = {
    user: { id: 'gm1', isGM: true },
    system: { id: 'pf2e', documentTypes: { Actor: { npc: {} } } },
    settings: { get: () => true, settings: new Map() },
    modules: { get: (id) => (id === 'animater' ? { id, active: true, api } : undefined) },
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
  const over = { foundry: { applications: { instances } }, canvas: { clientCoordinatesFromCanvas: (p) => p }, Hooks: { callAll() {} }, PointerEvent: FakePointer, ui: {} };
  return { w, game, document, ctx, over, el, elements, previews, tracked, borrowed, held, sets, practiceDirty };
}
const run = (x) => withGlobals(x.over, () => runAll(RECIPE_STUDIO_STEPS, { game: x.game, ctx: x.ctx, document: x.document }));
const clicks = (did, re) => did.filter(([n, s]) => n === 'click' && re.test(s));

test('recipe-studio has show then setup steps and no option steps', () => {
  const chapter = chapterById('recipe-studio');
  assert.equal(chapter.steps, RECIPE_STUDIO_STEPS);
  assert.deepEqual([...chapter.claims.surfaces], ['workspace.recipes']);
  const kinds = RECIPE_STUDIO_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.deepEqual(kinds.slice(1), Array(kinds.length - 1).fill('setup'));
  assert.equal(kinds.length, 20, 'one show and nineteen setup steps: ten in part A, nine in part B');
  for (const step of RECIPE_STUDIO_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(RECIPE_STUDIO_STEPS) && RECIPE_STUDIO_STEPS.every(Object.isFrozen));
});

test('the practice recipe: an ember bolt of three stages, played one after the other', () => {
  assert.ok(Object.isFrozen(PRACTICE));
  assert.equal(PRACTICE.id, 'tour-practice');
  assert.equal(PRACTICE.name, 'Practice: ember bolt');
  assert.equal(PRACTICE.trigger, 'manual');
  assert.deepEqual(PRACTICE.stages.map((s) => [s.kind, s.assets[0], s.duration]), [
    ['cast', 'icons/svg/fire.svg', 600], ['projectile', 'icons/svg/fire.svg', 700], ['impact', 'icons/svg/explosion.svg', 900],
  ]);
});

test('its steps run on a fake workspace and only write through ctx', async () => {
  const x = world();
  const { did, direct } = await run(x);
  assert.equal(direct.length, 0, 'no step calls game.settings.set itself');
  assert.equal(x.sets.length, 0, 'nothing in part A is a setting');
  assert.ok(x.w.drafts.has('tour-practice'), 'the practice draft is the one in the studio');
  assert.deepEqual([...x.w.drafts.keys()], ['tour-practice']);
  assert.notEqual(x.w.drafts.get('tour-practice'), PRACTICE, 'the studio edits a copy, never the frozen practice recipe');
  assert.equal(x.practiceDirty.length, 0, 'the practice draft is never marked unsaved');
  assert.ok(!x.w.dirty.has('tour-practice'));
  assert.ok(x.tracked.some((a) => a?.id === 'animater-workspace'), 'a workspace the tour opened closes with it');
  assert.ok(x.held.some(([key]) => key === 'studio'), 'the practice draft is held for Back and Replay');
  assert.ok(x.previews.some((r) => r.id === 'tour-practice'), 'the practice plays on the map first');
  // What each step does.
  assert.ok(clicks(did, /\[data-action="studio-play"\]/).length >= 1, 'the monitor plays');
  assert.ok(clicks(did, /\[data-modal="new"\] \[data-action="new-cancel"\]/).length >= 1, 'the chooser is closed, never used');
  assert.ok(!clicks(did, /new-action|new-lasting|new-template/).length, 'the chooser\'s kinds are only pointed at');
  const typed = did.find(([n, s]) => n === 'paste' || (n === 'type' && /data-import/.test(s)));
  assert.ok(!typed, 'the share code is pasted, not typed');
  const box = x.el('#animater-workspace [data-modal="import"] textarea[data-import]');
  assert.equal(decodeShareCodes(box.value)[0].recipes[0].id, 'tour-practice', 'the share code is the practice recipe');
  assert.ok(box.events.includes('input'));
  assert.ok(clicks(did, /review-import/).length >= 1 && clicks(did, /cancel-import/).length >= 1, 'reviewed, then cancelled');
  assert.ok(!clicks(did, /confirm-import/).length, 'never imported');
  assert.equal(clicks(did, /data-action="studio-mute"\]\[data-st-track="target"\]/).length, 4, 'muted and unmuted, twice over (Replay)');
  assert.equal(clicks(did, /data-action="studio-solo"\]\[data-st-track="flight"\]/).length, 4);
  const drags = did.filter(([n]) => n === 'drag');
  assert.ok(drags.some(([, el, to, , o]) => /data-tl-bar="2"/.test(el.sel) && to.x === 110 && o.cancel === 'pointercancel' && o.receiver === el), 'bar 2 moves 60 px right, heard on the bar');
  assert.ok(drags.some(([, el, to, , o]) => /data-tl-resize="2"/.test(el.sel) && to.x === 90 && /data-tl-bar="2"/.test(o.receiver.sel)), 'its edge trims 40 px right');
  assert.ok(x.el('#animater-workspace [data-tl-bar="1"]').events.includes('contextmenu'), 'the clip menu opens on a right-click');
  assert.ok(clicks(did, /\[data-menu="clip"\] \[data-action="studio-dup-stage"\]\[data-index="1"\]/).length >= 1);
  assert.ok(clicks(did, /\[data-menu="clip"\] \[data-action="studio-del-stage"\]\[data-index="2"\]/).length >= 1);
  assert.ok(clicks(did, /studio-add"\]\[data-st-track="sound"\]/).length >= 1 && clicks(did, /studio-add"\]\[data-st-track="fx"\]/).length >= 1);
  const chose = (re) => did.filter(([n, s]) => n === 'choose' && re.test(s)).map(([, , v]) => v);
  assert.deepEqual(chose(/data-field="kind"/).slice(0, 2), ['aura', 'impact']);
  assert.ok(clicks(did, /\[data-variant-add="inspector"\]/).length >= 1 && clicks(did, /variant-leave/).length >= 1);
  assert.ok(clicks(did, /data-action="variant-pick"\]\[data-variant-pick="0"\]/).length >= 1, 'the first variant is picked again');
  assert.ok(did.some(([n, s, v]) => n === 'type' && /data-field="label"/.test(s) && v === 'burst'));
  assert.deepEqual([chose(/data-field="duration"/)[0], chose(/data-field="scale"/)[0], chose(/data-field="fadeIn"/)[0]], ['1.4', '150', '0.2'], 'in the fields\' own units: seconds and percent');
  for (const tab of ['look', 'motion', 'place', 'time']) assert.ok(clicks(did, new RegExp(`inspector-tab"\\]\\[data-tab="${tab}"`)).length >= 1, tab);
  assertNoForbidden(did);
});

test('it never clicks export, share, macro or Play at table', async () => {
  for (const gmWorkspace of [false, true]) {
    const x = world({ gmWorkspace });
    const { did } = await run(x);
    assertNoForbidden(did);
    assert.ok(!clicks(did, /\[data-action="(export|play)"\]|recipe-menu-|studio-share|studio-tether-canvas/).length);
  }
});

test("the GM's draft comes back after the chapter", async () => {
  const x = world({ gmWorkspace: true });
  await run(x);
  assert.ok(!x.tracked.some((a) => a?.id === 'animater-workspace'), "the GM's workspace is never tracked");
  assert.equal(x.w.selected, 'tour-practice', 'the studio showed the practice draft');
  // The tour's end: each redraw in the order it was handed over.
  await withGlobals(x.over, () => { for (const redraw of x.borrowed) redraw(); });
  assert.equal(x.w.page, 'flash');
  assert.equal(x.w.selected, 'gm-1');
  assert.equal(x.w.studio, false);
  assert.deepEqual([...x.w.drafts.keys()], ['gm-1']);
  assert.deepEqual([...x.w.dirty], ['gm-1']);
  assert.equal(x.w.inspectorTab, 'time', 'the inspector tab the GM had');
  assert.deepEqual([...x.w.studioMuted], ['sound'], 'the tracks the GM had muted');
});

test('a missing workspace ends the steps quietly', async () => {
  const x = world({ missing: (sel) => /#animater-workspace/.test(sel) });
  const { did, direct } = await run(x);
  assert.equal(direct.length, 0);
  assert.ok(!did.some(([n, sel]) => ['click', 'choose', 'type', 'drag'].includes(n) && typeof sel === 'string' && /#animater-workspace .*data-(action|field|tl)/.test(sel)), 'nothing clicked inside a workspace that is not there');
});

test('steps have a surface', () => {
  for (const step of RECIPE_STUDIO_STEPS) assert.equal(step.surface, recipeSurface);
  const x = world();
  const steps = chapterSteps(chapterById('recipe-studio'), new Map(), x.ctx, null, { env: { isGM: true, systemId: 'pf2e', modules: new Set(), jb2a: false, sequencer: false }, active: () => true });
  assert.equal(steps.length, RECIPE_STUDIO_STEPS.length, 'every step plays without JB2A or Sequencer');
  for (const step of steps) assert.equal(typeof step.surface, 'function');
});

test('its surface finds a stage field behind the inspector tabs, and a recipe field in the settings', async () => {
  const x = world();
  const shown = new Set();
  x.document.querySelector = (sel) => {
    if (/data-field="opacity"/.test(sel)) return shown.has('look') ? x.el(sel) : null;
    if (/data-field="trigger"/.test(sel) || /\[data-st-settings\]$/.test(sel)) return shown.has('settings') ? x.el(sel) : null;
    return x.el(sel);
  };
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    const { hand, did } = fakeHand();
    hand.click = async (sel) => { did.push(['click', sel]); if (/data-tab="look"/.test(sel)) shown.add('look'); if (/data-st-settings-open/.test(sel)) shown.add('settings'); };
    const surface = recipeSurface(hand, x.ctx);
    assert.ok(await surface.find('#animater-workspace [data-field="opacity"][data-index="0"]'));
    assert.ok(did.some(([, s]) => /inspector-tab"\]\[data-tab="look"\]/.test(s)), 'the Look tab is opened');
    assert.ok(!did.some(([, s]) => /data-tab="motion"/.test(s)), 'and no tab after it');
    assert.ok(await surface.find('#animater-workspace select[data-field="trigger"]'));
    assert.ok(did.some(([, s]) => /button\[data-st-settings-open\]/.test(s)), 'Recipe settings opens first');
  });
});

// ---- Back, Replay and Stop cut a step short: Interrupted out of a pause, and every later hand call throws too.
class Interrupted extends Error {}
const bySay = (re) => RECIPE_STUDIO_STEPS.find((s) => re.test(s.say ?? ''));
async function cut(x, step, ms, onClick = () => {}) {
  const { hand, did } = fakeHand();
  let dead = false;
  const guard = (fn) => async (...args) => { if (dead) throw new Interrupted(); return fn(...args); };
  const { pause, click } = hand;
  hand.pause = guard(async (n) => { await pause(n); if (n === ms) { dead = true; throw new Interrupted(); } });
  hand.click = guard(async (sel) => { await click(sel); onClick(sel); });
  for (const k of ['moveTo', 'press', 'choose', 'type', 'drag']) hand[k] = guard(hand[k]);
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => assert.rejects(step.show(hand, x.ctx), Interrupted));
  return did;
}

test('a cut-short mute or solo puts the tracks back as they were', async () => {
  const x = world({ gmWorkspace: true });
  const toggle = (sel) => {
    const m = /studio-(mute|solo)"\]\[data-st-track="(\w+)"/.exec(sel);
    if (!m) return;
    const key = m[1] === 'mute' ? 'studioMuted' : 'studioSolo';
    x.w[key] ??= new Set();
    if (x.w[key].has(m[2])) x.w[key].delete(m[2]); else x.w[key].add(m[2]);
  };
  await cut(x, bySay(/^Eight tracks/), 900, toggle);
  assert.deepEqual([...x.w.studioMuted], ['sound'], 'target is not left muted');
  assert.equal(x.w.studioSolo?.size ?? 0, 0);
});

test('a cut-short chooser, import or clip menu is closed', async () => {
  const x = world();
  await cut(x, bySay(/^New starts/), 700, (sel) => { if (/data-action="new"\]/.test(sel)) x.w.newChooser = true; });
  assert.equal(x.w.newChooser, false, 'the chooser is closed again');
  await cut(x, bySay(/^Import takes/), 1800, (sel) => { if (/data-action="import"\]/.test(sel)) x.w.pendingImport = []; });
  assert.equal(x.w.pendingImport, null, 'the import dialog is closed again');
  await cut(x, bySay(/^Right-click a clip/), 700);
  assert.ok(x.el('#animater-workspace [data-menu="clip"]').removed, 'the open clip menu goes');
});

test('captions', () => {
  assertCaptions(RECIPE_STUDIO_STEPS);
});

// ---- part B
test('part B covers motion, path, fragments, settings and playback', async () => {
  const x = world();
  const { did, direct } = await run(x);
  assert.equal(direct.length, 0);
  assert.equal(x.sets.length, 0, 'nothing in part B is a setting either');
  const chose = (re) => did.filter(([n, s]) => n === 'choose' && re.test(s)).map(([, , v]) => v);
  assert.ok(clicks(did, /studio-add"\]\[data-st-track="motion"\]/).length >= 1, 'a motion stage is added');
  const motions = chose(/\[data-inspector\] select\[data-field="motion"\]/);
  for (const m of ['leap', 'spin', 'push', 'path', 'fragments']) assert.ok(motions.includes(m), m);
  assert.ok(chose(/data-field="squares"/).includes('2'), 'Push moves 2 squares');
  assert.ok(clicks(did, /\[data-action="kf-preset"\]\[data-preset="hop"\]/).length >= 1, 'the hop shape');
  assert.ok(did.some(([n, el, , , o]) => n === 'drag' && /data-kf-dot="1"/.test(el?.sel ?? '') && o?.cancel === 'pointercancel'), 'keyframe 1 is dragged');
  assert.deepEqual(chose(/data-field="pattern"/).slice(0, 1), ['topBottom'], 'the second pattern');
  assert.ok(chose(/data-field="behavior"/).includes('implode') && chose(/data-field="tint"/).includes('frozen'));
  assert.ok(chose(/data-field="pieces"/).includes('7'));
  assert.deepEqual(chose(/data-fragments-scrub/).slice(0, 3), ['0', '0.5', '1'], 'the preview scrubbed from 0 to 1');
  assert.ok(clicks(did, /\[data-menu="clip"\] \[data-action="studio-del-stage"\]/).length >= 1, 'the motion stage goes again');
  assert.ok(chose(/data-field="trigger"/).includes('use'), 'the second trigger');
  assert.deepEqual(chose(/select\[data-field="teleport"\]/).slice(0, 2), ['source', 'none'], 'teleport on, then off again');
  assert.ok(chose(/data-field="teleportRange"/).includes('30'));
  assert.ok(chose(/data-field="teleportStyle"/).length >= 1);
  assert.ok(x.el('#animater-workspace .an-card[data-action="select"][data-id="tour-practice"]').events.includes('contextmenu'), 'the card menu opens on a right-click');
  assert.ok(x.el('#animater-workspace [data-menu="recipe"]').removed, 'and goes again');
  assert.ok(clicks(did, /\[data-action="preview"\]/).length >= 1, 'Local preview plays');
  assertNoForbidden(did);
});

test('Back restores the practice draft', async () => {
  const x = world();
  const motionAt = () => x.w.recipe().stages.findIndex((s) => s.kind === 'motion');
  // A hand whose clicks and chooses edit the draft the way the studio would.
  const { hand, did } = fakeHand();
  const { click, choose } = hand;
  hand.click = async (sel) => {
    await click(sel);
    if (/studio-add"\]\[data-st-track="motion"\]/.test(sel)) { const r = x.w.recipe(); r.stages.push({ stageId: `m${r.stages.length}`, kind: 'motion', motion: 'lunge' }); x.w.stageIndex = r.stages.length - 1; }
  };
  hand.choose = async (sel, v) => {
    await choose(sel, v);
    if (/select\[data-field="motion"\]/.test(sel)) x.w.recipe().stages[x.w.stageIndex].motion = v;
  };
  const path = bySay(/^A keyframed path/);
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    await bySay(/^Eight tracks/).show(hand, x.ctx);
    const [, holder] = x.held.findLast(([key]) => key === 'studio');
    const before = holder.snapshot();
    await path.show(hand, x.ctx);
    assert.equal(x.w.recipe().stages[motionAt()]?.motion, 'path', 'the step made a path stage');
    holder.restore(before);
    assert.equal(motionAt(), -1, 'Back puts the draft back with no motion stage');
    assert.equal(x.w.recipe().stages.length, PRACTICE.stages.length);
    await path.show(hand, x.ctx);
    assert.equal(x.w.recipe().stages.filter((s) => s.kind === 'motion').length, 1, 'shown again: one motion stage, never two');
  });
  assertNoForbidden(did);
});

test('the Esc for the menu does not bubble', async () => {
  const x = world();
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    const { hand } = fakeHand();
    await bySay(/^Right-click a recipe card/).show(hand, x.ctx);
  });
  const menu = x.el('#animater-workspace [data-menu="recipe"]');
  const esc = menu.sent.find((e) => e.type === 'keydown');
  assert.ok(esc, 'Escape is pressed on the menu');
  assert.equal(esc.key, 'Escape');
  assert.equal(esc.bubbles, false, 'never reaching window listeners in the bubble phase');
  assert.ok(menu.removed);
});

test('a cut-short preview is stopped', async () => {
  const x = world();
  const stop = x.el('#animater-workspace [data-action="stop"]');
  await cut(x, bySay(/^Local preview plays/), 100, (sel) => { if (/data-action="preview"\]/.test(sel)) x.w.busy = true; });
  assert.ok(stop.events.includes('click'), 'Stop my effects ends the preview it started');
});

test('Back after enterStudio lands on the Recipes page', async () => {
  const x = world();
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    const { hand } = fakeHand();
    await bySay(/^Eight tracks/).show(hand, x.ctx);
    const [, holder] = x.held.findLast(([key]) => key === 'studio');
    const snap = holder.snapshot();
    // The GM, or a later step, took the window elsewhere.
    Object.assign(x.w, { page: 'finishers', studio: false });
    holder.restore(snap);
  });
  assert.equal(x.w.page, 'recipes', "restoreStep takes enterStudio's page, never Finishers");
  assert.equal(x.w.studio, true);
  assert.equal(x.w.selected, 'tour-practice');
});

test('Local preview plays on the map with the workspace hidden, peeking back only for the press', async () => {
  const x = world({ gmWorkspace: true });
  const wsEl = { style: { visibility: '' }, contains: (el) => /#animater-workspace/.test(el?.sel ?? '') };
  x.over.foundry.applications.instances.get('animater-workspace').element = wsEl;
  const step = RECIPE_STUDIO_STEPS.find((s) => /Local preview plays it/.test(s.say));
  const { hand } = fakeHand();
  const seen = [];
  const { click, pause } = hand;
  hand.click = async (sel) => { if (/data-action="preview"\]$/.test(sel)) seen.push(['press', wsEl.style.visibility]); return click(sel); };
  hand.pause = async (n) => { if (seen.length === 1) seen.push(['play', wsEl.style.visibility]); return pause(n); };
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => step.show(hand, x.ctx));
  assert.deepEqual(seen, [['press', ''], ['play', 'hidden']], 'seen for the press, hidden while it plays');
  assert.equal(wsEl.style.visibility, '', 'back once it has played');
});

test('a step clears the notice a step before left in the workspace', async () => {
  const x = world();
  const { hand } = fakeHand();
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    await RECIPE_STUDIO_STEPS.find((s) => /Eight tracks/.test(s.say)).show(hand, x.ctx);
    x.w.message = 'Stage deleted. Save recipe to apply.';
    await RECIPE_STUDIO_STEPS.find((s) => /Drag a clip/.test(s.say)).show(hand, x.ctx);
  });
  assert.equal(x.w.message, '');
});
