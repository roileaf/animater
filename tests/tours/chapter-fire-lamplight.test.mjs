import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { FIRE_LAMPLIGHT_STEPS } from '../../scripts/tours/chapter-fire-lamplight.mjs';
import { fakeWorld, runTwice, applyUpdate } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden, pressesWhile } from '../helpers/tour-chapter-checks.mjs';

const OPTIONS = () => FIRE_LAMPLIGHT_STEPS.filter((s) => s.kind === 'option');
const SETUPS = () => FIRE_LAMPLIGHT_STEPS.filter((s) => s.kind === 'setup');
const keyOf = (s) => s.field ?? s.row;
const FLAMES = '.application:has(select[name="fireKind"])';
const TOOL = '[data-tool="animaterFlames"]';

const VALUES = { lightReactions: true, lightReactionsLocal: true, lightFlames: true, lightFlamesLocal: true, lightFlamesView: 'above', windFlames: true, windFlamesLocal: true, toolFlames: true, windowLight: true, windowLightLocal: true, windowGlow: true, windowGlowLocal: true, quality: 'balanced' };

// The fake world, with what this chapter opens: a sheet on every light and wall made on the practice scene, the
// lighting controls with the Flames button, and the Flames dialog, which on Apply sets what was chosen on every light of
// the scene on screen (as main.mjs setFlamesAsk does: none are selected).
function fireWorld({ values = {} } = {}) {
  const w = fakeWorld({ values: { ...VALUES, ...values } });
  const sheetOf = (id) => {
    const s = { id, rendered: false, renders: [], closes: 0, async render(options) { s.rendered = true; s.renders.push(options); return s; }, async close() { s.rendered = false; s.closes++; } };
    return s;
  };
  w.scene.lights = [];
  const sheets = [];
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    if (type === 'AmbientLight') {
      w.scene.lights.push(...docs);
      for (const d of docs) { const update = d.update; d.updates = []; d.update = async (c) => { d.updates.push(c); return update.call(d, c); }; }
    }
    for (const d of docs) { d.sheet = sheetOf(`${type}Config-${d.id}`); sheets.push(d.sheet); }
    return docs;
  };
  const lightWrites = [];
  const sceneLights = (scene) => async (type, updates) => {
    if (type !== 'AmbientLight') return [];
    for (const { _id, ...change } of updates) { lightWrites.push([scene.id, _id, change]); const d = scene.lights.find((l) => l.id === _id); if (d) applyUpdate(d, change); }
    return updates;
  };
  const embedded = w.scene.updateEmbeddedDocuments;
  const practiceLights = sceneLights(w.scene);
  w.scene.updateEmbeddedDocuments = (type, updates) => (type === 'AmbientLight' ? practiceLights(type, updates) : embedded.call(w.scene, type, updates));
  // The Flames dialog: a window in foundry's registry, there once the button is pressed.
  const frame = {};
  const dialog = { id: 'flames-dialog', element: frame, rendered: false, closes: 0, async close() { dialog.rendered = false; dialog.closes++; } };
  globalThis.foundry.applications.instances.set(dialog.id, dialog);
  let lighting = false;
  const element = (sel) => ({ click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: (s) => (s === '.application' && sel.startsWith(FLAMES) ? frame : null), dataset: {} });
  const page = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (sheets.some((s) => s.rendered && sel.startsWith(`[id="${s.id}"]`))) return element(sel);
    if (dialog.rendered && sel.startsWith(FLAMES)) return element(sel);
    if (sel === '[data-control="lighting"]' || (lighting && sel === TOOL)) return element(sel);
    if (sel.startsWith('.animater-settings [data-setting=')) return element(sel);
    return page(sel);
  };
  const { hand, did } = fakeHand();
  const click = hand.click;
  const chosen = {};
  hand.choose = async (sel, value) => { did.push(['choose', sel, value]); if (sel.startsWith(FLAMES)) chosen[[...sel.matchAll(/name="(\w+)"/g)].at(-1)[1]] = value; };
  hand.click = async (sel, ...rest) => {
    if (sel === '[data-control="lighting"]') lighting = true;
    if (sel === TOOL && lighting) dialog.rendered = true;
    if (sel === `${FLAMES} [data-action="ok"]` && dialog.rendered) {
      dialog.rendered = false;
      const change = Object.fromEntries(Object.entries(chosen).map(([k, v]) => [`flags.animater.${k}`, v]));
      const scene = globalThis.canvas.scene;
      await scene.updateEmbeddedDocuments('AmbientLight', scene.lights.map((l) => ({ _id: l.id, ...change })));
    }
    return click(sel, ...rest);
  };
  // The scene controls: the GM on the token controls, the chapter putting them back.
  const controls = { control: { name: 'tokens' }, renders: [], activations: [], async render(o) { controls.renders.push(o); }, async activate(o) { controls.activations.push(o); controls.control = { name: o.control }; } };
  globalThis.ui = { controls };
  const restore = w.restore;
  return {
    ...w, sheets, dialog, hand, did, lightWrites, controls,
    restore: () => { delete globalThis.ui; restore(); },
    light: (tag) => w.scene.lights.find((l) => l.flags?.animater?.tourPiece === tag),
    walls: (tag) => w.scene.walls.filter((x) => x.flags?.animater?.tourPiece === tag),
  };
}

