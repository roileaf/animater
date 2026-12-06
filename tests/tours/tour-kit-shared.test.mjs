// The welcome tour's shared helpers from the audit's T1c (synthesis section 2 items 2 and 10, RC9, the option builders):
// a region framed left of where its panel docks and the panel docked there, practice creatures named on the map, the
// JB2A-free stand-in for a practice recipe, and optionShow, the part of an option step a chapter's own builder shares.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PANEL, PANEL_WIDTH, SETTINGS, panelDock, panelWidth, dockPanel, lookAt, panelOn, parkAt, parking,
  isJb2aArt, coreArtFor, withoutJb2a, standInFor, optionShow, workspaceAt, ASIDE,
} from '../../scripts/tours/tour-kit.mjs';
import { practiceFinisher } from '../../scripts/ui/finisher-tour.mjs';
import { fakeHand, withGlobals } from '../helpers/tour-chapter-checks.mjs';

// A settings window aside at `left` (its frame only: the rect lookAt and dockPanel measure).
const settingsAt = (left) => ({ style: { visibility: '' }, getBoundingClientRect: () => ({ left, width: 540, top: 60, height: 680 }) });

// The floated region panel as ui/region-panel.mjs draws it, where it counts here: its rect, and a heading that drags it
// (a pointerdown on the heading takes it, pointermoves on the document move it, a pointerup lets go). `head: false`
// draws it without a heading yet.
function panelWorld({ left = 900, top = 300, width = PANEL_WIDTH, settings = null, head = true } = {}) {
  const rect = { left, top, width, height: 400 };
  let drag = null;
  const heading = { dispatchEvent(e) { if (e.type === 'pointerdown' && e.button === 0) drag = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top }; } };
  const el = {
    style: {},
    getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width }),
    querySelector: (s) => (s === '.an-rp-head' && head ? heading : null),
  };
  const document = {
    querySelector: (s) => (s === PANEL ? el : s === SETTINGS ? settings : null),
    querySelectorAll: () => [],
    dispatchEvent(e) {
      if (e.type === 'pointermove' && drag) { rect.left = drag.left + e.clientX - drag.x; rect.top = drag.top + e.clientY - drag.y; }
      if (e.type === 'pointerup') drag = null;
    },
  };
  return { el, rect, document };
}

// ---- section 2 item 2: the region beside its panel
test('panelDock puts the panel its width and a gap left of the right edge, never off the screen', () => {
  assert.equal(panelDock(1040, 312), 1040 - 312 - 12);
  assert.equal(panelDock(1600), 1600 - PANEL_WIDTH - 12);
  assert.equal(panelDock(1600, 300, 20), 1280);
  assert.equal(panelDock(200, 312), 6, 'a narrow screen keeps it on screen');
});

test('panelWidth measures the open panel and remembers it; the stylesheet width until one was measured', async () => {
  const w = panelWorld({ width: 340 });
  await withGlobals({ document: { querySelector: () => null } }, async () => {
    assert.equal(panelWidth(), PANEL_WIDTH);
  });
  await withGlobals({ document: w.document }, async () => {
    assert.equal(panelWidth(), 340);
  });
  await withGlobals({ document: { querySelector: () => null } }, async () => {
    assert.equal(panelWidth(), 340, 'the last measured, once the panel is closed');
  });
  // Back to the stylesheet's, for the tests after this one.
  await withGlobals({ document: panelWorld().document }, async () => panelWidth());
});

