import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { FLASH_SCREENS_STEPS, reuseFlash, flashScreensSurface } from '../../scripts/tours/chapter-flash-screens.mjs';
import { flashTourSteps } from '../../scripts/ui/flash-tour.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeHand, fakeWorkspace, assertCaptions, assertNoForbidden, withGlobals, HINTS } from '../helpers/tour-chapter-checks.mjs';

const PRACTICE = 'tour-practice';
const saved = () => [{ id: 'win', name: 'Victory', event: 'end', layers: [] }, { id: 'roll', name: 'Roll for initiative', event: 'start', layers: [] }];

// The Flash editor as the steps see it: the GM's screens (host), the draft, the view toggles and a preview.
function fakeEditor(w) {
  const e = {
    w, editing: false, selectedId: null, draft: null, dirty: false, layerIndex: 0, time: 0, undoStack: [], redoStack: [],
    tab: 'layer', showHelp: false, showEffects: false, showGallery: false, showTours: false, preview: null, playing: false, previews: 0,
    current() {
      if (!this.draft || this.draft.id !== this.selectedId) {
        const s = saved().find((x) => x.id === this.selectedId) ?? saved()[0];
        this.selectedId = s.id; this.draft = structuredClone(s); this.dirty = false;
      }
      return this.draft;
    },
  };
  return e;
}

// A world for the chapter: every element is on screen unless `missing` says otherwise.
function world({ gmWorkspace = false, missing = () => false } = {}) {
  const w = Object.assign(fakeWorkspace(), { page: 'recipes' });
  w.flashEditor = fakeEditor(w);
  if (gmWorkspace) {
    Object.assign(w, { page: 'flash' });
    Object.assign(w.flashEditor, { editing: true, selectedId: 'win', draft: { id: 'win', name: 'Victory (edited)', event: 'end', layers: [{ id: 'g1', kind: 'text' }] }, dirty: true, layerIndex: 0, time: 700, tab: 'screen', showHelp: true });
  }
  const elements = new Map();
  const el = (sel) => {
    if (!elements.has(sel)) elements.set(sel, {
      sel, dataset: {}, value: '', events: [], options: /data-animater-flash="start"/.test(sel) ? [{ value: '' }, { value: 'random' }, { value: 'none' }, { value: 'roll' }] : undefined,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 10 }), scrollIntoView() {}, closest: () => null,
      querySelector: (inner) => el(`${sel} ${inner}`), querySelectorAll: () => [],
      dispatchEvent(e) { this.events.push(e.type); return true; }, click() { this.events.push('click'); },
    });
    return elements.get(sel);
  };
  const document = { querySelector: (sel) => (missing(sel) ? null : el(sel)), querySelectorAll: () => [], dispatchEvent: () => true };
  w.root = document;
  const instances = new Map([['animater-workspace', { id: 'animater-workspace', rendered: gmWorkspace, hasFrame: true, workspace: w }]]);
  const tracked = [], borrowed = [], held = [], sets = [], direct = [], docs = [], activated = [], tabs = [];
  const game = {
    user: { id: 'gm1', isGM: true },
    system: { id: 'pf2e' },
    settings: { get: () => undefined, settings: new Map(), set: async (...args) => { direct.push(args); return args.at(-1); } },
    modules: { get: (id) => (id === 'animater' ? { id, active: true, api: {} } : undefined) },
    keybindings: { actions: new Map() },
  };
  const ctx = {
    scene: { id: 'practice' },
    set: async (key, value) => { sets.push([key, value]); return value; },
    clock: () => {}, openSettings: async () => null,
    doc: async (type, data) => {
      const combat = { id: `c${docs.length + 1}`, type, data, flags: {}, activate: async () => { activated.push(combat.id); }, setFlag: async () => {} };
      docs.push(combat);
      return combat;
    },
    track: (a) => { tracked.push(a); return a; },
    borrow: (fn) => { borrowed.push(fn); },
    hold: (key, holder) => { held.push([key, holder]); },
  };
  const tracker = { viewed: { id: 'gm-combat' }, renders: 0, render() { this.renders++; } };
  const sidebar = { tabGroups: { primary: 'chat' }, changeTab(tab) { tabs.push(tab); this.tabGroups.primary = tab; } };
  const over = { foundry: { applications: { instances } }, Hooks: { callAll() {} }, ui: { combat: tracker, sidebar }, game, document, console: { ...console, warn() {} } };
  return { w, e: w.flashEditor, game, document, ctx, over, el, elements, tracked, borrowed, held, sets, direct, docs, activated, tabs, tracker, sidebar };
}

