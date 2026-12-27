import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { WATER_STEPS } from '../../scripts/tours/chapter-water.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const OPTIONS = () => WATER_STEPS.filter((s) => s.kind === 'option');
const SETUPS = () => WATER_STEPS.filter((s) => s.kind === 'setup');
const keyOf = (s) => s.field ?? s.row;
const optionFor = (row, field) => OPTIONS().find((s) => s.row === row && s.field === field);
const PANEL = '.an-region-panel';
const CLOSE = '.an-region-panel .an-rp-close[aria-label="Close"]';

const VALUES = { waterMirrorRings: false, iceHoursLeast: 24, iceHoursMost: 48, waterfallVolume: 1, riverVolume: 1, quality: 'balanced' };
for (const key of ['coast', 'waterMirror', 'rainRings', 'frozenWater', 'waterfalls', 'riverSounds', 'shipRocking']) Object.assign(VALUES, { [key]: true, [`${key}Local`]: true });
VALUES.movingWaterLocal = true;

// The fake world, with what this chapter opens: a sheet on every region and tile made on the practice scene, a region
// sheet's Animater tab with its panel button, and the floated region panel, open once that button is pressed, which
// saves the pond's kind as the real panel would and closes by its Close button (`closes`) or not at all (`removed`).
function waterWorld({ values = {} } = {}) {
  const w = fakeWorld({ values: { ...VALUES, ...values } });
  const sheetOf = (id) => {
    const s = { id, rendered: false, renders: [], closes: 0, async render(options) { s.rendered = true; s.renders.push(options); return s; }, async close() { s.rendered = false; s.closes++; } };
    return s;
  };
  w.scene.tiles = [];
  const sheets = [];
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    if (type === 'Tile') w.scene.tiles.push(...docs);
    for (const d of docs) { d.sheet = sheetOf(`${type}Config-${d.id}`); sheets.push(d.sheet); }
    return docs;
  };
  const panel = { open: false, closes: 0, removed: 0, region: null };
  const element = (sel) => ({
    click() { if (sel === CLOSE) { panel.open = false; panel.closes++; } },
    remove() { panel.removed++; panel.open = false; },
    scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {},
  });
  const page = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (sheets.some((s) => s.rendered && sel.startsWith(`[id="${s.id}"]`))) return element(sel);
    // Sections show shut, so each is opened by its title.
    if (panel.open && sel.startsWith(PANEL) && !sel.includes('[data-open="true"]')) return element(sel);
    if (sel.startsWith('.animater-settings [data-setting=')) return element(sel);
    return page(sel);
  };
  const { hand, did } = fakeHand();
  const click = hand.click;
  hand.click = async (sel, ...rest) => {
    const opener = sheets.find((s) => s.rendered && sel === `[id="${s.id}"] [data-animater-open-panel]`);
    if (opener) {
      // The button closes the sheet and opens the panel on its region.
      panel.region = w.scene.regions.find((r) => r.sheet === opener) ?? null;
      opener.rendered = false;
      panel.open = true;
    }
    if (panel.open && sel === `${PANEL} .an-rp-seg[aria-label="Kind of water"] button[data-value="river"]`) await panel.region?.update({ 'flags.animater.waterKind': 'river', 'flags.animater.flowTo': 's' });
    if (panel.open && sel === `${PANEL} button[role="switch"][aria-label="Drips from the ceiling"]`) await panel.region?.update({ 'flags.animater.drips': true });
    return click(sel, ...rest);
  };
  return {
    ...w, sheets, panel, hand, did,
    region: (tag) => w.scene.regions.find((r) => r.flags?.animater?.tourPiece === tag),
    tile: (tag) => w.scene.tiles.find((t) => t.flags?.animater?.tourPiece === tag),
  };
}

test('the water chapter claims and covers every claimed Water row, extra and region section in order', () => {
  const chapter = chapterById('water');
  assert.equal(chapter.steps, WATER_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['coast', 'movingWaterLocal', 'waterMirror', 'rainRings', 'frozenWater', 'waterfalls', 'riverSounds', 'shipRocking']);
  assert.deepEqual([...chapter.claims.regionSections], ['water', 'drips']);
  assert.deepEqual([...chapter.claims.surfaces], ['tile.waves']);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row and extra, in the settings window order');
  assert.deepEqual(WATER_STEPS.map((s) => s.kind), ['show', 'setup', 'setup', 'setup', ...OPTIONS().map(() => 'option')]);
  for (const s of WATER_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(WATER_STEPS) && WATER_STEPS.every(Object.isFrozen));
});

