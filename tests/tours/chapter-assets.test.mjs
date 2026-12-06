import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { ASSETS_STEPS } from '../../scripts/tours/chapter-assets.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeHand, fakeWorkspace, assertCaptions, assertNoForbidden, withGlobals, runAll } from '../helpers/tour-chapter-checks.mjs';

// The media library as the steps see it: its filters, preview settings, selection and preferences.
function fakeLibrary(more = {}) {
  return {
    filters: { type: 'animation', search: '', source: 'all', category: 'all', color: 'all', loop: 'all', collection: 'all', grouped: true, sort: 'az' },
    preview: { rate: 1, volume: 0.35, loop: true, background: 'grid', size: 100 },
    selectedId: null, file: null, page: 0, target: null, autoCategory: null,
    prefs: { favorites: ['gm-fav-1', 'gm-fav-2'], recent: ['gm-recent'], custom: [], sources: [] },
    persistTimer: null, searchTimer: null, renders: 0, stopped: 0,
    render() { this.renders++; },
    async stopTokenPreview() { this.stopped++; },
    ...more,
  };
}

// A world for the chapter: every element is on screen unless `missing` says otherwise. The workspace object is `w`:
// the GM's own (open, with a draft and a library of theirs) or one the tour opens from the Animater button.
function world({ gmWorkspace = false, jb2a = true, missing = () => false } = {}) {
  const w = Object.assign(fakeWorkspace(), {
    selected: null, studio: false, stageIndex: 0,
    isStudio() { return ['recipes', 'finishers'].includes(this.page) && !!this.studio; },
    recipe() { return this.drafts.get(this.selected) ?? null; },
  });
  if (gmWorkspace) {
    w.drafts.set('gm-1', { id: 'gm-1', name: 'My fireball', stages: [{ stageId: 'a', kind: 'impact' }] });
    w.dirty.add('gm-1');
    Object.assign(w, { page: 'assets', selected: 'gm-1', studio: false });
    w.mediaLibrary = fakeLibrary({ filters: { ...fakeLibrary().filters, type: 'image', search: 'fire', collection: 'favorites' }, selectedId: 'gm-pick' });
  }
  const elements = new Map();
  const el = (sel) => {
    if (!elements.has(sel)) elements.set(sel, {
      sel, dataset: { id: 'sound-1' }, value: '', open: false, events: [], removed: false,
      options: [{ value: 'all' }, { value: 'Hits & surfaces' }],
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 10 }), scrollIntoView() {}, closest: () => null,
      querySelector: (inner) => el(`${sel} ${inner}`),
      dispatchEvent(e) { this.events.push(e.type); return true; }, click() { this.events.push('click'); }, remove() { this.removed = true; },
    });
    return elements.get(sel);
  };
  const audio = [{ paused: false, pause() { this.paused = true; } }];
  const document = { querySelector: (sel) => (missing(sel) ? null : el(sel)), querySelectorAll: (sel) => (/ audio$/.test(sel) ? audio : []), dispatchEvent: () => true };
  w.root = document;
  const instances = new Map([['animater-workspace', { id: 'animater-workspace', rendered: gmWorkspace, hasFrame: true, workspace: w }]]);
  const tracked = [], borrowed = [], held = [], sets = [];
  const mods = new Map([['animater', { id: 'animater', active: true, api: { preview: async () => {} } }], ['jb2a_patreon', { id: 'jb2a_patreon', active: jb2a }]]);
  const game = {
    user: { id: 'gm1', isGM: true },
    system: { id: 'pf2e', documentTypes: { Actor: { npc: {} } } },
    settings: { get: () => true, settings: new Map() },
    modules: { get: (id) => mods.get(id), values: () => mods.values() },
    keybindings: { actions: new Map() },
  };
  const scene = { id: 'practice', tokens: [{ name: 'Aria', object: { control() {} } }, { name: 'Brute', object: { setTarget() {} } }], createEmbeddedDocuments: async () => [] };
  const ctx = {
    scene,
    set: async (key, value) => { sets.push([key, structuredClone(value)]); return value; },
    clock: () => {}, doc: async () => null, openSettings: async () => null,
    track: (a) => { tracked.push(a); return a; },
    borrow: (fn) => { borrowed.push(fn); },
    hold: (key, holder) => { held.push([key, holder]); },
  };
  const over = { foundry: { applications: { instances } }, canvas: { clientCoordinatesFromCanvas: (p) => p }, Hooks: { callAll() {} }, ui: {} };
  return { w, game, document, ctx, over, el, elements, tracked, borrowed, held, sets, audio };
}