// A hand whose clicks and choices act as the Flash editor and workspace would.
function flashHand(x) {
  const { hand, did } = fakeHand();
  const { click, choose } = hand;
  // The stage's own primitives, recorded instead of played out in real time.
  Object.assign(hand, { at: (px, py) => ({ x: px, y: py }), scrubTo: async (ms) => { did.push(['scrubTo', ms]); } });
  let n = 0;
  hand.click = async (sel) => {
    await click(sel);
    const e = x.w.flashEditor;
    const page = /data-action="page"\]\[data-page="(\w+)"\]/.exec(sel)?.[1];
    if (page) { if (x.w.page === 'flash' && page === 'flash' && e.editing) { e.editing = false; e.playing = false; } else x.w.page = page; }
    if (/data-action="flash-select"\]$/.test(sel)) { e.editing = true; e.selectedId = 'win'; e.draft = null; e.current(); }
    if (/data-action="flash-back"\]$/.test(sel)) e.editing = false;
    const add = /data-action="flash-add"\]\[data-kind="(\w+)"\]/.exec(sel)?.[1] ?? (/an-flash-effects-menu \[data-action="flash-add"\]/.test(sel) ? 'lines' : null);
    if (add) { const layer = { id: `l${++n}`, kind: add }; if (add === 'lines') e.draft.layers.unshift(layer); else e.draft.layers.push(layer); e.showEffects = false; e.tab = 'layer'; }
    const remove = /data-action="flash-layer-remove"\]\[data-index="(\d+)"\]/.exec(sel)?.[1];
    if (remove) e.draft.layers.splice(Number(remove), 1);
    if (/data-action="flash-effects"\]$/.test(sel)) e.showEffects = !e.showEffects;
    if (/data-action="flash-help"\]$/.test(sel)) e.showHelp = !e.showHelp;
    const tab = /data-action="flash-tab"\]\[data-tab="(\w+)"\]/.exec(sel)?.[1];
    if (tab) e.tab = tab;
    if (/data-action="flash-preview"\]$/.test(sel)) { e.previews++; e.playing = true; e.preview = { stop: () => { e.stopped = (e.stopped ?? 0) + 1; } }; }
    if (/data-action="flash-insert-var"\]/.test(sel)) { const l = e.draft.layers[e.layerIndex]; if (l?.kind === 'text') l.text = `${l.text ?? ''}{name}`; }
  };
  hand.choose = async (sel, value) => {
    await choose(sel, value);
    const e = x.w.flashEditor;
    if (/select\[data-flash-field="event"\]$/.test(sel) && e.draft) e.draft.event = value;
    if (/data-flash-field="backdrop\.opacity"/.test(sel) && e.draft) e.draft.backdrop = { ...e.draft.backdrop, opacity: Number(value) };
  };
  return { hand, did };
}
async function runSteps(x, steps = FLASH_SCREENS_STEPS, times = 2) {
  const { hand, did } = flashHand(x);
  await withGlobals(x.over, async () => { for (const step of steps) for (let i = 0; i < times; i++) await step.show(hand, x.ctx); });
  return did;
}
const clicks = (did, re) => did.filter(([n, s]) => n === 'click' && re.test(s));
const chose = (did, re) => did.filter(([n, s]) => n === 'choose' && re.test(s)).map(([, , v]) => v);
const pointedAt = (x, re) => [...x.elements.keys()].filter((s) => re.test(s));