test('its steps run on a fake hand and ctx without throwing and only ever write through ctx', async () => {
  const w = waterWorld();
  try {
    await runTwice(WATER_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const s of OPTIONS()) assert.ok(set.has(keyOf(s)), `the ${keyOf(s)} step sets it through ctx.set`);
    // Number settings are stepped through values, never off and on.
    for (const key of ['iceHoursLeast', 'iceHoursMost', 'waterfallVolume', 'riverVolume']) assert.ok(!w.sets.some(([k, v]) => k === key && typeof v === 'boolean'), `${key} never switched`);
    assert.deepEqual(w.sets.filter(([k]) => k === 'iceHoursLeast').map(([, v]) => v), [1, 240, 24, 1, 240, 24], 'across its range, then back');
    assert.ok(w.sets.some(([k, v]) => k === 'riverVolume' && v === 2));
    assert.ok(w.sets.some(([k, v]) => k === 'quality' && v === 'full'), 'the water is drawn at Full quality');
    // The clock: eleven in the morning, rain on the water, snow and ice.
    assert.ok(w.clocks.some((c) => c.hour === 11));
    assert.ok(w.clocks.some((c) => c.weather?.id === 'rain'), 'rain rings under rain');
    assert.ok(w.clocks.some((c) => c.weather?.id === 'snow' && c.ground?.ice === 1), 'frozen under snow');
    // The real interface: the panel's kind, way, current, depth, reflections and drips; the tile's two fields.
    const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
    for (const sel of [
      `${PANEL} .an-rp-seg[aria-label="Kind of water"] button[data-value="river"]`,
      `${PANEL} .an-rp-compass[aria-label="Flows toward"] button[aria-label="North-east"]`,
      `${PANEL} .an-rp-seg[aria-label="Current"] button[data-value="swift"]`,
      `${PANEL} button[role="switch"][aria-label="Reflections"]`,
      `${PANEL} [data-section="water"] .an-rp-more[aria-expanded="false"]`,
      `${PANEL} button[role="switch"][aria-label="Drips from the ceiling"]`,
      `${PANEL} .an-rp-seg[aria-label="Drip pace"] button[data-value="fast"]`,
      `${PANEL} .an-rp-seg[aria-label="Pool depth"] button[data-value="pool"]`,
    ]) assert.ok(clicks.includes(sel), sel);
    assert.ok(w.did.some(([n, s, v]) => n === 'choose' && s === `${PANEL} select[aria-label="How deep the water is"]` && v === 'deep'));
    // Coast waves and waterfall spray are pointed at, never turned on (the pond is neither).
    assert.ok(!clicks.some((s) => /Coast waves and tide|Waterfall spray/.test(s)));
    // Every sheet the chapter opened is closed again, and the panel by its Close button.
    for (const s of w.sheets) assert.equal(s.rendered, false, `${s.id} is closed`);
    assert.equal(w.panel.open, false);
    assert.equal(w.panel.removed, 0);
    // Each step starts from a plain pond: what the panel saved on it is gone again.
    const pond = w.region('pond').flags.animater;
    assert.equal(pond.waterKind, 'still');
    assert.equal(pond.drips, false);
    // Aria is home and without a ring; the settings it showed are put back (quality stays Full until the tour ends).
    assert.deepEqual([w.aria.x, w.aria.y], [1000, 800]);
    assert.notEqual(w.aria.ring?.enabled, true);
    for (const [key, value] of Object.entries(VALUES)) if (key !== 'quality') assert.equal(w.values[key], value, `${key} put back`);
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('the practice water and tiles carry the flags the engine reads', async () => {
  const w = waterWorld();
  try {
    await WATER_STEPS[0].show(w.hand, w.ctx);
    const own = (tag) => w.region(tag).flags.animater;
    for (const tag of ['pond', 'river', 'sea', 'falls']) assert.equal(own(tag).floor, 'water', `${tag} is water`);
    assert.equal(own('pond').waterKind, 'still');
    assert.deepEqual([own('river').waterKind, own('river').flowTo, own('river').current], ['river', 'e', 'swift']);
    // main.mjs rebuildWater: the drawn coast is a sea region with `sea`, the drawn fall a falls region with `waterfall`.
    assert.deepEqual([own('sea').waterKind, own('sea').sea], ['sea', true]);
    assert.deepEqual([own('falls').waterKind, own('falls').waterfall], ['falls', true]);
    assert.deepEqual(w.region('river').shapes[0], { type: 'rectangle', x: 900, y: 0, width: 200, height: 1800 });
    assert.deepEqual(w.region('sea').shapes[0], { type: 'rectangle', x: 2400, y: 0, width: 600, height: 1800 });
    assert.equal(w.tile('rock').flags.animater.wavesBreak, true);
    assert.equal(w.tile('ship').flags.animater.rocksWithSea, true);
  } finally { w.restore(); }
});

test('the region panel a step opens is closed by its Close button, not removed', async () => {
  const w = waterWorld();
  try {
    const [panelStep, moreStep] = SETUPS();
    await panelStep.show(w.hand, w.ctx);
    assert.equal(w.panel.closes, 1, 'the step closes it itself');
    assert.equal(w.panel.removed, 0);
    // The runner's closer, for a Stop mid-step: the panel's own Close button too.
    const closer = w.tracked.find((t) => typeof t?.close === 'function' && !w.sheets.includes(t));
    assert.ok(closer, 'a closer for the panel is tracked');
    w.panel.open = true;
    await closer.close();
    assert.equal(w.panel.closes, 2);
    assert.equal(w.panel.removed, 0);
    // Stopped mid-look: the panel still closes by its button.
    w.hand.pause = async () => { if (w.panel.open) throw new Error('stopped'); };
    await assert.rejects(moreStep.show(w.hand, w.ctx), /stopped/);
    assert.equal(w.panel.open, false);
    assert.equal(w.panel.removed, 0);
  } finally { w.restore(); }
});

test('a panel step cut by Next or Back leaves no panel open: the next stage closes it', async () => {
  const w = waterWorld();
  try {
    const [panelStep] = SETUPS();
    const pause = w.hand.pause;
    let cut = false;
    // Mid-look, Next: the next step begins (its stage runs) while the cut step still sleeps; then the cut step wakes,
    // no longer current, and its finally leaves the panel alone.
    w.hand.pause = async (...a) => {
      if (w.panel.open && !cut) {
        cut = true;
        w.hand.pause = pause;
        // (A step with no panel moment of its own: coast now opens and closes the sea's.)
        await optionFor('movingWaterLocal').show(w.hand, w.ctx);
        throw new Error('stopped');
      }
      return pause(...a);
    };
    await assert.rejects(panelStep.show(w.hand, w.ctx), /stopped/);
    assert.ok(cut, 'the step was cut with its panel open');
    assert.equal(w.panel.open, false, 'closed by the next stage');
    assert.equal(w.panel.closes, 1, 'by its Close button, once');
    assert.equal(w.panel.removed, 0);
  } finally { w.restore(); }
});

test('a step whose caption names the region panel or a tile configuration shows that first: pointed at, never clicked, closed', async () => {
  const CASES = [
    ['coast', 'sea', `${PANEL} .an-rp-seg[aria-label="Kind of water"] button[data-value="sea"]`],
    ['waterfalls', 'falls', `${PANEL} .an-rp-seg[aria-label="Kind of water"] button[data-value="falls"]`],
    ['riverSounds', 'river', `${PANEL} .an-rp-compass[aria-label="Flows toward"]`],
    ['frozenWater', 'pond', `${PANEL} button[role="switch"][aria-label="Freezes in the cold"]`],
  ];
  for (const [row, tag, control] of CASES) {
    const w = waterWorld();
    try {
      let pressedIn = null;
      const press = w.hand.press;
      w.hand.press = async (...a) => { if (w.panel.open) pressedIn = w.panel.region; return press(...a); };
      await optionFor(row).show(w.hand, w.ctx);
      const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
      assert.ok(clicks.includes(`[id="${w.region(tag).sheet.id}"] [data-animater-open-panel]`), `${row}: the ${tag}'s panel opened from its sheet`);
      assert.ok(clicks.includes(`${PANEL} [data-section="water"] .an-rp-title`), `${row}: its Water section`);
      assert.equal(pressedIn, w.region(tag), `${row}: the hand pressed inside the ${tag}'s panel`);
      assert.ok(!clicks.includes(control), `${row}: the control is never clicked`);
      assert.equal(w.panel.open, false, `${row}: closed`);
    } finally { w.restore(); }
  }
  const w = waterWorld();
  try {
    let pressedIn = null;
    const press = w.hand.press;
    w.hand.press = async (...a) => { pressedIn = w.sheets.find((s) => s.rendered) ?? pressedIn; return press(...a); };
    await optionFor('shipRocking').show(w.hand, w.ctx);
    const ship = w.tile('ship').sheet;
    assert.equal(pressedIn, ship, "the ship's configuration was open when the hand pressed");
    assert.ok(!w.did.some(([n, s]) => (n === 'click' || n === 'tick') && /rocksWithSea/.test(s)), 'its field is never changed');
    assert.equal(ship.rendered, false, 'closed unsaved');
  } finally { w.restore(); }
});

test('the show puts the whole field in view, the next stage frames the practice tokens again, and the panel steps the pond', async () => {
  const w = waterWorld();
  try {
    const pans = [];
    w.scene.grid = { size: 100 };
    globalThis.canvas.animatePan = async (t) => { pans.push(t); };
    await WATER_STEPS[0].show(w.hand, w.ctx);
    assert.equal(pans.length, 1);
    assert.ok(pans[0].scale > 0 && pans[0].scale < 1, 'zoomed out');
    assert.equal(pans[0].y, 900, 'on the middle of the field');
    await SETUPS()[0].show(w.hand, w.ctx);
    assert.equal(pans[1].y, 850, 'framed again on Aria and Brute');
    // Then the pond, beside where its panel docks (it was under the calendar at the bottom left, the panel over the rest).
    assert.equal(pans.length, 3);
    assert.equal(pans[2].y, 1200, 'on the pond');
    await SETUPS()[1].show(w.hand, w.ctx);
    assert.equal(pans.length, 4, 'the tokens not framed again: only the pond');
    assert.equal(pans[3].y, 1200);
  } finally { w.restore(); }
});

test('the windows a step opens are handed to the runner', async () => {
  const w = waterWorld();
  try {
    for (const s of SETUPS()) await s.show(w.hand, w.ctx);
    assert.ok(w.tracked.includes(w.region('pond').sheet), "the pond's configuration");
    assert.ok(w.tracked.includes(w.tile('rock').sheet), "the rock's configuration");
    assert.ok(w.did.some(([n, sel]) => n === 'click' && sel === `[id="${w.tile('rock').sheet.id}"] nav [data-tab="appearance"]`), 'on its Appearance tab');
    assert.ok(w.did.some(([n, sel]) => n === 'press' || (n === 'moveTo' && sel)), 'the hand points at its fields');
  } finally { w.restore(); }
});

test('pieces are made once across two runs', async () => {
  const w = waterWorld();
  try {
    await runTwice(WATER_STEPS, w.hand, w.ctx);
    await runTwice(WATER_STEPS, w.hand, w.ctx);
    const count = (type) => w.made.filter(([t]) => t === type).length;
    assert.equal(count('Region'), 4, 'the pond, river, sea and falls, once');
    assert.equal(count('Tile'), 2, 'the rock and the ship, once');
  } finally { w.restore(); }
});

test("frozen water uses the tour clock's ground, never a setting", async () => {
  const w = waterWorld();
  try {
    await optionFor('frozenWater').show(w.hand, w.ctx);
    assert.ok(w.clocks.some((c) => c.ground?.ice === 1), 'ice on the ground through ctx.clock');
    const keys = new Set(w.sets.map(([k]) => k));
    for (const k of keys) assert.ok(['frozenWater', 'frozenWaterLocal', 'quality'].includes(k), `only the row's own switch is set (not ${k})`);
    assert.deepEqual(w.scene.embedded.filter(([type]) => type !== 'Token'), [], 'and no document holds the ice');
  } finally { w.restore(); }
});

test('the reflection demos walk Aria to the pond and ring her for the rings', async () => {
  const w = waterWorld();
  try {
    await optionFor('waterMirror', 'waterMirrorRings').show(w.hand, w.ctx);
    assert.ok(w.aria.updates.some((u) => u['ring.enabled'] === true), "Foundry's own dynamic ring (main.mjs reads doc.ring.enabled)");
    assert.ok(w.aria.updates.some((u) => u.x === 450 && u.y === 1050), "walked to the pond's edge");
    assert.deepEqual([w.aria.x, w.aria.y], [1000, 800], 'and home again');
    assert.deepEqual(w.sets.filter(([k]) => k === 'waterMirrorRings').map(([, v]) => v), [false, true, false]);
  } finally { w.restore(); }
});

test("no step's say repeats a setting hint", () => {
  assertCaptions(WATER_STEPS);
});

test('option steps frame the water they are about, again after its panel or sheet has been shown', async () => {
  const w = waterWorld();
  try {
    const pans = [];
    w.scene.grid = { size: 100 };
    globalThis.canvas.animatePan = async (t) => { pans.push(t); };
    globalThis.canvas.stage = { scale: { x: 1 } };
    const optionOf = (row, field) => WATER_STEPS.find((s) => s.kind === 'option' && s.row === row && s.field === field);
    for (const [row, field, y0, y1] of [['coast', undefined, 400, 1200], ['waterMirror', undefined, 1100, 1450], ['rainRings', undefined, 500, 1450], ['waterfalls', undefined, 150, 650], ['riverSounds', undefined, 500, 1300], ['shipRocking', undefined, 500, 1000]]) {
      pans.length = 0;
      await optionOf(row, field).show(w.hand, w.ctx);
      assert.ok(pans.length >= 2, `${row}: framed beside the settings and after the stage`);
      const { y } = pans.at(-1);
      assert.ok(y >= y0 && y <= y1, `${row}: the last frame is on its water (y ${y})`);
    }
  } finally { w.restore(); }
});
