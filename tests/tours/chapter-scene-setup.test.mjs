import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { SCENE_SETUP_STEPS, onWallsLayer } from '../../scripts/tours/chapter-scene-setup.mjs';
import { registerTourDemo } from '../../scripts/shell/tour-demos.mjs';
import { beginTour, endTour } from '../../scripts/shell/tour-session.mjs';
import { installTourSettings } from '../../scripts/shell/tour-settings.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden, pressesWhile } from '../helpers/tour-chapter-checks.mjs';

const OPTIONS = () => SCENE_SETUP_STEPS.filter((s) => s.kind === 'option');
const SETUPS = () => SCENE_SETUP_STEPS.filter((s) => s.kind === 'setup');
const keyOf = (s) => s.field ?? s.row;
const ASK = '.application:has(.animater-handout-ask)';

// The fake world, with what this chapter opens: the practice scene's sheet, a sheet on every wall made there, a sheet on
// the practice journal, the handout dialog (a framed app in foundry's registry), and a page that answers any selector
// under an open sheet or the dialog. A recording arrival demo stands in for main.mjs's playArrival.
function sceneWorld() {
  const w = fakeWorld({ values: { sceneArrival: 'off', sceneArrivalLocal: true, handoutArrival: 'off', handoutArrivalLocal: true, mapMaking: true, paintedWalls: true, paintedWallsLocal: true, toolDecorate: true } });
  const sheetOf = (id) => {
    const s = { id, rendered: false, renders: [], closes: 0, async render(options) { s.rendered = true; s.renders.push(options); return s; }, async close() { s.rendered = false; s.closes++; } };
    return s;
  };
  w.scene.sheet = sheetOf('SceneConfig-practice');
  const sheets = [w.scene.sheet];
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    for (const d of docs) { d.sheet = sheetOf(`${type}Config-${d.id}`); sheets.push(d.sheet); }
    return docs;
  };
  const doc = w.ctx.doc;
  w.ctx.doc = async (type, data) => {
    const d = await doc(type, data);
    if (type === 'JournalEntry') {
      d.pages = (data.pages ?? []).map((p, i) => ({ id: `page${i}`, ...p }));
      d.sheet = sheetOf(`JournalSheet-${d.id}`);
      sheets.push(d.sheet);
    }
    return d;
  };
  // The handout dialog: one framed window, its element the frame every selector under it closes on.
  const frame = { id: 'ask-frame' };
  const ask = { id: 'handout-ask', element: frame, rendered: true, closes: 0, close() { ask.closes++; } };
  globalThis.foundry.applications.instances.set(ask.id, ask);
  const element = (sel, closest = null) => ({ click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => closest, dataset: {} });
  const page = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (sheets.some((s) => s.rendered && sel.startsWith(`[id="${s.id}"]`))) return element(sel);
    if (sel.startsWith(ASK)) return element(sel, frame);
    if (sel === '[data-control="animater"]' || sel.startsWith('[data-tool="')) return element(sel);
    return page(sel);
  };
  // Switching scenes is never how an arrival plays.
  const views = [];
  w.scene.view = () => { views.push('practice'); throw new Error('a tour never switches scenes'); };
  const real = { id: 'real', flags: {}, update: () => { throw new Error('a tour never writes a real scene'); }, view: () => { views.push('real'); throw new Error('a tour never switches scenes'); } };
  w.game.scenes = { contents: [real, w.scene], get: (id) => [real, w.scene].find((s) => s.id === id), find: (fn) => [real, w.scene].find(fn), [Symbol.iterator]: () => [real, w.scene][Symbol.iterator]() };
  w.game.journal = { find: () => undefined, contents: [] };
  const arrivals = [];
  registerTourDemo('arrival', (scene) => { arrivals.push([scene, scene?.flags?.animater?.arrival ?? '', w.values.sceneArrival]); });
  beginTour('gm1');
  const restore = w.restore;
  w.restore = () => { endTour(); restore(); };
  return { ...w, sheets, ask, arrivals, views, wall: () => w.scene.walls.find((x) => x.flags?.animater?.tourPiece === 'scene-wall') };
}

test('the scene setup chapter claims and covers every claimed Scenes row in order', () => {
  const chapter = chapterById('scene-setup');
  assert.equal(chapter.steps, SCENE_SETUP_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['sceneArrival', 'handoutArrival', 'mapMaking', 'paintedWalls']);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row and extra, in the settings window order');
  const kinds = SCENE_SETUP_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.deepEqual(kinds.slice(1, 4), ['setup', 'setup', 'setup']);
  assert.deepEqual(kinds.slice(4), OPTIONS().map(() => 'option'), 'the options come last');
  for (const s of SCENE_SETUP_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(SCENE_SETUP_STEPS) && SCENE_SETUP_STEPS.every(Object.isFrozen));
});