test('dockPanel drags the panel by its heading to the right of the open map, so its redraws keep the place', async () => {
  // The settings window aside at 1040: the panel docks at 1040 - 312 - 12 = 716.
  const w = panelWorld({ left: 900, top: 300, settings: settingsAt(1040) });
  await withGlobals({ innerWidth: 1600, document: w.document }, async () => {
    assert.equal(dockPanel(), 716);
    assert.equal(w.rect.left, 716, 'dragged there (region-panel keeps a dragged place through redraws)');
    assert.equal(w.rect.top, 300, 'at the height it opened at');
    assert.equal(w.el.style.left, undefined, 'its style left to the panel');
    // Already there: nothing is sent.
    w.document.dispatchEvent = () => assert.fail('no drag when it is docked');
    assert.equal(dockPanel(), 716);
  });
  // No settings window: against the screen's right edge.
  const bare = panelWorld({ left: 500 });
  await withGlobals({ innerWidth: 1600, document: bare.document }, async () => {
    assert.equal(dockPanel(), 1600 - 312 - 12);
    assert.equal(bare.rect.left, 1276);
  });
  // The settings window held hidden for a demo: the whole width too.
  const hidden = settingsAt(1040);
  hidden.style.visibility = 'hidden';
  const held = panelWorld({ left: 500, settings: hidden });
  await withGlobals({ innerWidth: 1600, document: held.document }, async () => {
    assert.equal(dockPanel(), 1276);
  });
  // No heading drawn yet (the drag moved nothing): placed by its style.
  const plain = panelWorld({ left: 500, head: false });
  await withGlobals({ innerWidth: 1600, document: plain.document }, async () => {
    assert.equal(dockPanel(), 1276);
    assert.equal(plain.el.style.left, '1276px');
  });
  // Nothing measurable (no panel, node fakes): null, nothing thrown.
  await withGlobals({ document: { querySelector: () => null } }, async () => {
    assert.equal(dockPanel(), null);
    assert.equal(dockPanel({ getBoundingClientRect: () => ({ width: 0 }) }), null);
  });
});

test('lookAt with panel: true centres the point in the open map left of where the panel docks', async () => {
  const pans = [];
  const scene = { id: 'p' };
  const canvas = { scene, stage: { scale: { x: 1 } }, animatePan: async (t) => { pans.push(t); } };
  await withGlobals({ innerWidth: 1600, canvas, document: { querySelector: (s) => (s === SETTINGS ? settingsAt(1040) : null) } }, async () => {
    await lookAt({ scene }, { x: 2000, y: 900 }, { ms: 0 });
    await lookAt({ scene }, { x: 2000, y: 900 }, { ms: 0, panel: true });
  });
  await withGlobals({ innerWidth: 1600, canvas, document: { querySelector: () => null } }, async () => {
    await lookAt({ scene }, { x: 2000, y: 900 }, { ms: 0, panel: true });
  });
  assert.equal(pans[0].x, 2000 + (800 - 520), 'without: mid 0..1040, beside the settings window');
  assert.equal(pans[1].x, 2000 + (800 - 358), 'with: mid 0..716, left of the panel docked against the window');
  assert.equal(pans[2].x, 2000 + (800 - 638), 'no window: mid 0..1276, left of the panel at the right edge');
});

test('panelOn frames the region left of the panel\'s dock, then docks the panel there before the look', async () => {
  const w = panelWorld({ left: 800, top: 450, settings: null });
  const ROOT = '[id="RegionConfig-r"]';
  const page = { sheet: false, panel: false };
  const sheet = { id: 'RegionConfig-r', rendered: false, async render() { page.sheet = true; sheet.rendered = true; }, async close() { page.sheet = false; sheet.rendered = false; } };
  const close = { click() { page.panel = false; } };
  const document = {
    ...w.document,
    querySelector: (s) => {
      if (s === `${PANEL} .an-rp-close[aria-label="Close"]`) return page.panel ? close : null;
      if (s === PANEL) return page.panel ? w.el : null;
      if (s.startsWith(ROOT)) return page.sheet ? { closest: () => null } : null;
      return null;
    },
  };
  const pans = [];
  const scene = { id: 'p' };
  const canvas = { scene, stage: { scale: { x: 0.5 } }, animatePan: async (t) => { pans.push(t); } };
  const { hand } = fakeHand();
  hand.click = async (sel) => { if (sel === `${ROOT} [data-animater-open-panel]`) page.panel = true; };
  let looked = null;
  await withGlobals({ innerWidth: 1600, document, canvas }, async () => {
    await panelOn(hand, { scene, track: (a) => a }, { sheet }, { at: { x: 3000, y: 1200 } }, async () => { looked = w.rect.left; });
  });
  // The open map 0..1276 (no settings window): its middle 638 is 162 px left of the screen's, 324 scene px at half zoom.
  assert.deepEqual(pans, [{ x: 3000 + 324, y: 1200, duration: 600 }]);
  assert.equal(looked, 1276, 'docked at the right before the look');
  assert.equal(page.panel, false, 'closed after');
});

