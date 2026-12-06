import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { FLOOR_REGIONS_STEPS, PRACTICE_MAP } from '../../scripts/tours/chapter-floor-regions.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const OPTIONS = () => FLOOR_REGIONS_STEPS.filter((s) => s.kind === 'option');
const SETUPS = () => FLOOR_REGIONS_STEPS.filter((s) => s.kind === 'setup');
const keyOf = (s) => s.field ?? s.row;
const ROOT = '#animater-floors-detect';
const TOOL = '[data-tool="animaterFloorRegions"]';
const MAP = 'modules/animater/assets/tour/practice-pond.webp';

// The fake world, with what this chapter touches: the practice scene's one level (its background, which canvas.level
// reads), the Animater controls with the Floor regions button (there only while both switches are on), and the floors
// window, opened by that button on the scene on screen, with one area read from the pond. Its Create makes a region
// on that scene, as the real window's does; closing it unforced would ask about unsaved areas (`asked`).
function floorWorld({ values = {}, background = '' } = {}) {
  const w = fakeWorld({ values: { experimentalWaterRegions: true, toolDetectWater: true, ...values } });
  const level = { id: 'level1', background: { src: background }, updates: [], async update(change) { level.updates.push(change); for (const [k, v] of Object.entries(change)) if (k === 'background.src') level.background.src = v; return level; } };
  w.scene.levels = { contents: [level] };
  globalThis.canvas.level = level;
  const deleted = [];
  w.scene.deleteEmbeddedDocuments = async (type, ids) => {
    deleted.push([type, ids]);
    if (type === 'Region') w.scene.regions = w.scene.regions.filter((r) => !ids.includes(r.id));
    return ids;
  };
  const app = {
    id: 'animater-floors-detect', rendered: false, opens: 0, closes: [], asked: 0, detect: null,
    async close(options = {}) { if (!options.force) app.asked++; app.rendered = false; app.closes.push(options); globalThis.foundry.applications.instances.delete(app.id); return app; },
  };
  const shown = () => w.values.experimentalWaterRegions === true && w.values.toolDetectWater !== false;
  const element = (sel, dataset = {}) => ({ click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset });
  const page = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (sel === '[data-control="animater"]') return element(sel);
    if (sel === TOOL) return shown() ? element(sel) : null;
    if (sel.startsWith('.animater-settings [data-setting=')) return element(sel);
    if (app.rendered && sel.startsWith(ROOT)) {
      if (sel.includes('[disabled]') || sel.includes('.sel[')) return null;
      if (sel.includes('[value="smart"]:checked')) return null;
      return element(sel, sel.includes('.an-floors-row') ? { id: 'area-1' } : {});
    }
    return page(sel);
  };
  const { hand, did } = fakeHand();
  const click = hand.click;
  hand.click = async (sel, ...rest) => {
    if (sel === TOOL && shown()) {
      // The tool reads the map of the scene on screen; with no map it only warns.
      if (globalThis.canvas.level?.background?.src) {
        Object.assign(app, { rendered: true, detect: { scene: globalThis.canvas.scene } });
        app.opens++;
        globalThis.foundry.applications.instances.set(app.id, app);
      }
    }
    if (app.rendered && sel === `${ROOT} [data-create]`) await app.detect.scene.createEmbeddedDocuments('Region', [{ name: 'Water', flags: { animater: { floor: 'water', generated: 'floor-detect' } } }]);
    return click(sel, ...rest);
  };
  return { ...w, level, app, deleted, hand, did };
}

test('the floor regions chapter claims its row and window, with an option step per row and extra in order', () => {
  const chapter = chapterById('floor-regions');
  assert.equal(chapter.steps, FLOOR_REGIONS_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['experimentalWaterRegions']);
  assert.deepEqual([...chapter.claims.surfaces], ['panel.floorRegions']);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'the switch, then the button');
  assert.deepEqual(FLOOR_REGIONS_STEPS.map((s) => s.kind), ['show', 'setup', 'option', 'option']);
  for (const s of FLOOR_REGIONS_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(FLOOR_REGIONS_STEPS) && FLOOR_REGIONS_STEPS.every(Object.isFrozen));
  assert.equal(PRACTICE_MAP, MAP);
});