test('its steps run on a fake hand and ctx without throwing and only ever write through ctx', async () => {
  const w = sceneWorld();
  try {
    const { hand, did } = fakeHand();
    await runTwice(SCENE_SETUP_STEPS, hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const s of OPTIONS()) assert.ok(set.has(keyOf(s)), `the ${keyOf(s)} step sets it through ctx.set`);
    // Made once across Back and Replay: the wall and the handout.
    const walls = w.made.filter(([t]) => t === 'Wall');
    assert.equal(walls.length, 1, 'the wall is made once');
    assert.deepEqual(walls[0][1].c, [700, 600, 1400, 600]);
    assert.equal(w.made.filter(([t]) => t === 'JournalEntry').length, 1, 'the handout is made once');
    const journal = w.made.find(([t]) => t === 'JournalEntry')[1];
    assert.equal(journal.name, 'Practice handout');
    assert.deepEqual(journal.pages, [{ name: 'Map', type: 'image', src: 'icons/svg/village.svg' }]);
    assert.equal(w.wall().flags.animater.material, 'brick', 'the practice wall is painted brick');
    // The real interface: the scene tab's fields, the handout dialog's entry and the wall's material.
    const chose = (end, value) => did.some(([n, sel, v]) => n === 'choose' && String(sel).endsWith(end) && String(v) === value);
    assert.ok(chose('select[name="flags.animater.acoustics"]', 'hall'));
    assert.ok(chose('select[name="flags.animater.arrival"]', 'dawn'));
    assert.ok(chose('select[name="entry"]', 'unroll'));
    assert.ok(chose('select[name="flags.animater.material"]', 'brick'));
    assert.equal(did.filter(([n, sel]) => n === 'tick' && String(sel).endsWith('input[name="flags.animater.underground"]')).length % 2, 0, 'underground ticked on and off again');
    assert.ok(did.some(([n, sel]) => n === 'click' && sel === `${ASK} [data-action="preview"]`), 'the handout is previewed');
    assert.ok(did.some(([n, sel]) => n === 'click' && sel === `${ASK} [data-action="cancel"]`), 'then the dialog is cancelled');
    assert.ok(!did.some(([n, sel]) => n === 'click' && String(sel).includes('[data-action="save"]')), 'the handout dialog is never saved');
    assert.ok(!did.some(([n, sel]) => n === 'click' && String(sel).includes('type="submit"')), 'no sheet is submitted');
    // Every sheet the chapter opened is closed again.
    for (const s of w.sheets) assert.equal(s.rendered, false, `${s.id} is closed`);
    // The settings it showed are put back.
    assert.equal(w.values.sceneArrival, 'off');
    assert.equal(w.values.handoutArrival, 'off');
    assert.equal(w.values.mapMaking, true);
    assert.equal(w.values.paintedWalls, true);
    assertNoForbidden(did);
  } finally { w.restore(); }
});

test('the windows a step opens are handed to the runner', async () => {
  const w = sceneWorld();
  try {
    const { hand } = fakeHand();
    for (const s of SETUPS()) await s.show(hand, w.ctx);
    assert.ok(w.tracked.includes(w.scene.sheet), 'the scene sheet');
    assert.ok(w.tracked.includes(w.wall().sheet), "the wall's configuration");
    const journal = w.sheets.find((s) => s.id.startsWith('JournalSheet-'));
    assert.ok(journal && w.tracked.includes(journal), 'the journal sheet');
    assert.ok(w.tracked.includes(w.ask), 'the handout dialog');
    assert.ok(w.scene.sheet.renders.every((o) => o.force === true));
    assert.ok(journal.renders.every((o) => o.pageId === 'page0'), 'the journal opens on its page, so the dialog asks about it');
  } finally { w.restore(); }
});

test('the arrival steps play through tourDemo, never by switching scenes', async () => {
  const w = sceneWorld();
  try {
    const { hand } = fakeHand();
    await runTwice(SCENE_SETUP_STEPS, hand, w.ctx);
    assert.deepEqual(w.views, [], 'no scene is viewed');
    assert.ok(w.arrivals.length >= 4);
    assert.ok(w.arrivals.every(([scene]) => scene === w.scene), 'only the practice scene arrives');
    const beats = w.arrivals.map(([, flag, setting]) => flag || setting);
    assert.equal(beats[0], 'sweep', 'the show step arrives with a sweep');
    assert.ok(beats.includes('dawn'), 'the scene tab step arrives at dawn');
    assert.ok(beats.includes('settle') && beats.includes('storm'), 'the world setting shown on a scene that says nothing');
    // The scene's own say is written on the practice scene only.
    assert.ok(w.sets.some(([k, v]) => k === 'sceneArrivalLocal' || k === 'sceneArrival'), 'arrivals turned on through ctx.set');
  } finally { w.restore(); }
});