// ---- section 2 item 10: practice creatures named on the map
test('creature shows its name as the practice tokens do', async () => {
  const { creature } = await import('../../scripts/tours/tour-kit.mjs');
  const { practiceTokenData } = await import('../../scripts/shell/cutscene-practice-scene.mjs');
  const made = [];
  const scene = { tokens: [], createEmbeddedDocuments: async (type, list) => { made.push(...list); return list; } };
  const ctx = { scene, doc: async (type, data) => ({ id: 'a1', ...data }) };
  await withGlobals({ game: { system: { documentTypes: { Actor: { npc: {} } } } } }, async () => {
    await creature(ctx, { name: 'Practice scout', x: 2, y: 3 });
  });
  assert.equal(made[0].displayName, practiceTokenData()[0].displayName, 'as Aria and Brute');
  assert.equal(made[0].displayName, 50, 'always shown');
});

// ---- RC9: a JB2A-free stand-in for a practice recipe
test('isJb2aArt knows JB2A database keys and JB2A module files, nothing else', () => {
  assert.equal(isJb2aArt('jb2a.impact.003.white'), true);
  assert.equal(isJb2aArt('JB2A.melee_generic.slash'), true);
  assert.equal(isJb2aArt('modules/jb2a_patreon/Library/Generic/Impact/Impact_01.webm'), true);
  assert.equal(isJb2aArt('modules/JB2A_DnD5e/Library/x.webm'), true);
  assert.equal(isJb2aArt('icons/svg/explosion.svg'), false);
  assert.equal(isJb2aArt('worlds/mine/jb2a-like.webm'), false);
  assert.equal(isJb2aArt(null), false);
  assert.equal(coreArtFor('cast'), 'icons/svg/fire.svg');
  assert.equal(coreArtFor('projectile'), 'icons/svg/fire.svg');
  assert.equal(coreArtFor('impact'), 'icons/svg/explosion.svg');
  assert.equal(coreArtFor('anything'), 'icons/svg/explosion.svg');
});

test('withoutJb2a swaps only JB2A art for core art and keeps the rest of the recipe (a practice finisher stays one)', () => {
  const finisher = practiceFinisher('flying');
  const shown = withoutJb2a(finisher);
  assert.notEqual(shown, finisher);
  assert.deepEqual(shown.stages[0].assets, ['icons/svg/explosion.svg']);
  assert.equal(shown.id, finisher.id, 'still the practice draft');
  assert.equal(shown.name, finisher.name, 'found again by its name');
  assert.deepEqual(shown.finisher, finisher.finisher);
  assert.equal(shown.stages[0].duration, finisher.stages[0].duration);
  assert.deepEqual(finisher.stages[0].assets, ['jb2a.impact.003.white'], 'the original untouched');
  // A mixed recipe: each stage by its kind, art that is not JB2A's kept, a stage without art left as it is.
  const mixed = { id: 'm', stages: [
    { stageId: 'c', kind: 'cast', assets: ['jb2a.cast.generic.fire', 'icons/svg/sun.svg'] },
    { stageId: 'b', kind: 'projectile', assets: ['modules/jb2a_patreon/Library/bolt.webm'] },
    { stageId: 'm', kind: 'motion', assets: [] },
  ] };
  const out = withoutJb2a(mixed);
  assert.deepEqual(out.stages.map((s) => s.assets), [['icons/svg/fire.svg', 'icons/svg/sun.svg'], ['icons/svg/fire.svg'], []]);
  assert.equal(out.stages[2], mixed.stages[2]);
  assert.deepEqual(withoutJb2a(mixed, { art: 'icons/svg/lightning.svg' }).stages[1].assets, ['icons/svg/lightning.svg'], 'one picture for all when asked');
  // Nothing of JB2A's: the same recipe.
  const core = { id: 'c', stages: [{ kind: 'impact', assets: ['icons/svg/explosion.svg'] }] };
  assert.equal(withoutJb2a(core), core);
  assert.equal(withoutJb2a(null), null);
});

test('standInFor keeps the recipe with JB2A on, and swaps its art without', async () => {
  const finisher = practiceFinisher('shattering');
  await withGlobals({ game: { modules: new Map([['jb2a_patreon', { active: true }]]) } }, async () => {
    assert.equal(standInFor(finisher), finisher);
  });
  await withGlobals({ game: { modules: new Map() } }, async () => {
    assert.deepEqual(standInFor(finisher).stages[0].assets, ['icons/svg/explosion.svg']);
  });
});

// ---- the option builders: optionShow
const TOKENS = [{ x: 1000, y: 800, width: 1, height: 1 }, { x: 1500, y: 800, width: 1, height: 1 }];