test('the fire chapter claims and covers every claimed Light row and extra in order', () => {
  const chapter = chapterById('fire-lamplight');
  assert.equal(chapter.steps, FIRE_LAMPLIGHT_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['lightFlames', 'lightReactions', 'windFlames']);
  assert.deepEqual([...chapter.claims.tools], ['toolFlames']);
  assert.deepEqual([...chapter.claims.surfaces], ['light.flames', 'wall.window', 'panel.flames']);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row and extra, in the settings window order');
  assert.deepEqual(FIRE_LAMPLIGHT_STEPS.map((s) => s.kind), ['show', 'setup', 'setup', 'setup', 'option', 'option', 'option', 'option']);
  for (const s of FIRE_LAMPLIGHT_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(FIRE_LAMPLIGHT_STEPS) && FIRE_LAMPLIGHT_STEPS.every(Object.isFrozen));
});

test('its steps run on a fake hand and ctx without throwing and only ever write through ctx', async () => {
  const w = fireWorld();
  try {
    await runTwice(FIRE_LAMPLIGHT_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const s of OPTIONS()) assert.ok(set.has(keyOf(s)), `the ${keyOf(s)} step sets it through ctx.set`);
    assert.ok(w.sets.some(([k, v]) => k === 'lightFlamesView' && v === 'side'), 'the view is stepped through its choices');
    assert.ok(!w.sets.some(([k, v]) => k === 'lightFlamesView' && typeof v === 'boolean'), 'never switched off and on');
    // The night, the window by day and by night, and the wind.
    assert.equal(w.scene.environment.darknessLevel, 0.75, 'the practice scene is dark');
    const hours = w.clocks.map((c) => c.hour).filter((h) => h !== undefined);
    for (const h of [22, 14]) assert.ok(hours.includes(h), `the clock goes to ${h}`);
    assert.ok(w.clocks.some((c) => c.weather?.id === 'windy'), 'flames in the wind under a windy sky');
    // The real interface: the light's Fire and Sparks, the Flames dialog, the window select.
    assert.ok(w.did.some(([n, sel]) => n === 'click' && String(sel).endsWith('.animater-seg[aria-label="Fire"] button[data-seg="lantern"]')));
    assert.ok(w.did.some(([n, sel]) => n === 'click' && String(sel).endsWith('.animater-seg[aria-label="Sparks"] button[data-seg="true"]')));
    assert.ok(w.did.some(([n, sel, v]) => n === 'choose' && sel === `${FLAMES} select[name="fireKind"]` && v === 'brazier'));
    assert.ok(w.did.some(([n, sel, v]) => n === 'choose' && String(sel).endsWith('select[name="flags.animater.window"]') && v === 'roseWindow'));
    // What each setup left on the practice pieces.
    assert.ok(w.light('torch').updates.some((u) => u['flags.animater.fireKind'] === 'lantern'), 'the torch was made a lantern');
    assert.ok(w.lightWrites.some(([, , c]) => c['flags.animater.fireKind'] === 'brazier' && c['flags.animater.sparks'] === 'true'), 'the tool set brazier and sparks');
    const pane = w.walls('house').find((x) => x.flags.animater.window);
    assert.equal(pane?.flags.animater.window, 'roseWindow');
    // Every sheet the chapter opened is closed again, and the dialog; the controls are back on the tokens.
    for (const s of w.sheets) assert.equal(s.rendered, false, `${s.id} is closed`);
    assert.equal(w.dialog.rendered, false);
    assert.equal(w.controls.control.name, 'tokens');
    // The settings it showed are put back; quality stays at Full until the tour ends (the layer gives it back).
    for (const [key, value] of Object.entries(VALUES)) if (key !== 'quality') assert.equal(w.values[key], value, `${key} put back`);
    assert.equal(w.values.quality, 'full');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('pieces are made once across two runs', async () => {
  const w = fireWorld();
  try {
    await runTwice(FIRE_LAMPLIGHT_STEPS, w.hand, w.ctx);
    await runTwice(FIRE_LAMPLIGHT_STEPS, w.hand, w.ctx);
    const count = (type) => w.made.filter(([t]) => t === type).length;
    assert.equal(w.made.filter(([t, d]) => t === 'AmbientLight' && d?.flags?.animater?.tourPiece !== 'walk').length, 4, 'the torch, brazier, campfire and lamp, once');
    assert.equal(count('Wall'), w.walls('house').length, 'the house walls made once');
    for (const [tag, x, y, type] of [['torch', 1000, 600, 'torch'], ['brazier', 1300, 1000, 'fire'], ['campfire', 1700, 1100, 'fire']]) {
      const l = w.light(tag);
      assert.deepEqual([l.x, l.y, l.config.animation.type], [x, y, type], tag);
    }
  } finally { w.restore(); }
});

test('the windows a step opens are handed to the runner', async () => {
  const w = fireWorld();
  try {
    for (const s of SETUPS()) await s.show(w.hand, w.ctx);
    assert.ok(w.tracked.includes(w.light('torch').sheet), "the torch's configuration");
    assert.ok(w.did.some(([n, sel]) => n === 'click' && String(sel).endsWith('nav [data-tab="animation"]')), 'on its Animation tab');
    assert.ok(w.tracked.includes(w.dialog), 'the Flames dialog');
    assert.ok(w.tracked.some((t) => w.walls('house').some((x) => x.sheet === t)), "the window wall's configuration");
  } finally { w.restore(); }
});

test('a hidden tool is shown through ctx.set', async () => {
  const w = fireWorld({ values: { toolFlames: false } });
  try {
    await SETUPS()[1].show(w.hand, w.ctx);
    assert.ok(w.sets.some(([k, v]) => k === 'toolFlames' && v === true), 'shown through the layer');
    assert.deepEqual(w.controls.renders, [{ reset: true }], 'the controls drawn again');
    assert.ok(w.did.some(([n, sel]) => n === 'click' && sel === TOOL), 'and pressed');
    // fakeWorld's game.settings.set throws: reaching here means no direct write.
    assert.deepEqual(w.world, []);
  } finally { w.restore(); }
});

test('the Flames dialog only ever changes practice lights', async () => {
  const w = fireWorld();
  try {
    // The GM's own scene on screen, with a light of its own.
    const sentinel = { id: 'real-light', flags: {}, updates: [], async update(c) { sentinel.updates.push(c); } };
    const real = { id: 'real', lights: [sentinel], writes: [], async updateEmbeddedDocuments(type, u) { real.writes.push([type, u]); } };
    globalThis.canvas.scene = real;
    await SETUPS()[1].show(w.hand, w.ctx);
    assert.deepEqual(real.writes, [], "the real scene's lights are never set");
    assert.deepEqual(sentinel.updates, []);
    assert.ok(!w.did.some(([n, sel]) => n === 'click' && sel === TOOL), 'the button is not pressed off the practice scene');
    // Back on the practice scene: only its lights are set.
    globalThis.canvas.scene = w.scene;
    await SETUPS()[1].show(w.hand, w.ctx);
    assert.ok(w.lightWrites.length > 0);
    assert.ok(w.lightWrites.every(([scene]) => scene === 'practice'));
    assert.deepEqual(real.writes, []);
  } finally { w.restore(); }
});

test('the flame demos play at Full quality through ctx.set, and the GM quality is back once the chapter ends', async () => {
  const w = fireWorld({ values: { quality: 'low' } });
  try {
    // The tour's settings layer: ctx.set writes over the GM's settings, which read through it while the tour runs and
    // are the GM's own again once it ends.
    const real = { ...w.values }, layer = new Map();
    w.game.settings.get = (ns, key) => (layer.has(key) ? layer.get(key) : real[key]);
    w.ctx.set = async (key, value) => { w.sets.push([key, value]); layer.set(key, value); return value; };
    // The quality seen at every look of every step (each step's stage comes before its first pause).
    const seen = [];
    const pause = w.hand.pause;
    w.hand.pause = async (...a) => { seen.push(w.game.settings.get('animater', 'quality')); return pause(...a); };
    await runTwice(FIRE_LAMPLIGHT_STEPS, w.hand, w.ctx);
    assert.ok(seen.length > 0 && seen.every((q) => q === 'full'), 'Full at every look');
    assert.deepEqual(w.sets.filter(([k]) => k === 'quality').map(([, v]) => v), ['full'], 'raised once, never written back by a step');
    assert.equal(real.quality, 'low', "the GM's own setting is never written");
    layer.clear();
    assert.equal(w.game.settings.get('animater', 'quality'), 'low', 'back to the GM once the chapter ends');
  } finally { w.restore(); }
});

test('every step starts from plain lights, so Replay of the Flames step changes them again', async () => {
  const w = fireWorld();
  try {
    const [show, , flames] = FIRE_LAMPLIGHT_STEPS;
    await flames.show(w.hand, w.ctx);
    assert.ok(['torch', 'brazier', 'campfire', 'lamp'].every((tag) => w.light(tag).flags.animater.fireKind === 'brazier'), 'the tool made every light a brazier');
    const before = w.lightWrites.length;
    await flames.show(w.hand, w.ctx);
    assert.ok(w.lightWrites.length > before, 'Replay applies the tool again');
    await show.show(w.hand, w.ctx);
    for (const tag of ['torch', 'brazier', 'campfire', 'lamp']) {
      assert.equal(w.light(tag).flags.animater.fireKind, '', `${tag} plain again`);
      assert.equal(w.light(tag).flags.animater.sparks, '', `${tag} without sparks again`);
    }
  } finally { w.restore(); }
});

test("no step's say repeats a setting hint", () => {
  assertCaptions(FIRE_LAMPLIGHT_STEPS);
});

test("Flames on fire lights first shows the torch's Flame buttons on its Light configuration, unchanged, then closes it", async () => {
  const w = fireWorld();
  try {
    const seen = pressesWhile(w.hand, () => w.light('torch')?.sheet.rendered);
    await OPTIONS().find((s) => s.row === 'lightFlames' && !s.field).show(w.hand, w.ctx);
    const sheet = w.light('torch').sheet;
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === `[id="${sheet.id}"] nav [data-tab="animation"]`), 'on its Animation tab');
    assert.ok(seen.includes(true), 'pointed while it was open');
    assert.ok(!w.did.some(([n, s]) => n === 'click' && s.startsWith(`[id="${sheet.id}"]`) && /aria-label="Flame"/.test(s)), 'nothing clicked in it');
    assert.equal(sheet.rendered, false, 'closed');
  } finally { w.restore(); }
});

test('the rose window step starts from the painted glass, shows the daylight from inside and the night glow from outside', async () => {
  const w = fireWorld();
  try {
    const step = SETUPS()[2];
    const seen = [];
    const clock = w.ctx.clock;
    w.ctx.clock = (state) => { if (state.hour !== undefined) seen.push([state.hour, w.aria.object.controlled, w.aria.x, w.aria.y]); return clock(state); };
    await step.show(w.hand, w.ctx);
    const pane = w.walls('house').find((x) => x.flags.animater.window);
    assert.equal(pane.c[0], 1700, 'the window is in the west wall');
    assert.equal(pane.flags.animater.window, 'roseWindow');
    assert.ok(w.walls('house').every((x) => x.flags.animater.material === 'timber'), 'painted walls');
    assert.deepEqual((w.scene.flags.animater?.roofs ?? []).map((r) => r.id), ['tour-house'], 'one painted roof');
    assert.deepEqual(seen.find(([h]) => h === 14), [14, true, 2000, 600], 'by day Aria is held inside, under the faded roof');
    assert.deepEqual(seen.filter(([h]) => h === 22).at(-1), [22, false, 1000, 800], 'by night she is let go and home: the roof back, the glow seen from outside');
    // Run again: the pane is plain glass before the select is shown, never a pane with no window at all.
    const writes = [];
    const update = pane.update;
    pane.update = async (c) => { writes.push(c); return update.call(pane, c); };
    await step.show(w.hand, w.ctx);
    assert.equal(writes[0]['flags.animater.window'], 'glassWindow');
    assert.ok(!writes.some((c) => c['flags.animater.window'] === ''));
  } finally { w.restore(); }
});

test('the Flames dialog is moved to the right edge, and every step frames what it is about', async () => {
  const w = fireWorld();
  const pans = [];
  globalThis.canvas.animatePan = async (t) => { pans.push(t); };
  try {
    const placed = [];
    w.dialog.setPosition = (p) => { placed.push(p); };
    await SETUPS()[1].show(w.hand, w.ctx);
    assert.equal(placed.length, 1, 'the dialog is placed once');
    assert.equal(placed[0].top, 60);
    assert.ok(placed[0].left > 800, 'at the right edge, off the fires');
    // The option steps frame the three fires (x 1000 to 1700, y 600 to 1100), with or without the tokens.
    for (const step of OPTIONS()) {
      pans.length = 0;
      await step.show(w.hand, w.ctx);
      assert.ok(pans.length >= 2, `${keyOf(step)}: framed beside the settings and again after the stage`);
      const { y } = pans.at(-1);
      assert.ok(step.row === 'lightReactions' ? y >= 1100 && y <= 1500 : y >= 600 && y <= 1100, `${keyOf(step)}: on the fires, or the torch walk (${y})`);
    }
    // The show frames the fires and the house, and the hand waits over them.
    w.did.length = 0;
    await FIRE_LAMPLIGHT_STEPS[0].show(w.hand, w.ctx);
    assert.ok(w.did.some(([n]) => n === 'moveTo'), 'the hand comes onto the field');
  } finally { w.restore(); }
});