// A hand whose clicks, chooses and typing change the library the way its window would (a page click makes the library).
function libraryHand(x) {
  const { hand, did } = fakeHand();
  const { click, choose, type } = hand;
  const lib = () => (x.w.mediaLibrary ??= fakeLibrary());
  hand.click = async (sel) => {
    await click(sel);
    if (/data-page="assets"/.test(sel)) { lib(); x.w.page = 'assets'; }
    if (/data-page="recipes"/.test(sel)) x.w.page = 'recipes';
    let m;
    if ((m = /media-type"\]\[data-value="(\w+)"/.exec(sel))) lib().filters.type = m[1];
    if ((m = /media-collection"\]\[data-value="(\w+)"/.exec(sel))) lib().filters.collection = m[1];
    if ((m = /media-favorite"\]\[data-id="([\w-]+)"/.exec(sel))) {
      const p = lib().prefs;
      p.favorites = p.favorites.includes(m[1]) ? p.favorites.filter((v) => v !== m[1]) : [m[1], ...p.favorites];
      lib().persistTimer = setTimeout(() => { x.late = true; }, 400);
    }
    if (/media-inspect/.test(sel)) lib().selectedId = 'sound-1';
    if (/media-group/.test(sel)) lib().filters.grouped = !lib().filters.grouped;
    if (/media-preview-loop/.test(sel)) lib().preview.loop = !lib().preview.loop;
    if (/media-apply/.test(sel)) { lib().prefs.recent = ['sound-1', ...lib().prefs.recent]; x.w.page = 'recipes'; }
  };
  hand.choose = async (sel, v) => {
    await choose(sel, v);
    let m;
    if ((m = /data-media-preview="(\w+)"/.exec(sel))) lib().preview[m[1]] = m[1] === 'background' ? v : Number(v);
    if ((m = /data-media-filter="(\w+)"/.exec(sel))) lib().filters[m[1]] = v;
  };
  hand.type = async (sel, v) => { await type(sel, v); if (/data-search="assets"/.test(sel)) lib().filters.search = v; };
  return { hand, did };
}
const envOf = (jb2a) => ({ isGM: true, systemId: 'pf2e', modules: new Set(), jb2a, sequencer: false });
const stepsFor = (x, jb2a) => chapterSteps(chapterById('assets'), new Map(), x.ctx, null, { env: envOf(jb2a), active: () => true });
// Each step shown twice (as Replay would), with the library hand.
async function play(x, steps) {
  const { hand, did } = libraryHand(x);
  const direct = [];
  x.game.settings.set = async (...a) => { direct.push(a); };
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    for (const step of steps) for (let i = 0; i < 2; i++) await step.show(hand, x.ctx);
  });
  delete x.game.settings.set;
  return { did, direct };
}
const clicks = (did, re) => did.filter(([n, s]) => n === 'click' && re.test(s));
const chose = (did, re) => did.filter(([n, s]) => n === 'choose' && re.test(s)).map(([, , v]) => v);

test('assets has show then setup steps', () => {
  const chapter = chapterById('assets');
  assert.equal(chapter.steps, ASSETS_STEPS);
  assert.deepEqual([...chapter.claims.surfaces], ['workspace.assets']);
  const kinds = ASSETS_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.deepEqual(kinds.slice(1), Array(kinds.length - 1).fill('setup'));
  assert.equal(kinds.length, 9, 'eight steps, the Browse step in two forms (with and without JB2A)');
  for (const step of ASSETS_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(ASSETS_STEPS) && ASSETS_STEPS.every(Object.isFrozen));
  const x = world();
  assert.equal(stepsFor(x, true).length, 8);
});

test('the media library carries the three tour hooks', () => {
  const src = readFileSync(new URL('../../scripts/ui/media-library.mjs', import.meta.url), 'utf8');
  assert.match(src, /<section class="an-media-library" data-media-library /);
  assert.match(src, /<details class="an-media-view" data-media-view-panel /);
  assert.match(src, /<details class="an-media-sources" data-media-sources /);
});

test('the library fields the chapter puts back are still the library\'s own', () => {
  const src = readFileSync(new URL('../../scripts/ui/media-library.mjs', import.meta.url), 'utf8');
  for (const field of ['filters', 'preview', 'selectedId', 'file', 'page', 'target', 'autoCategory', 'persistTimer', 'searchTimer', 'prefs.favorites', 'prefs.recent', 'prefs.custom', 'prefs.sources']) {
    assert.match(src, new RegExp(`this\\.${field}\\b`), `MediaLibrary uses this.${field}`);
  }
  assert.match(src, /clearTimeout\(this\.persistTimer\);\s*this\.persistTimer=setTimeout/, 'preferences are saved on a timer held in persistTimer');
  assert.match(src, /clearTimeout\(this\.searchTimer\)/, 'the search waits on searchTimer');
  assert.match(src, /async stopTokenPreview\(\)/);
  assert.match(src, /^\s*render\(\{resetResults=false\} = \{\}\) \{/m);
  assert.match(src, /favorites:ids\(value\.favorites,500\),recent:ids\(value\.recent,60\)/, 'favourites and recent live in prefs');
  const workspace = readFileSync(new URL('../../scripts/ui/workspace.mjs', import.meta.url), 'utf8');
  assert.ok(workspace.includes('this.mediaLibrary ??= new MediaLibrary(this)'), 'the workspace keeps its library as mediaLibrary');
});

test('each step starts from the noted library, and the tour end closes the panels it opened', async () => {
  const x = world({ gmWorkspace: true });
  const step3 = ASSETS_STEPS.find((s) => /Filters sort by/.test(s.say));
  const step6 = ASSETS_STEPS.find((s) => /Sources are where/.test(s.say));
  const { hand } = libraryHand(x);
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    await ASSETS_STEPS[0].show(hand, x.ctx);
    // A cut-short run left its category behind (its put-back was skipped as stale).
    x.w.mediaLibrary.filters.category = 'Hits & surfaces';
    const seen = [];
    const { hand: watch } = libraryHand(x);
    const choose = watch.choose;
    watch.choose = async (sel, v) => { seen.push(x.w.mediaLibrary.filters.category); await choose(sel, v); };
    await step3.show(watch, x.ctx);
    assert.deepEqual(seen, ['all'], 'the step began from the GM\'s category');
    // The tour end: a sources panel left open goes shut again.
    await step6.show(hand, x.ctx);
    x.el('#animater-workspace [data-media-sources]').open = true;
    for (const redraw of x.borrowed) redraw();
  });
  assert.equal(x.el('#animater-workspace [data-media-sources]').open, false);
});

test('runs on fakes, writes only through ctx', async () => {
  const x = world();
  const { did, direct } = await play(x, stepsFor(x, true));
  assert.equal(direct.length, 0, 'no step calls game.settings.set itself');
  assert.ok(x.sets.length > 0 && x.sets.every(([key]) => key === 'mediaLibrary'), 'only the library preferences, through ctx.set');
  assert.ok(x.sets.some(([, v]) => v.favorites.includes('sound-1')), 'the star is saved through the tour layer');
  assert.ok(x.tracked.some((a) => a?.id === 'animater-workspace'), 'a workspace the tour opened closes with it');
  // Step 1: the tabs in turn, then an audio card.
  const tabs = clicks(did, /media-type"\]\[data-value=/).map(([, s]) => /data-value="(\w+)"/.exec(s)[1]);
  assert.deepEqual(tabs.slice(0, 5), ['animation', 'audio', 'image', 'all', 'audio']);
  assert.ok(clicks(did, /\[data-action="media-inspect"\]/).length >= 1);
  // Step 2: search, star, favourites, unstar, recent.
  assert.ok(did.some(([n, s, v]) => n === 'type' && /data-search="assets"/.test(s) && v === 'hit'));
  assert.equal(clicks(did, /\.an-media-card \[data-action="media-favorite"\]\[data-id="sound-1"\]/).length, 4, 'starred and unstarred, twice over (Replay)');
  for (const c of ['favorites', 'all', 'recent']) assert.ok(clicks(did, new RegExp(`media-collection"\\]\\[data-value="${c}"`)).length >= 1, c);
  // Step 3: a category, then Reset.
  assert.ok(chose(did, /select\[data-media-filter="category"\]/).includes('Hits & surfaces'), 'the second category');
  assert.ok(clicks(did, /\[data-action="media-clear"\]/).length >= 1);
  // Steps 4 and 5: a variant, and the view.
  for (const a of ['media-group', 'media-color', 'media-variant']) assert.ok(clicks(did, new RegExp(`\\[data-action="${a}"\\]`)).length >= 1, a);
  assert.ok(clicks(did, /\[data-media-view-panel\] > summary/).length >= 1, 'the view panel opens');
  assert.ok(chose(did, /data-media-preview="background"/).length >= 1);
  assert.ok(chose(did, /data-media-preview="size"/).includes('150'), 'zoom 1.5, in the field\'s percent');
  assert.ok(chose(did, /data-media-preview="rate"/).includes('0.5'));
  assert.equal(clicks(did, /media-preview-loop/).length, 4, 'loop off and on, twice over');
  // Step 6: Sources.
  assert.ok(clicks(did, /\[data-media-sources\] > summary/).length >= 1);
  assert.ok(clicks(did, /\[data-action="media-refresh"\]/).length >= 1);
  // Step 7: Browse from a stage, on the image tab.
  assert.ok(clicks(did, /button\.an-asset-picker\[data-action="browse"\]/).length >= 1);
  assert.ok(clicks(did, /media-type"\]\[data-value="image"\]/).length >= 1);
  assert.ok(clicks(did, /\[data-action="media-apply"\]/).length >= 1);
  assert.ok(x.held.some(([key]) => key === 'studio'), 'the practice draft is held for Back and Replay');
  // Step 8: Tokenshade.
  assert.ok(clicks(did, /media-type"\]\[data-value="tokenfx"\]/).length >= 1);
  assert.ok(!clicks(did, /media-fx-canvas/).length, 'canvas preview is only pointed at');
  assert.ok(x.audio[0].paused, 'an audition stops with its step');
  assertNoForbidden(did);
});

test('the library is back as it was after every step', async () => {
  const x = world({ gmWorkspace: true });
  const before = structuredClone({ filters: x.w.mediaLibrary.filters, preview: x.w.mediaLibrary.preview, prefs: x.w.mediaLibrary.prefs, selectedId: x.w.mediaLibrary.selectedId });
  await play(x, stepsFor(x, true));
  const lib = x.w.mediaLibrary;
  assert.deepEqual({ filters: lib.filters, preview: lib.preview, prefs: lib.prefs, selectedId: lib.selectedId }, before);
  assert.equal(lib.persistTimer, null, 'no save is left waiting to land after the tour');
  await new Promise((r) => setTimeout(r, 450));
  assert.ok(!x.late, 'the window\'s own delayed save never fires');
});

test('never clicks Browse or Add folder', async () => {
  for (const jb2a of [true, false]) for (const gmWorkspace of [false, true]) {
    const x = world({ jb2a, gmWorkspace });
    const { did } = await play(x, stepsFor(x, jb2a));
    assertNoForbidden(did);
    assert.ok(!clicks(did, /media-import|media-source-add|media-source-remove/).length);
  }
});

test('no JB2A', async () => {
  const x = world({ jb2a: false });
  const steps = stepsFor(x, false);
  assert.equal(steps.length, 6, 'the variant and view steps are left out');
  const says = steps.map((s) => s.say);
  assert.ok(!says.some((s) => /colours and sizes|background, zoom/.test(s)));
  const { did } = await play(x, steps);
  assert.ok(!clicks(did, /button\.an-asset-picker\[data-action="browse"\]/).length, 'no art Browse');
  assert.ok(clicks(did, /\[data-action="browse-sound"\]/).length >= 1, 'the sound stage\'s Browse');
  const fromBrowse = did.slice(did.findIndex(([n, s]) => n === 'click' && /browse-sound/.test(s)));
  const tabs = clicks(fromBrowse, /media-type"\]\[data-value=/).map(([, s]) => /data-value="(\w+)"/.exec(s)[1]);
  assert.equal(tabs[0], 'audio', 'Browse goes on to the Sounds tab');
  assert.ok(!tabs.slice(0, tabs.indexOf('tokenfx')).includes('image'), 'never the image tab');
  const r = x.w.drafts.get('tour-practice');
  assert.equal(r.id, 'tour-practice');
  assert.equal(r.stages[x.w.stageIndex].kind, 'sound', 'the sound stage is selected, so Use for stage applies the sound');
  assert.ok(clicks(did, /\[data-action="media-apply"\]/).length >= 1);
  assertNoForbidden(did);
});

test("the GM's draft comes back", async () => {
  const x = world({ gmWorkspace: true, jb2a: false });
  await play(x, stepsFor(x, false));
  assert.ok(!x.tracked.some((a) => a?.id === 'animater-workspace'), "the GM's workspace is never tracked");
  // The Browse step showed the practice draft (enterStudio held it); the Tokenshade step after it opened the library
  // choosing for nothing, so the draft is no longer selected when the chapter ends.
  assert.ok(x.held.some(([key]) => key === 'studio'), 'the studio showed the practice draft');
  assert.equal(x.w.selected, null, 'the last library step chose for no recipe');
  await withGlobals(x.over, () => { for (const redraw of x.borrowed) redraw(); });
  assert.equal(x.w.page, 'assets');
  assert.equal(x.w.selected, 'gm-1');
  assert.equal(x.w.studio, false);
  assert.deepEqual([...x.w.drafts.keys()], ['gm-1']);
  assert.deepEqual([...x.w.dirty], ['gm-1']);
  const lib = x.w.mediaLibrary;
  assert.deepEqual([lib.filters.type, lib.filters.search, lib.filters.collection, lib.selectedId], ['image', 'fire', 'favorites', 'gm-pick']);
  assert.deepEqual(lib.prefs.favorites, ['gm-fav-1', 'gm-fav-2']);
  assert.deepEqual(lib.prefs.recent, ['gm-recent'], 'the practice pick is not left among the recent ones');
});

test('a library the tour made in the GM\'s workspace goes with the tour', async () => {
  const x = world({ gmWorkspace: true });
  delete x.w.mediaLibrary;
  x.w.page = 'flash';
  await play(x, stepsFor(x, true));
  assert.ok(x.w.mediaLibrary, 'made by the visit');
  await withGlobals(x.over, () => { for (const redraw of x.borrowed) redraw(); });
  assert.equal(x.w.mediaLibrary, undefined, 'made afresh from the real settings next time');
  assert.equal(x.w.page, 'flash');
});

test('Back to the Browse step keeps the studio on Recipes', async () => {
  const x = world();
  const { hand } = libraryHand(x);
  const step = stepsFor(x, true).find((s) => /Browse opens the library/.test(s.say));
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => {
    await step.show(hand, x.ctx);
    const [, holder] = x.held.findLast(([key]) => key === 'studio');
    const snap = holder.snapshot();
    x.w.page = 'assets';
    holder.restore(snap);
  });
  assert.equal(x.w.page, 'recipes');
});

// ---- Back, Replay and Stop cut a step short: Interrupted out of a pause, and every later hand call throws too.
class Interrupted extends Error {}
test('a cut-short star puts the favourites back and leaves no save waiting', async () => {
  const x = world({ gmWorkspace: true });
  const step = ASSETS_STEPS.find((s) => /the star keeps it/.test(s.say));
  const { hand, did } = libraryHand(x);
  let dead = false;
  const guard = (fn) => async (...args) => { if (dead) throw new Interrupted(); return fn(...args); };
  const { pause } = hand;
  for (const k of ['click', 'moveTo', 'press', 'choose', 'type']) hand[k] = guard(hand[k]);
  hand.pause = guard(async (n) => { await pause(n); if (did.some(([a, s]) => a === 'click' && /media-favorite/.test(s))) { dead = true; throw new Interrupted(); } });
  await withGlobals({ ...x.over, game: x.game, document: x.document }, () => assert.rejects(step.show(hand, x.ctx), Interrupted));
  const lib = x.w.mediaLibrary;
  assert.deepEqual(lib.prefs.favorites, ['gm-fav-1', 'gm-fav-2']);
  assert.equal(lib.filters.search, 'fire', 'the GM\'s search');
  assert.equal(lib.persistTimer, null);
  await new Promise((r) => setTimeout(r, 450));
  assert.ok(!x.late);
});

test('a missing workspace ends the steps quietly', async () => {
  const x = world({ missing: (sel) => /#animater-workspace/.test(sel) });
  const { did, direct } = await withGlobals(x.over, () => runAll(ASSETS_STEPS, { game: x.game, ctx: x.ctx, document: x.document }));
  assert.equal(direct.length, 0);
  assert.ok(!did.some(([n, sel]) => ['click', 'choose', 'type'].includes(n) && typeof sel === 'string' && /#animater-workspace .*data-(action="media|media|search)/.test(sel)), 'nothing clicked inside a workspace that is not there');
});

test('captions', () => {
  assertCaptions(ASSETS_STEPS);
});

// Seen live: "Back to Ember shot · Choosing for Source · stage 1" over the sidebar's library in every step, then
// "Back to Practice · Choosing for Sound cue · stage 2" (Use preset for a sound stage) after the Browse step.
test('the library steps choose for nothing; only Browse picks for a stage', async () => {
  const x = world({ gmWorkspace: true, jb2a: false });
  x.w.mediaLibrary.target = { recipeId: 'gm-1', field: 'teleportOut' };
  const { hand } = libraryHand(x);
  const seen = [];
  const click = hand.click;
  hand.click = async (sel) => { await click(sel); if (/media-inspect|media-type|media-clear|media-refresh/.test(sel)) seen.push([x.w.selected, x.w.mediaLibrary?.target ?? null]); };
  const steps = stepsFor(x, false);
  await withGlobals({ ...x.over, game: x.game, document: x.document }, async () => { for (const step of steps) await step.show(hand, x.ctx); });
  const browse = steps.findIndex((s) => /Browse opens the library/.test(s.say));
  assert.ok(browse > 0 && browse < steps.length - 1, 'Browse sits between library steps');
  assert.ok(seen.length > 0);
  // Browse's own clicks (the practice draft selected) are the only ones with a recipe.
  assert.ok(seen.filter(([sel]) => sel !== null).every(([sel]) => sel === 'tour-practice'), 'no GM recipe is chosen for');
  assert.ok(seen.every(([, target]) => target === null), 'no picker target');
  assert.equal(x.w.selected, null, 'the Tokenshade step after Browse chooses for nothing');
  await withGlobals(x.over, () => { for (const redraw of x.borrowed) redraw(); });
  assert.equal(x.w.selected, 'gm-1', "the GM's selection back when the tour ends");
  assert.deepEqual(x.w.mediaLibrary.target, { recipeId: 'gm-1', field: 'teleportOut' }, "and the GM's picker target");
});