test('flash-screens is a written chapter: a show step, both Show me tours, then the page', () => {
  const chapter = chapterById('flash-screens');
  assert.equal(chapter.steps, FLASH_SCREENS_STEPS);
  assert.deepEqual([...chapter.claims.surfaces], ['workspace.flash']);
  assert.equal(FLASH_SCREENS_STEPS[0].kind, 'show');
  assert.ok(FLASH_SCREENS_STEPS.slice(1).every((s) => s.kind === 'setup'));
  assert.equal(FLASH_SCREENS_STEPS.length, 1 + 7 + 10 + 6);
  assert.ok(Object.isFrozen(FLASH_SCREENS_STEPS) && FLASH_SCREENS_STEPS.every(Object.isFrozen));
});

test('flash reuses both tours without intro or outro', () => {
  for (const t of ['slide', 'signature']) assert.deepEqual(reuseFlash(t).map((s) => s.say), flashTourSteps(null, null, t).slice(1, -1).map((s) => s.say));
  const reused = FLASH_SCREENS_STEPS.filter((s) => s.reused).map((s) => s.say);
  assert.deepEqual(reused, [...flashTourSteps(null, null, 'slide').slice(1, -1), ...flashTourSteps(null, null, 'signature').slice(1, -1)].map((s) => s.say));
  assert.ok(!reused.some((say) => /Press <b>(Next|Finish)<\/b>/.test(say)), 'no step says Press Next or Finish');
});

test('reused steps carry a surface made safely before the workspace exists', async () => {
  for (const step of FLASH_SCREENS_STEPS.filter((s) => s.reused)) assert.equal(step.surface, flashScreensSurface);
  const x = world();
  const steps = chapterSteps(chapterById('flash-screens'), new Map(), x.ctx, null, { env: { isGM: true, systemId: 'pf2e', modules: new Set(), jb2a: false, sequencer: false }, active: () => true });
  assert.equal(steps.length, FLASH_SCREENS_STEPS.length);
  await withGlobals({ ...x.over, foundry: { applications: { instances: new Map() } } }, () => {
    const surface = steps[1].surface(fakeHand().hand);
    for (const key of ['at', 'scrubTo', 'find']) assert.equal(typeof surface[key], 'function', key);
  });
});

test('runs on fakes, writes only through ctx', async () => {
  const x = world();
  const did = await runSteps(x);
  assert.equal(x.direct.length, 0, 'no step calls game.settings.set itself');
  assert.deepEqual(x.sets, [], 'the tracker menus are on already: nothing set');
  assert.ok(x.tracked.some((a) => a?.id === 'animater-workspace'), 'a workspace the tour opened closes with it');
  assert.ok(x.held.filter(([key]) => key === 'flash').length >= 2, 'the practice draft is held for Back and Replay');
  // The show step: the first tile, previewed, then stopped.
  assert.ok(clicks(did, /data-action="flash-select"\]$/).length >= 1);
  assert.ok(x.e.previews >= 1 && x.e.stopped >= 1, 'previews stop again');
  // The library: every group pointed at, the first switch clicked twice (twice per run).
  for (const key of ['initiated', 'start', 'moment', 'turns', 'end', 'action']) assert.ok(pointedAt(x, new RegExp(`\\[data-flash-group="${key}"\\]`)).length, key);
  assert.equal(clicks(did, /data-action="flash-moment-toggle"\]$/).length, 4);
  // Plays at.
  assert.deepEqual(chose(did, /select\[data-flash-field="event"\]$/).filter((v) => v === 'turn' || v === 'start').slice(0, 2), ['turn', 'start']);
  assert.ok(pointedAt(x, /select\[data-flash-field="turnsOf"\]/).length && pointedAt(x, /select\[data-flash-field="audience"\]/).length);
  // Layers: three adds and an effect, all four removed again.
  for (const kind of ['image', 'band', 'shake']) assert.ok(clicks(did, new RegExp(`data-kind="${kind}"`)).length >= 1, kind);
  assert.ok(clicks(did, /an-flash-effects-menu \[data-action="flash-add"\]/).length >= 1);
  assert.ok(clicks(did, /data-action="flash-layer-remove"/).length >= 8, 'four removed per run');
  // Tabs and the screen.
  assert.ok(chose(did, /backdrop\.opacity/).includes('0.4'));
  assert.ok(pointedAt(x, /select\[data-flash-layer-field="enter"\]/).length);
  // Fill-in words.
  assert.ok(pointedAt(x, /\[data-flash-help\]/).length);
  assert.ok(clicks(did, /data-action="flash-insert-var"\]/).length >= 1);
  assert.equal(x.e.showHelp, false, 'help closed again');
  // The tracker.
  assert.ok(pointedAt(x, /\[data-animater-flash-bar\]$/).length);
  assert.deepEqual(chose(did, /select\[data-animater-flash="start"\]/), ['roll', 'roll']);
  assert.equal(clicks(did, /\[data-animater-flash-test\]$/).length, 2);
  assertNoForbidden(did);
});

