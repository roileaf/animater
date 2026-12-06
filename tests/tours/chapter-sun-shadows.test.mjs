import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { SUN_SHADOWS_STEPS } from '../../scripts/tours/chapter-sun-shadows.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden, pressesWhile } from '../helpers/tour-chapter-checks.mjs';

const OPTIONS = () => SUN_SHADOWS_STEPS.filter((s) => s.kind === 'option');
const SETUPS = () => SUN_SHADOWS_STEPS.filter((s) => s.kind === 'setup');
const keyOf = (s) => s.field ?? s.row;
const optionFor = (row, field) => OPTIONS().find((s) => s.row === row && s.field === field);
const SUN_MENU = '.animater-settings [data-menu="sunMenu"]';

const VALUES = {
  groundShadows: true, shadowsOverTokens: true, shadowShapes: true, lightShadows: true, wallShadows: true, wallShadowHeight: 2, windowLight: true, canopyLight: true,
  roofLight: true, cloudShadows: true, surfaceGlints: true, heatShimmer: true, windowGlow: true, sunColor: true, sunColorStrength: 0.6, timeOfDayColor: true,
  darknessBySun: false, moonLight: true, moonDimLight: true, quality: 'balanced', mapDistortion: true,
};
for (const key of ['groundShadows', 'shadowsOverTokens', 'shadowShapes', 'lightShadows', 'wallShadows', 'windowLight', 'canopyLight', 'roofLight', 'cloudShadows', 'surfaceGlints', 'heatShimmer', 'windowGlow', 'sunColor']) VALUES[`${key}Local`] = true;

// The fake world, with what this chapter opens: the practice scene's sheet, a sheet on every tile and wall made there,
// the sun menu (a window in foundry's registry, there once its button is pressed), and a page that answers any selector
// under an open sheet or the sun menu. The sun dial records any pointer it is given.
function sunWorld({ modules = [] } = {}) {
  const w = fakeWorld({ modules, values: { ...VALUES } });
  const sheetOf = (id) => {
    const s = { id, rendered: false, renders: [], closes: 0, async render(options) { s.rendered = true; s.renders.push(options); return s; }, async close() { s.rendered = false; s.closes++; } };
    return s;
  };
  w.scene.sheet = sheetOf('SceneConfig-practice');
  w.scene.tiles = [];
  w.scene.lights = [];
  const sheets = [w.scene.sheet];
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    ({ Tile: w.scene.tiles, AmbientLight: w.scene.lights })[type]?.push(...docs);
    for (const d of docs) { d.sheet = sheetOf(`${type}Config-${d.id}`); sheets.push(d.sheet); }
    return docs;
  };
  // Tiles taken up again (the Roof shadows step's shelter), recorded.
  const deleted = [];
  w.scene.deleteEmbeddedDocuments = async (type, ids) => {
    deleted.push([type, ...ids]);
    const list = ({ Tile: w.scene.tiles, AmbientLight: w.scene.lights })[type];
    if (list) for (const i of ids) { const at = list.findIndex((d) => d.id === i); if (at >= 0) list.splice(at, 1); }
    return ids;
  };
  // The sun menu: rendered once the settings row's button is pressed.
  const menu = { id: 'animater-sun', rendered: false, closes: 0, async close() { menu.rendered = false; menu.closes++; } };
  globalThis.foundry.applications.instances.set(menu.id, menu);
  const dial = [];
  const element = (sel) => ({
    click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {},
    setPointerCapture() { dial.push(['capture', sel]); },
    dispatchEvent(e) { dial.push([e.type, sel]); },
  });
  const page = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (sheets.some((s) => s.rendered && sel.startsWith(`[id="${s.id}"]`))) return element(sel);
    if (menu.rendered && sel.startsWith('#animater-sun')) return element(sel);
    if (sel === SUN_MENU || sel.startsWith('.animater-settings [data-setting=')) return element(sel);
    return page(sel);
  };
  const { hand, did } = fakeHand();
  const click = hand.click;
  hand.click = async (sel, ...rest) => { if (sel === SUN_MENU) menu.rendered = true; return click(sel, ...rest); };
  const sunWrites = [];
  const update = w.scene.update;
  w.scene.update = async (change) => { if (Object.keys(change).some((k) => k.startsWith('flags.animater.sun'))) sunWrites.push(structuredClone(change)); return update.call(w.scene, change); };
  return { ...w, sheets, menu, dial, hand, did, sunWrites, deleted, tile: (tag) => w.scene.tiles.find((t) => t.flags?.animater?.tourPiece === tag), walls: (tag) => w.scene.walls.filter((x) => x.flags?.animater?.tourPiece === tag) };
}