test('an arrival is not replayed on a scene other than the practice one', async () => {
  const w = sceneWorld();
  try {
    globalThis.canvas.scene = { id: 'real', flags: {} };
    const { hand } = fakeHand();
    await SCENE_SETUP_STEPS[0].show(hand, w.ctx);
    assert.equal(w.arrivals.length, 0);
  } finally { w.restore(); }
});

test('a step cut short (Next, Back or Stop) closes the handout dialog and the journal', async () => {
  const w = sceneWorld();
  try {
    const { hand } = fakeHand();
    // The pause after Preview is where the hand is cut.
    hand.pause = async (ms) => { if (ms === 2600) throw new Interrupted(); };
    const handout = SETUPS()[1];
    await assert.rejects(handout.show(hand, w.ctx), Interrupted);
    assert.ok(w.ask.closes >= 1, 'the dialog is closed');
    const journal = w.sheets.find((s) => s.id.startsWith('JournalSheet-'));
    assert.equal(journal.rendered, false, 'the journal is closed');
  } finally { w.restore(); }
});

test('a cut handout run that wakes after the next step began still closes its own dialog, not the shared journal', async () => {
  const w = sceneWorld();
  try {
    const { hand } = fakeHand();
    const next = fakeHand().hand;
    // Back: the next step begins while this one sleeps after Preview, then its pause wakes with Interrupted.
    hand.pause = async (ms) => { if (ms === 2600) { await SCENE_SETUP_STEPS[0].show(next, w.ctx); throw new Interrupted(); } };
    await assert.rejects(SETUPS()[1].show(hand, w.ctx), Interrupted);
    assert.ok(w.ask.closes >= 1, 'its own dialog is closed');
    const journal = w.sheets.find((s) => s.id.startsWith('JournalSheet-'));
    assert.equal(journal.rendered, true, 'the journal is left to the step now running');
  } finally { w.restore(); }
});

test("a hidden brush button is shown through ctx.set, and the GM's choice comes back when the tour ends", async () => {
  const w = sceneWorld();
  try {
    w.values.toolDecorate = false;
    // The real settings layer (shell/tour-settings.mjs) under ctx.set, as tour-chapter.mjs wires it: writes stay in
    // the layer while touring and every layered key is replayed with its real value when the tour ends.
    installTourSettings(w.game);
    w.ctx.set = async (key, value) => { w.sets.push([key, value]); return w.game.settings.set('animater', key, value); };
    const { hand } = fakeHand();
    await OPTIONS().find((s) => s.row === 'mapMaking').show(hand, w.ctx);
    const keys = w.sets.map(([k, v]) => `${k}=${v}`);
    assert.ok(keys.includes('toolDecorate=true'), 'the brush button is shown through ctx.set');
    assert.ok(keys.indexOf('toolDecorate=true') < keys.indexOf('mapMaking=false'), 'shown before the switch is flipped');
    assert.equal(w.game.settings.get('animater', 'toolDecorate'), true, 'shown while the tour runs');
    endTour();
    assert.equal(w.game.settings.get('animater', 'toolDecorate'), false, "the GM's hidden button comes back");
    assert.equal(w.values.toolDecorate, false, 'nothing was saved');
    assert.equal(w.game.settings.get('animater', 'mapMaking'), true);
  } finally { w.restore(); }
});

test("no step's say repeats a setting hint", () => {
  assertCaptions(SCENE_SETUP_STEPS);
});