test('optionShow puts the workspace away, sets the tab aside, stages, frames again on the focus and waits over it', async () => {
  const scene = { id: 'p', grid: { size: 100 }, tokens: TOKENS };
  const pans = [], order = [];
  const classes = new Set();
  const el = { style: {}, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), remove: (c) => classes.delete(c) }, getBoundingClientRect: () => ({ left: 1040 }) };
  const app = { rendered: true, element: el, setPosition: () => {} };
  let piece = null;
  const { hand, did } = fakeHand();
  const ctx = { scene, openSettings: async (tab) => { order.push(`settings:${tab}`); return app; }, track: (a) => a, borrow() {} };
  await withGlobals({ innerWidth: 1600, innerHeight: 900, document: { querySelector: (s) => (s === SETTINGS ? el : null) }, canvas: { scene: { id: 'p' }, animatePan: async (o) => { pans.push(o); } } }, async () => {
    const got = await optionShow(ctx, 'look', {
      hand,
      stage: async (h, c) => { order.push('stage'); assert.equal(h, hand); assert.equal(c, ctx); piece = { x: 1700, y: 500, w: 300, h: 300 }; },
      focus: () => piece ?? { x: 1600, y: 800 },
    });
    assert.equal(got, app, 'the settings window, for a demo\'s keep list');
  });
  assert.deepEqual(order, ['settings:look', 'stage']);
  assert.equal(classes.has(ASIDE), true, 'aside without its topics');
  assert.equal(pans.length, 2, 'framed beside the window, then again after the stage');
  assert.equal(pans[1].y, (500 + 900) / 2, 'the second frame holds the piece the stage made');
  assert.ok(did.some(([n, p]) => n === 'moveTo' && p.x === parking().x), 'the hand waits over the focus');
  parkAt(null);
});

test('optionShow takes a focus box as it is, frames the tokens alone when the focus throws, and can leave the hand', async () => {
  const scene = { id: 'p', grid: { size: 100 }, tokens: TOKENS };
  const pans = [];
  const over = { innerWidth: 1600, innerHeight: 900, document: { querySelector: () => null }, canvas: { scene: { id: 'p' }, animatePan: async (o) => { pans.push(o); } } };
  const ctx = { scene, openSettings: async () => null };
  const { hand, did } = fakeHand();
  await withGlobals(over, async () => {
    await optionShow(ctx, 'look', { hand, focus: { x: 1700, y: 500, w: 300, h: 300 }, hover: false });
    assert.equal(pans.at(-1).y, (500 + 900) / 2);
    assert.equal(did.length, 0, 'hover: false leaves the hand where it is');
    await optionShow(ctx, 'look', { hand, focus: () => { throw new Error('not made yet'); } });
    assert.equal(pans.at(-1).y, 850, 'the tokens alone');
    // No focus: framed once, the tokens alone, no stage, no hand.
    const before = pans.length;
    did.length = 0;
    await optionShow(ctx, 'look');
    assert.equal(pans.length, before + 1);
    assert.equal(did.length, 0);
  });
  parkAt(null);
});

test('optionShow closes the workspace this play opened, unless the step wants it', async () => {
  const on = new Set();
  const apps = new Map();
  const closed = [];
  const ws = { id: 'animater-workspace', rendered: true, element: { style: { visibility: '' } }, close(o) { closed.push(o); this.rendered = false; } };
  const over = {
    document: { querySelector: (s) => (on.has(s) || s === '[data-control="animater"]' ? { closest: () => null } : null), querySelectorAll: () => [] },
    foundry: { applications: { instances: apps } },
  };
  const { hand } = fakeHand();
  hand.click = async (sel) => { if (sel === '[data-control="animater"]') on.add('[data-tool="animater"]'); if (sel === '[data-tool="animater"]') { apps.set('animater-workspace', ws); on.add('#animater-workspace .an-root'); } };
  const ctx = { track: (a) => a, borrow() {}, openSettings: async () => null };
  await withGlobals(over, async () => {
    await workspaceAt(hand, ctx, 'damage-showcase');
    await optionShow(ctx, 'lens', { workspace: true });
    assert.deepEqual(closed, [], 'a step that wants it keeps it');
    await optionShow(ctx, 'lens');
    assert.deepEqual(closed, [{ force: true }]);
  });
});