test('the sun chapter claims and covers every claimed Light row and extra in order', () => {
  const chapter = chapterById('sun-shadows');
  assert.equal(chapter.steps, SUN_SHADOWS_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['groundShadows', 'shadowsOverTokens', 'shadowShapes', 'lightShadows', 'wallShadows', 'windowLight', 'canopyLight', 'roofLight', 'cloudShadows', 'surfaceGlints', 'heatShimmer', 'windowGlow', 'sunMenu', 'sunColor']);
  assert.deepEqual([...chapter.claims.surfaces], ['menu.sun', 'scene.sun', 'tile.sunlight', 'wall.shadow']);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row and extra, in the settings window order');
  assert.ok(OPTIONS().some((s) => s.row === 'sunMenu' && !s.field), 'the sun menu row has its step');
  const kinds = SUN_SHADOWS_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.deepEqual(kinds.slice(1, 5), ['setup', 'setup', 'setup', 'setup']);
  assert.deepEqual(kinds.slice(5), OPTIONS().map(() => 'option'), 'the options come last');
  for (const s of SUN_SHADOWS_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(SUN_SHADOWS_STEPS) && SUN_SHADOWS_STEPS.every(Object.isFrozen));
});

test('its steps run on a fake hand and ctx without throwing and only ever write through ctx', async () => {
  const w = sunWorld({ modules: ['calendaria'] });
  try {
    await runTwice(SUN_SHADOWS_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    // The sun menu is a window, darkness by sun only explained, and the time of day colour a sweep of the clock.
    for (const s of OPTIONS().filter((o) => !['sunMenu', 'darknessBySun', 'moonDimLight', 'timeOfDayColor'].includes(keyOf(o)))) assert.ok(set.has(keyOf(s)), `the ${keyOf(s)} step sets it through ctx.set`);
    assert.ok(w.sets.some(([k, v]) => k === 'quality' && v === 'full'), 'heat shimmer is shown at Full quality');
    // The clock: the show sweeps the day, the options set their hours and weather.
    const hours = w.clocks.map((c) => c.hour).filter((h) => h !== undefined);
    for (const h of [10, 19, 16, 22, 13, 12, 21, 18.8, 17, 20, 23]) assert.ok(hours.includes(h), `the clock goes to ${h}`);
    assert.ok(w.clocks.some((c) => c.weather?.id === 'overcast'), 'cloud shadows under an overcast sky');
    // The real interface: the tile's sunlight and the sun modes.
    assert.ok(w.did.some(([n, sel, v]) => n === 'choose' && String(sel).endsWith('select[name="flags.animater.sunlight"]') && v === 'tree'));
    assert.ok(w.did.some(([n, sel]) => n === 'click' && sel === '#animater-sun [data-mode="fixed"]'), 'the sun menu goes to Fixed');
    assert.ok(!w.did.some(([n, sel]) => n === 'click' && String(sel).includes('type="submit"')), 'no window is saved');
    // Every sheet the chapter opened is closed again, and the sun menu.
    for (const s of w.sheets) assert.equal(s.rendered, false, `${s.id} is closed`);
    assert.equal(w.menu.rendered, false, 'the sun menu is closed');
    // The settings it showed are put back.
    for (const [key, value] of Object.entries(VALUES)) if (key !== 'quality') assert.equal(w.values[key], value, `${key} put back`);
    // Aria is home again after walking under the oak.
    assert.deepEqual([w.aria.x, w.aria.y], [1000, 800]);
    assert.ok(w.aria.updates.some((u) => u.x === 700 && u.y === 800), 'she walked under the oak');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('pieces are made once across two runs', async () => {
  const w = sunWorld();
  try {
    await runTwice(SUN_SHADOWS_STEPS, w.hand, w.ctx);
    await runTwice(SUN_SHADOWS_STEPS, w.hand, w.ctx);
    const count = (type) => w.made.filter(([t]) => t === type).length;
    const house = w.walls('house');
    assert.ok(house.length >= 4, 'the house is walled');
    assert.equal(count('Wall'), house.length, 'the house walls made once');
    // The oak once; the Roof shadows step's shelter once per run of it (four runs), each taken up by the next stage.
    const tiles = w.made.filter(([t]) => t === 'Tile').map(([, d]) => d.flags.animater.tourPiece);
    assert.equal(tiles.filter((t) => t === 'oak').length, 1, 'the oak, once');
    assert.equal(tiles.filter((t) => t === 'shelter').length, 4, 'a shelter per Roof shadows run');
    assert.equal(w.tile('shelter'), undefined, 'no shelter left after the steps after it');
    assert.ok(!tiles.includes('roof'), 'no house glyph laid over the painted roof');
    const oak = w.tile('oak');
    assert.deepEqual([oak.x, oak.y, oak.width, oak.height, oak.elevation], [600, 500, 300, 300, 20]);
    assert.equal(oak.texture.src, 'icons/svg/oak.svg');
    assert.equal(oak.flags.animater.sunlight, 'tree');
    const shelter = w.made.find(([t, d]) => t === 'Tile' && d.flags.animater.tourPiece === 'shelter')[1];
    assert.equal(shelter.flags.animater.sunlight, 'roof');
    assert.equal(shelter.texture.src, 'icons/svg/house.svg');
    // The painted roof: one entry in the scene's roofs, however often the house is staged.
    assert.deepEqual((w.scene.flags.animater?.roofs ?? []).map((r) => r.id), ['tour-house']);
    // The window in the west wall, toward the afternoon sun.
    const pane = house.filter((x) => x.flags.animater.window);
    assert.equal(pane.length, 1);
    assert.equal(pane[0].c[0], pane[0].c[2]);
    assert.equal(pane[0].c[0], 1700, 'the west wall');
    assert.ok(house.every((x) => x.flags.animater.material === 'timber'), 'painted timber walls');
    const regions = w.scene.regions.map((r) => r.flags?.animater?.tourPiece).sort();
    assert.deepEqual(regions, ['house-floor', 'house-roof', 'pond', 'sand'], 'the house is a painted building: its floor and its roof region');
    assert.equal(count('Region'), 4);
    const pond = w.scene.regions.find((r) => r.flags.animater.tourPiece === 'pond');
    assert.equal(pond.shapes[0].type, 'ellipse');
    assert.equal(pond.flags.animater.waterKind, 'still');
    assert.equal(pond.flags.animater.floor, 'water');
    assert.equal(w.scene.regions.find((r) => r.flags.animater.tourPiece === 'sand').flags.animater.floor, 'sand');
    const torch = w.scene.lights.find((l) => l.flags.animater.tourPiece === 'torch');
    assert.equal(torch.config.animation.type, 'torch');
    assert.equal(count('AmbientLight'), w.scene.lights.length, 'lights made once');
  } finally { w.restore(); }
});

test('the windows a step opens are handed to the runner', async () => {
  const w = sunWorld();
  try {
    for (const s of SETUPS()) await s.show(w.hand, w.ctx);
    assert.ok(w.tracked.includes(w.menu), 'the sun menu');
    assert.ok(w.tracked.includes(w.scene.sheet), 'the scene sheet');
    assert.ok(w.tracked.includes(w.tile('oak').sheet), "the oak's configuration");
    assert.ok(w.tracked.some((t) => w.walls('house').some((x) => x.sheet === t)), "a house wall's configuration");
    assert.ok(w.did.some(([n, sel]) => n === 'click' && String(sel).endsWith('nav [data-tab="overhead"]')), 'the tile opens on its Overhead tab');
  } finally { w.restore(); }
});

test('the scene sun is written to the practice scene, not dragged', async () => {
  const w = sunWorld();
  try {
    const step = SETUPS()[1];
    await step.show(w.hand, w.ctx);
    assert.ok(w.did.some(([n, sel]) => n === 'click' && String(sel).endsWith('[data-scene-group="sun"] [data-mode="fixed"]')), 'Fixed is pressed');
    assert.ok(w.did.some(([n]) => n === 'press'), 'the hand points at the dial');
    assert.ok(!w.dial.some(([kind]) => kind === 'capture' || kind === 'pointerdown'), 'the dial is never driven by a pointer');
    assert.ok(!w.did.some(([n, sel]) => (n === 'drag' || n === 'click') && String(sel).includes('.an-sun-dial')));
    const fixed = w.sunWrites.map((c) => c['flags.animater.sun']).filter((s) => s?.mode === 'fixed');
    assert.deepEqual(fixed.map((s) => s.from), [225, 315], 'the sun moves round on the practice scene');
    assert.equal(w.scene.sheet.rendered, false, 'closed after');
  } finally { w.restore(); }
});

test('the wall shadow step skips the height fields when wall-height is active', async () => {
  for (const [modules, heights] of [[[], true], [['wall-height'], false]]) {
    const w = sunWorld({ modules });
    try {
      // What the hand went to: point() measures the element it moves to.
      const pointed = [];
      const query = globalThis.document.querySelector;
      globalThis.document.querySelector = (sel) => { const el = query(sel); if (el) el.getBoundingClientRect = () => { pointed.push(sel); return { left: 0, top: 0, width: 10, height: 10 }; }; return el; };
      await SETUPS()[3].show(w.hand, w.ctx);
      assert.ok(pointed.some((s) => s.endsWith('input[name="flags.animater.noShadow"]')), 'the switch is shown');
      assert.equal(pointed.some((s) => s.endsWith('input[name="flags.animater.shadowTop"]')), heights, `shadow top ${heights ? 'shown' : 'skipped'}`);
      assert.equal(pointed.some((s) => s.endsWith('input[name="flags.animater.shadowBottom"]')), heights, `shadow bottom ${heights ? 'shown' : 'skipped'}`);
      assert.ok(w.walls('house').every((x) => !x.sheet.rendered), 'the wall configuration is closed');
    } finally { w.restore(); }
  }
});

test('darknessBySun is explain only', async () => {
  const step = optionFor('sunColor', 'darknessBySun');
  assert.equal(step.explainOnly, true);
  const w = sunWorld();
  try {
    await step.show(w.hand, w.ctx);
    assert.ok(!w.sets.some(([k]) => k === 'darknessBySun'), 'it is only pointed at');
    assert.ok(w.did.some(([n]) => n === 'press'), 'the hand points at it');
  } finally { w.restore(); }
});

test('the moon step plays nothing without a calendar module', async () => {
  const step = optionFor('sunColor', 'moonLight');
  assert.equal(typeof step.needs, 'function');
  assert.equal(step.needs((id) => id === 'calendaria'), true);
  assert.equal(step.needs((id) => id === 'foundryvtt-simple-calendar-reborn'), true);
  assert.equal(step.needs(() => false), false);
  assert.match(step.without, /Calendaria or Simple Calendar Reborn/);
  // The runner only pauses on it, and says what turns it on.
  const registry = new Map([['animater.moonLight', { name: 'Moonlight', hint: 'By night.' }]]);
  const chapter = { steps: [step] };
  const [shown] = chapterSteps(chapter, registry, {}, null, { active: () => false, env: { isGM: true, systemId: 'pf2e', modules: new Set() } });
  assert.match(shown.say, /Calendaria or Simple Calendar Reborn/);
  // Run straight on a world with no calendar, it still sets nothing and plays nothing.
  const w = sunWorld();
  try {
    await step.show(w.hand, w.ctx);
    assert.ok(!w.sets.some(([k]) => k === 'moonLight'), 'moonlight is not switched');
    assert.ok(!w.clocks.some((c) => c.hour === 23), 'the night is not shown');
  } finally { w.restore(); }
  // With Calendaria, the night and the switch.
  const v = sunWorld({ modules: ['calendaria'] });
  try {
    await step.show(v.hand, v.ctx);
    assert.ok(v.sets.some(([k]) => k === 'moonLight'));
    assert.ok(v.clocks.some((c) => c.hour === 23));
  } finally { v.restore(); }
});

test("no step's say repeats a setting hint", () => {
  assertCaptions(SUN_SHADOWS_STEPS);
});

test('Light through trees, Roof shadows and the Sun menu first show the configuration window their caption names, unchanged', async () => {
  for (const [row, sheetOf, tab, field] of [
    ['canopyLight', (w) => w.tile('oak').sheet, 'overhead', /sunlight/],
    ['roofLight', (w) => w.sheets.find((s) => s.id.startsWith('TileConfig-') && s.id !== w.tile('oak')?.sheet.id), 'overhead', /sunlight/],
    ['sunMenu', (w) => w.scene.sheet, 'animater', /animater-sun|data-mode/],
    ['sunColor', (w) => w.scene.sheet, 'animater', /skyColour/],
  ]) {
    const w = sunWorld();
    try {
      const seen = pressesWhile(w.hand, () => w.sheets.some((s) => s.rendered && s.id !== 'none'));
      await optionFor(row).show(w.hand, w.ctx);
      const sheet = sheetOf(w);
      assert.ok(w.did.some(([n, s]) => n === 'click' && s === `[id="${sheet.id}"] nav [data-tab="${tab}"]`), `${row}: on its ${tab} tab`);
      assert.ok(seen.includes(true), `${row}: pointed while it was open`);
      assert.ok(!w.did.some(([n, s]) => ['choose', 'click'].includes(n) && s.startsWith(`[id="${sheet.id}"]`) && field.test(s)), `${row}: nothing changed in it`);
      assert.equal(sheet.rendered, false, `${row}: closed`);
    } finally { w.restore(); }
  }
});

test('steps frame what their caption is about, and the window light step views the house from inside, then lets go', async () => {
  const w = sunWorld();
  const pans = [];
  globalThis.canvas.animatePan = async (t) => { pans.push(t); };
  globalThis.canvas.stage = { scale: { x: 1 } };
  try {
    const focusOf = (row, field) => { pans.length = 0; return optionFor(row, field); };
    // The house: its window light frames it, stands Aria inside it (the roof fades for the token held) and lets go.
    const step = focusOf('windowLight');
    let held = null;
    const flip = w.ctx.set;
    w.ctx.set = async (key, value) => { if (key === 'windowLight') held ??= w.aria.object.controlled ? [w.aria.x, w.aria.y] : false; return flip(key, value); };
    await step.show(w.hand, w.ctx);
    w.ctx.set = flip;
    assert.ok(pans.length >= 2, 'framed beside the settings and again after the stage');
    const last = pans.at(-1);
    assert.ok(last.y >= 400 && last.y <= 800, 'on the house');
    assert.deepEqual(held, [2000, 600], 'Aria held in the middle of the house while it plays');
    assert.equal(w.aria.object.controlled, false, 'let go after');
    assert.deepEqual([w.aria.x, w.aria.y], [1000, 800], 'and home again');
    // The pond for the glints, the sand for the shimmer.
    await focusOf('surfaceGlints').show(w.hand, w.ctx);
    assert.ok(pans.at(-1).y > 1100, 'on the pond');
    await focusOf('heatShimmer').show(w.hand, w.ctx);
    assert.ok(pans.at(-1).y > 1100, 'on the sand');
    // A later stage lets go of a token still held.
    w.aria.object.controlled = true;
    await focusOf('groundShadows').show(w.hand, w.ctx);
    assert.equal(w.aria.object.controlled, false);
  } finally { w.restore(); }
});