test('never clicks flash-play-all', async () => {
  const x = world();
  const did = await runSteps(x);
  assert.ok(!did.some(([n, s]) => typeof s === 'string' && /flash-play-all/.test(s)));
  const src = readFileSync(new URL('../../scripts/tours/chapter-flash-screens.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /flash-play-all/);
});

test('the combat is practice and never activated', async () => {
  const x = world();
  await runSteps(x, FLASH_SCREENS_STEPS.slice(-1), 2);
  assert.equal(x.docs.length, 1, 'one practice combat a play');
  assert.deepEqual([x.docs[0].type, x.docs[0].data.scene], ['Combat', 'practice']);
  assert.deepEqual(x.activated, []);
  assert.equal(x.tracker.viewed, x.docs[0], 'the tracker views it');
  assert.ok(x.tabs.includes('combat'));
  // The tour's end puts the GM's tab and combat back.
  await withGlobals(x.over, () => { for (const fn of x.borrowed) fn(); });
  assert.equal(x.tracker.viewed.id, 'gm-combat');
  assert.equal(x.sidebar.tabGroups.primary, 'chat');
  const src = readFileSync(new URL('../../scripts/tours/chapter-flash-screens.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\.activate\(/);
});

test('the tracker menus are turned on through the layer when off', async () => {
  const x = world();
  x.game.settings.get = (ns, key) => (key === 'flashTrackerMenus' ? false : undefined);
  await runSteps(x, FLASH_SCREENS_STEPS.slice(-1), 1);
  assert.deepEqual(x.sets, [['flashTrackerMenus', true]]);
  assert.equal(x.direct.length, 0);
});

test("the GM's editor comes back after the chapter", async () => {
  const x = world({ gmWorkspace: true });
  const gmDraft = x.e.draft;
  await runSteps(x);
  assert.ok(!x.tracked.some((a) => a?.id === 'animater-workspace'), "the GM's workspace is never tracked");
  await withGlobals(x.over, () => { for (const fn of x.borrowed) fn(); });
  assert.equal(x.e.draft, gmDraft);
  assert.deepEqual([x.e.editing, x.e.selectedId, x.e.dirty, x.e.time, x.e.tab, x.e.showHelp, x.e.playing], [true, 'win', true, 700, 'screen', true, false]);
});

test('Back restores the practice draft', async () => {
  const x = world();
  const { hand } = flashHand(x);
  const signature = FLASH_SCREENS_STEPS.filter((s) => s.reused).slice(7);
  await withGlobals(x.over, async () => {
    await signature[0].show(hand, x.ctx);
    assert.equal(x.e.selectedId, PRACTICE);
    assert.equal(x.e.draft.name, "Practice: Dragon's Fury");
    assert.equal(x.e.draft.event, 'action', 'the step set Plays at');
    const [, holder] = x.held.findLast(([key]) => key === 'flash');
    const before = holder.snapshot();
    await signature[2].show(hand, x.ctx);
    assert.ok(x.e.draft.layers.some((l) => l.kind === 'band'), 'the step added a band');
    // The GM wandered off meanwhile: Back still lands on the practice screen in the editor.
    Object.assign(x.e, { editing: false });
    holder.restore(before);
    assert.ok(!x.e.draft.layers.some((l) => l.kind === 'band'), 'Back puts the draft back as it was');
    assert.deepEqual([x.e.editing, x.e.selectedId, x.w.page], [true, PRACTICE, 'flash']);
    // The steps after it keep building on the same draft: no fresh one.
    const draft = x.e.draft;
    await signature[3].show(hand, x.ctx);
    assert.equal(x.e.draft, draft);
  });
});

test('the first step of each Show me tour starts a fresh practice screen', async () => {
  const x = world();
  const reused = FLASH_SCREENS_STEPS.filter((s) => s.reused);
  await runSteps(x, reused.slice(0, 2), 1);
  assert.equal(x.e.draft.name, 'Practice: a sliding title');
  assert.ok(x.e.draft.layers.some((l) => l.kind === 'text'));
  await runSteps(x, reused.slice(7, 8), 1);
  assert.equal(x.e.draft.name, "Practice: Dragon's Fury");
  assert.equal(x.e.draft.layers.length, 0);
});

test("a reused step's failure other than Interrupted does not throw", async () => {
  const x = world();
  const step = FLASH_SCREENS_STEPS.filter((s) => s.reused)[8]; // the ember fog: no JB2A in this world
  const { hand } = flashHand(x);
  hand.choose = async () => { throw new TypeError('no such background'); };
  await withGlobals(x.over, () => step.show(hand, x.ctx));
  hand.choose = async () => { throw new Interrupted(); };
  await assert.rejects(withGlobals(x.over, () => step.show(hand, x.ctx)), Interrupted, 'Interrupted still ends the step');
});

test('a preview a step left running stops when the next step begins', async () => {
  const x = world();
  const reused = FLASH_SCREENS_STEPS.filter((s) => s.reused);
  await runSteps(x, [reused[0], reused[6]], 1);
  assert.equal(x.e.playing, true, 'the slide tour ends on its preview');
  await runSteps(x, [reused[7]], 1);
  assert.equal(x.e.playing, false);
  assert.ok(x.e.stopped >= 1);
});

test('a missing workspace ends the steps quietly', async () => {
  const x = world({ missing: (sel) => /#animater-workspace/.test(sel) });
  const did = await runSteps(x);
  assert.equal(x.direct.length, 0);
  assert.ok(!did.some(([n, sel]) => ['click', 'choose', 'type'].includes(n) && typeof sel === 'string' && /data-action="flash-|data-flash-/.test(sel)));
});

test('captions', () => {
  assertCaptions(FLASH_SCREENS_STEPS.filter((s) => !s.reused));
  for (const step of FLASH_SCREENS_STEPS.filter((s) => s.reused)) {
    const plain = step.say.replace(/<[^>]+>/g, '').toLowerCase();
    for (const hint of HINTS) assert.ok(!plain.includes(hint), `"${plain}" repeats a hint`);
  }
  assert.deepEqual(FLASH_SCREENS_STEPS.filter((s) => !s.reused).map((s) => s.say), [
    'A flash screen takes the whole screen for a moment: a title, a band, a burst.',
    'The library sorts screens by when they play; each event\'s switch turns its screen on or off.',
    'Plays at picks the moment; turns pick whose turn and who sees it.',
    'Seven kinds of layer, and five effects from the effects menu.',
    'Each layer has its look, place, timing and entrance; the Screen tab holds the backdrop and music.',
    'Fill-in words put the actor\'s or the attack\'s name in the text.',
    'In the Combat Tracker, the ⚡ bar picks this fight\'s start and end screens.',
  ]);
});

test('markup hooks for the chapter live in flash-editor and flash-combat', () => {
  const editor = readFileSync(new URL('../../scripts/ui/flash-editor.mjs', import.meta.url), 'utf8');
  assert.ok(/class="an-flash-libgroup" data-flash-group="\$\{key\}"/.test(editor), 'each library group says its event');
  assert.ok(/class="an-flash-help" data-flash-help>/.test(editor), 'the help panel has its hook');
  const combat = readFileSync(new URL('../../scripts/engines/flash/flash-combat.mjs', import.meta.url), 'utf8');
  assert.ok(/bar\.setAttribute\("data-animater-flash-bar", ""\)/.test(combat), 'the tracker bar has its hook');
  // The editor fields the chapter relies on stay named so.
  for (const name of ['editing', 'selectedId', 'draft', 'dirty', 'layerIndex', 'time', 'undoStack', 'redoStack', 'tab', 'showHelp', 'showEffects', 'showGallery', 'showTours', 'playing', 'preview']) {
    assert.ok(new RegExp(`\\bthis\\.${name}\\b`).test(editor), name);
  }
  const ws = readFileSync(new URL('../../scripts/ui/workspace.mjs', import.meta.url), 'utf8');
  assert.ok(/\bthis\.flashEditor\b/.test(ws), 'the workspace holds the editor as flashEditor');
});

// Seen live: the step about the Combat Tracker showed the flash editor, the workspace over the sidebar.
test('the tracker step puts the workspace away and opens out a folded sidebar, folded again at the end', async () => {
  const x = world();
  const closed = [];
  const app = x.over.foundry.applications.instances.get('animater-workspace');
  app.close = async (o) => { closed.push(o); app.rendered = false; };
  x.sidebar.expanded = false;
  x.sidebar.expand = function () { this.expanded = true; };
  x.sidebar.collapse = function () { this.expanded = false; };
  // The chapter opened the workspace before (a page step), so it is the tour's own.
  await runSteps(x, FLASH_SCREENS_STEPS.slice(-2, -1), 1);
  app.rendered = true;
  await runSteps(x, FLASH_SCREENS_STEPS.slice(-1), 1);
  assert.deepEqual(closed, [{ force: true }], "the tour's workspace closed before the tracker shows");
  assert.equal(x.sidebar.expanded, true, 'the sidebar opened out');
  await withGlobals(x.over, () => { for (const fn of x.borrowed) fn(); });
  assert.equal(x.sidebar.expanded, false, "the GM's folded sidebar folded again");
});

test('the Ember fog step moves the playhead in (at 0 neither backdrop nor bars show) and says when JB2A is off', async () => {
  const fog = flashTourSteps(null, null, 'signature').find((s) => s.jb2a);
  assert.match(fog.say, /Ember fog/);
  const did = [];
  const h = { choose: async (...a) => did.push(['choose', ...a]), tick: async (s) => did.push(['tick', s]), scrubTo: async (ms) => did.push(['scrubTo', ms]) };
  await fog.show(h);
  assert.deepEqual(did.map(([n]) => n), ['choose', 'tick', 'scrubTo']);
  assert.ok(did.at(-1)[1] > 0, 'the playhead moved in from 0');
  // In the chapter: only that step carries the note, shown without a JB2A module and still played.
  const reused = FLASH_SCREENS_STEPS.filter((s) => s.reused && s.needs);
  assert.deepEqual(reused.map((s) => s.say), [fog.say]);
  const x = world();
  const env = { isGM: true, systemId: 'pf2e', modules: new Set(), jb2a: false, sequencer: false };
  const off = chapterSteps(chapterById('flash-screens'), new Map(), x.ctx, null, { env, active: () => false });
  const on = chapterSteps(chapterById('flash-screens'), new Map(), x.ctx, null, { env, active: (id) => id === 'jb2a_patreon' });
  const i = FLASH_SCREENS_STEPS.findIndex((s) => s.say === fog.say);
  assert.match(off[i].say, /turn JB2A on in Manage Modules/);
  assert.equal(typeof off[i].surface, 'function', 'still played, on its surface');
  assert.doesNotMatch(on[i].say, /JB2A/);
});