test("Handouts first shows the scene's own Handouts on its Scene configuration, unchanged, then closes it", async () => {
  const w = sceneWorld();
  try {
    const { hand, did } = fakeHand();
    const seen = pressesWhile(hand, () => w.scene.sheet.rendered);
    await OPTIONS().find((s) => s.row === 'handoutArrival').show(hand, w.ctx);
    assert.ok(did.some(([n, s]) => n === 'click' && s === '[id="SceneConfig-practice"] nav [data-tab="animater"]'), 'on its Animater tab');
    assert.ok(seen.includes(true), 'pointed while it was open');
    assert.ok(!did.some(([n, s]) => n === 'choose' && /flags\.animater\.handout"/.test(s)), 'never chosen');
    assert.equal(w.scene.sheet.rendered, false, 'closed');
  } finally { w.restore(); }
});

test("Arrival first shows the scene's own Arrival on its Scene configuration, unchanged, then closes it", async () => {
  const w = sceneWorld();
  try {
    const { hand, did } = fakeHand();
    const seen = pressesWhile(hand, () => w.scene.sheet.rendered);
    await OPTIONS().find((s) => s.row === 'sceneArrival').show(hand, w.ctx);
    assert.ok(did.some(([n, s]) => n === 'click' && s === '[id="SceneConfig-practice"] nav [data-tab="animater"]'), 'on its Animater tab');
    assert.ok(seen.includes(true), 'pointed while it was open');
    assert.ok(!did.some(([n, s]) => n === 'choose' && /flags\.animater\.arrival"/.test(s)), 'never chosen');
    assert.equal(w.scene.sheet.rendered, false, 'closed');
  } finally { w.restore(); }
});

// Roi: "fix what needs fixing". The Painted walls hint named a Scene configuration field that never existed; walls are
// painted by the material each one is given. The step shows that place: the wall's own sheet, its Material.
test('the painted walls step shows where a wall is given its material, and the hint names that place', async () => {
  const { readFileSync } = await import('node:fs');
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  const at = main.indexOf('skyPair("paintedWalls"'), hint = main.slice(at, at + 1200);
  assert.ok(!hint.includes("Paint this map's walls"), 'no field that does not exist');
  assert.ok(hint.includes("a wall's own configuration") && hint.includes('Walls tab'), 'the places a material is set');
  assert.ok(hint.includes('Walls without a material stay as Foundry draws them.'));
  const w = sceneWorld();
  try {
    const { hand, did } = fakeHand();
    const seen = pressesWhile(hand, () => w.wall()?.sheet?.rendered === true);
    const step = OPTIONS().find((s) => keyOf(s) === 'paintedWalls');
    await step.show(hand, w.ctx);
    const wall = w.wall();
    assert.ok(wall.sheet.renders.length >= 1, "the wall's sheet is opened");
    assert.ok(seen.includes(true), 'its Material pointed at while it was open');
    assert.equal(wall.sheet.rendered, false, 'and closed again');
    assert.ok(!did.some(([n, s]) => n === 'choose' && /flags\.animater\.material"/.test(s)), 'never chosen');
  } finally { w.restore(); }
});

test('onWallsLayer shows the Walls layer for the look, then gives the GM their layer back, even when cut short', async () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'canvas');
  const layer = (name) => ({ name, activate() { canvas.activeLayer = this; } });
  const canvas = { tokens: layer('tokens'), walls: layer('walls'), lighting: layer('lighting') };
  canvas.activeLayer = canvas.lighting;
  Object.defineProperty(globalThis, 'canvas', { value: canvas, configurable: true, writable: true });
  try {
    let during = null;
    await onWallsLayer(async () => { during = canvas.activeLayer.name; });
    assert.equal(during, 'walls', 'the Walls layer while it plays');
    assert.equal(canvas.activeLayer.name, 'lighting', "the GM's own layer back");
    await assert.rejects(onWallsLayer(async () => { throw new Interrupted(); }));
    assert.equal(canvas.activeLayer.name, 'lighting', 'back after a Stop too');
    // A later step that chose another layer meanwhile is left be.
    await onWallsLayer(async () => { canvas.tokens.activate(); });
    assert.equal(canvas.activeLayer.name, 'tokens');
    // Already on the Walls layer: nothing changes.
    canvas.walls.activate();
    await onWallsLayer(async () => {});
    assert.equal(canvas.activeLayer.name, 'walls');
  } finally { if (was) Object.defineProperty(globalThis, 'canvas', was); else delete globalThis.canvas; }
});

test('Painted walls off shows the wall on the Walls layer (as Foundry draws it), on the token layer again after', async () => {
  const w = sceneWorld();
  const layer = (name) => ({ name, activate() { globalThis.canvas.activeLayer = this; } });
  Object.assign(globalThis.canvas, { tokens: layer('tokens'), walls: layer('walls') });
  globalThis.canvas.activeLayer = globalThis.canvas.tokens;
  const seen = [];
  const { hand } = fakeHand();
  const pause = hand.pause;
  hand.pause = async (...a) => { seen.push([w.values.paintedWalls, globalThis.canvas.activeLayer.name]); return pause(...a); };
  try {
    await OPTIONS().find((s) => s.row === 'paintedWalls').show(hand, w.ctx);
    assert.ok(seen.some(([on, l]) => on === false && l === 'walls'), 'off: the Walls layer');
    assert.ok(seen.some(([on, l]) => on === true && l === 'tokens'), 'on: the token layer');
    assert.equal(globalThis.canvas.activeLayer.name, 'tokens', 'left on the token layer');
  } finally { w.restore(); }
});

test('the scene arriving has the hand resting over the field, not where a step left it', async () => {
  const w = sceneWorld();
  globalThis.canvas.animatePan = async () => {};
  const { hand, did } = fakeHand();
  try {
    await SCENE_SETUP_STEPS[0].show(hand, w.ctx);
    const moves = did.filter(([n]) => n === 'moveTo');
    assert.ok(moves.length, 'the hand moved');
    assert.equal(moves.at(-1)[1].y, 450, "to the framed field's middle");
  } finally { w.restore(); }
});