test('its steps run on a fake hand and ctx without throwing and only ever write through ctx', async () => {
  const w = floorWorld();
  try {
    await runTwice(FLOOR_REGIONS_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const s of OPTIONS()) assert.ok(set.has(keyOf(s)), `the ${keyOf(s)} step sets it through ctx.set`);
    // The map goes on the practice scene's own level.
    assert.deepEqual(w.level.updates, [{ 'background.src': MAP }]);
    // The window's real controls: Colour, the floor picker, the pond's row, its floor and kind, then Create.
    const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
    for (const sel of [TOOL, `${ROOT} input[data-select-mode-option][value="colour"]`, `${ROOT} [data-floor-toggle]`, `${ROOT} .an-floors-row[data-id="area-1"] .an-row-name`, `${ROOT} [data-create]`]) assert.ok(clicks.includes(sel), sel);
    assert.ok(w.did.some(([n, s, v]) => n === 'choose' && s === `${ROOT} select[data-floor="area-1"]` && v === 'water'));
    assert.ok(w.did.some(([n, s, v]) => n === 'choose' && s === `${ROOT} select[data-kind="area-1"]` && v === 'still'));
    // The region Create made is on the practice scene, and the next run starts without it.
    assert.ok(w.made.some(([t, d]) => t === 'Region' && d.flags?.animater?.generated === 'floor-detect'));
    assert.ok(w.deleted.some(([t]) => t === 'Region'), 'the region the window made is cleared before the next run');
    assert.equal(w.scene.regions.filter((r) => r.flags?.animater?.generated).length, 0);
    // The window is closed, never with its unsaved question.
    assert.equal(w.app.rendered, false);
    assert.equal(w.app.asked, 0);
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('the floors window is handed to the runner', async () => {
  const w = floorWorld();
  try {
    await FLOOR_REGIONS_STEPS[0].show(w.hand, w.ctx);
    const closer = w.tracked.find((t) => typeof t?.close === 'function');
    assert.ok(closer, 'a closer for the window is tracked');
    assert.equal(w.app.rendered, true, 'the show leaves it open for the look');
    // Stop: the runner closes it, forced (an unforced close asks about the unsaved pond area and would hold the tour).
    await closer.close();
    assert.equal(w.app.rendered, false);
    assert.equal(w.app.asked, 0);
    assert.deepEqual(w.app.closes.at(-1), { force: true });
    // Stopped mid-setup: the window still closes.
    w.hand.pause = async () => { if (w.app.rendered) throw new Error('stopped'); };
    await assert.rejects(SETUPS()[0].show(w.hand, w.ctx), /stopped/);
    assert.equal(w.app.rendered, false);
    assert.equal(w.app.asked, 0);
  } finally { w.restore(); }
});

test('a Stop while the map is read still closes the window that comes after it', async () => {
  const w = floorWorld();
  try {
    // The button pressed, the window not there yet (the map is being read): Stop throws out of the wait.
    const press = w.hand.click;
    w.hand.click = async (sel, ...rest) => { if (sel === TOOL) { w.did.push(['click', sel]); return null; } return press(sel, ...rest); };
    w.hand.pause = async () => { if (w.did.some(([n, s]) => n === 'click' && s === TOOL)) throw new Error('stopped'); };
    await assert.rejects(FLOOR_REGIONS_STEPS[0].show(w.hand, w.ctx), /stopped/);
    assert.equal(w.app.rendered, false, 'not open yet');
    // Then the read finishes and the window renders.
    Object.assign(w.app, { rendered: true, detect: { scene: w.scene } });
    globalThis.foundry.applications.instances.set(w.app.id, w.app);
    const closers = w.tracked.filter((t) => typeof t?.close === 'function');
    assert.ok(closers.length, 'a closer was handed to the runner before the press');
    for (const c of closers) await c.close();
    assert.equal(w.app.rendered, false, "Stop's closer shuts it");
    assert.deepEqual(w.app.closes.at(-1), { force: true });
    assert.equal(w.app.asked, 0);
  } finally { w.restore(); }
});

test('off the practice scene the show and setup still pause on their caption', async () => {
  const w = floorWorld();
  try {
    globalThis.canvas.scene = { id: 'the-gms-own' };
    for (const s of [FLOOR_REGIONS_STEPS[0], SETUPS()[0]]) {
      const from = w.did.length;
      await s.show(w.hand, w.ctx);
      assert.ok(w.did.slice(from).some(([n, ms]) => n === 'pause' && ms >= 2500), 'a moment for the caption');
    }
  } finally { w.restore(); }
});

test('the background is set once across two runs', async () => {
  const w = floorWorld();
  try {
    await runTwice(FLOOR_REGIONS_STEPS, w.hand, w.ctx);
    await runTwice(FLOOR_REGIONS_STEPS, w.hand, w.ctx);
    assert.equal(w.level.updates.length, 1);
    assert.equal(w.level.background.src, MAP);
  } finally { w.restore(); }
  const already = floorWorld({ background: MAP });
  try {
    await FLOOR_REGIONS_STEPS[0].show(already.hand, already.ctx);
    assert.equal(already.level.updates.length, 0, 'not written when it is already there');
  } finally { already.restore(); }
});

test('the background is only ever set on the practice scene, and nothing is clicked off it', async () => {
  const w = floorWorld();
  try {
    globalThis.canvas.scene = { id: 'the-gms-own' };
    globalThis.canvas.level = { background: { src: 'maps/own.webp' }, update: async () => { throw new Error('a real level is never written'); } };
    for (const s of FLOOR_REGIONS_STEPS.filter((s) => s.kind !== 'option')) await s.show(w.hand, w.ctx);
    assert.ok(!w.did.some(([n, s]) => n === 'click' && s === TOOL), 'the button is not pressed on another scene');
    assert.equal(w.app.opens, 0);
  } finally { w.restore(); }
});

test('a floors window the GM already had open is left alone', async () => {
  const w = floorWorld();
  try {
    Object.assign(w.app, { rendered: true, detect: { scene: { id: 'the-gms-own' } } });
    globalThis.foundry.applications.instances.set(w.app.id, w.app);
    for (const s of FLOOR_REGIONS_STEPS.filter((s) => s.kind !== 'option')) await s.show(w.hand, w.ctx);
    assert.equal(w.app.opens, 0, 'never opened over it');
    assert.equal(w.app.closes.length, 0, 'never closed');
    assert.ok(!w.did.some(([n, s]) => n === 'click' && s === `${ROOT} [data-create]`), 'its Create is never pressed');
  } finally { w.restore(); }
});

test('Smart mode is never clicked', async () => {
  const w = floorWorld();
  try {
    await runTwice(FLOOR_REGIONS_STEPS, w.hand, w.ctx);
    assert.ok(!w.did.some(([n, s]) => ['click', 'choose', 'tick'].includes(n) && typeof s === 'string' && s.includes('value="smart"')));
    assert.ok(w.did.some(([n]) => n === 'press'), 'it is pointed at');
    assert.match(SETUPS()[0].say, /download/i, 'and the caption says what it needs');
  } finally { w.restore(); }
});

test('both switches are set through ctx.set', async () => {
  const w = floorWorld({ values: { experimentalWaterRegions: false, toolDetectWater: false } });
  try {
    await FLOOR_REGIONS_STEPS[0].show(w.hand, w.ctx);
    assert.ok(w.sets.some(([k, v]) => k === 'experimentalWaterRegions' && v === true), 'the experimental switch, for the demo');
    assert.ok(w.sets.some(([k, v]) => k === 'toolDetectWater' && v === true), 'a hidden button shown');
    assert.equal(w.app.opens, 1, 'and the window opens');
    // Each option step flips its own switch off and on and gives back what the GM had.
    for (const s of OPTIONS()) {
      w.values.experimentalWaterRegions = false; w.values.toolDetectWater = false;
      const from = w.sets.length;
      await s.show(w.hand, w.ctx);
      const own = w.sets.slice(from).filter(([k]) => k === keyOf(s)).map(([, v]) => v);
      assert.deepEqual(own.slice(-3), [false, true, false], `${keyOf(s)} off, on, then back`);
    }
    assert.ok(w.did.some(([n, s]) => n === 'moveTo' || (n === 'click' && s === '[data-control="animater"]')), 'the Animater controls opened');
  } finally { w.restore(); }
});

test("no step's say repeats a setting hint", () => {
  assertCaptions(FLOOR_REGIONS_STEPS);
});

test('the hand is over the Floor regions button before it presses it (pointed at, then clicked)', async () => {
  const w = floorWorld();
  try {
    await FLOOR_REGIONS_STEPS[0].show(w.hand, w.ctx);
    const press = w.did.findIndex(([n]) => n === 'press'), click = w.did.findIndex(([n, s]) => n === 'click' && s === TOOL);
    assert.ok(press >= 0 && click > press, 'a press over the button, then its click');
    assert.ok(w.did.slice(0, press).some(([n]) => n === 'moveTo'), 'the hand went there first');
  } finally { w.restore(); }
});
