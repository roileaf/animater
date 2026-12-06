import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { REGION_PANEL_STEPS } from '../../scripts/tours/chapter-region-panel.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const OPTIONS = () => REGION_PANEL_STEPS.filter((s) => s.kind === 'option');
const SETUPS = () => REGION_PANEL_STEPS.filter((s) => s.kind === 'setup');
const PANEL = '.an-region-panel';
const CLOSE = '.an-region-panel .an-rp-close[aria-label="Close"]';
const KIND = (label) => `${PANEL} .an-rp-kind[aria-label="${label}"]`;
const EDIT = `${PANEL} [data-section="steps"] .an-rp-more.an-rp-link`;
const HEIGHT = `${PANEL} [data-section="height"] input[aria-label="Height"]`;
const HIGHER = `${PANEL} [data-section="height"] button[aria-label="Higher"]`;

// The fake world, with what this chapter opens: a sheet on every region made on the practice scene (its Animater tab
// with the panel button and the hint), the floated region panel, which saves to the region it shows as the real panel
// does (main.mjs saveStepFlags) and closes by its Close button, and the steps window its Edit steps line opens.
function panelWorld({ values = {} } = {}) {
  const w = fakeWorld({ values: { regionPanelOpens: 'right', ...values } });
  const sheetOf = (id) => {
    const s = { id, rendered: false, renders: [], closes: 0, async render(options) { s.rendered = true; s.renders.push(options); return s; }, async close() { s.rendered = false; s.closes++; } };
    return s;
  };
  const sheets = [];
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    for (const d of docs) { d.sheet = sheetOf(`${type}Config-${d.id}`); sheets.push(d.sheet); }
    return docs;
  };
  const panel = { open: false, closes: 0, removed: 0, region: null };
  const steps = { app: null, closes: 0 };
  const own = () => panel.region?.flags?.animater ?? {};
  const element = (sel) => ({
    click() { if (sel === CLOSE) { panel.open = false; panel.closes++; } },
    remove() { panel.removed++; panel.open = false; },
    scrollIntoView() {}, getBoundingClientRect: () => ({ left: 400, top: 300, width: 200, height: 30 }), closest: () => null, dataset: {},
    // The height field shows the region's height, as the panel draws it from the region.
    ...(sel === HEIGHT ? { value: String(own().height ?? '') } : {}),
  });
  const page = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (sheets.some((s) => s.rendered && sel.startsWith(`[id="${s.id}"]`))) return element(sel);
    // Sections show shut, so each is opened by its title.
    if (panel.open && sel.startsWith(PANEL) && !sel.includes('[data-open="true"]')) return element(sel);
    if (steps.app?.rendered && sel.startsWith(`#${steps.app.id}`)) return element(sel);
    if (sel.startsWith('.animater-settings [data-setting=')) return element(sel);
    return page(sel);
  };
  const save = (flags) => panel.region?.update(Object.fromEntries(Object.entries(flags).map(([k, v]) => [`flags.animater.${k}`, v])));
  const { hand, did } = fakeHand();
  const click = hand.click, choose = hand.choose;
  hand.click = async (sel, ...rest) => {
    const opener = sheets.find((s) => s.rendered && sel === `[id="${s.id}"] [data-animater-open-panel]`);
    if (opener) {
      // The button closes the sheet and opens the panel on its region.
      panel.region = w.scene.regions.find((r) => r.sheet === opener) ?? null;
      opener.rendered = false;
      panel.open = true;
    }
    if (panel.open) {
      const writes = {
        [KIND('Water')]: { floor: 'water', overWater: false, indoors: false },
        [KIND('Ground')]: { floor: 'grass', overWater: false, indoors: false },
        [`${PANEL} button[role="switch"][aria-label="Floor texture"]`]: { texture: 'on' },
        [`${PANEL} .an-rp-seg[aria-label="Built as"] button[data-value="railed"]`]: { dockStyle: 'railed' },
        [`${PANEL} button[role="switch"][aria-label="Posts"]`]: { overPosts: false },
        [`${PANEL} .an-rp-steps button[data-step="1"]`]: { steps: [{ name: 'Fresh' }, { name: 'Rain-soaked' }], stepsFloor: 'grass', step: 1, stepAt: null, stepHidden: false },
        [HIGHER]: { height: Number(own().height ?? 0) + 5 },
        [`${PANEL} .an-rp-seg[aria-label="Cliff look"] button[data-value="earth"]`]: { cliffLook: 'earth' },
      };
      if (writes[sel]) await save(writes[sel]);
      if (sel === EDIT) {
        // Edit steps closes the panel and opens the region's steps window.
        const region = panel.region;
        panel.open = false;
        steps.app = { id: `animater-steps-${region.id}`, rendered: true, async close() { steps.app.rendered = false; steps.closes++; } };
        globalThis.foundry.applications.instances.set(steps.app.id, steps.app);
      }
    }
    return click(sel, ...rest);
  };
  hand.choose = async (sel, value, ...rest) => {
    if (panel.open && sel === `${PANEL} select[aria-label="Floor"]`) await save({ floor: value });
    if (panel.open && sel === `${PANEL} select[aria-label="Animater look"]`) await save({ tokenshade: value });
    return choose(sel, value, ...rest);
  };
  return {
    ...w, sheets, panel, steps, hand, did,
    region: (tag) => w.scene.regions.find((r) => r.flags?.animater?.tourPiece === tag),
  };
}

test('the region panel chapter claims its row, its five sections and the panel, and covers the row', () => {
  const chapter = chapterById('region-panel');
  assert.equal(chapter.steps, REGION_PANEL_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['regionPanelOpens']);
  assert.deepEqual([...chapter.claims.regionSections], ['ground', 'deck', 'steps', 'look', 'height']);
  assert.deepEqual([...chapter.claims.surfaces], ['panel.region']);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows));
  assert.deepEqual(REGION_PANEL_STEPS.map((s) => s.kind), ['show', 'setup', 'setup', 'setup', 'setup', 'setup', 'setup', 'option']);
  for (const s of REGION_PANEL_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(REGION_PANEL_STEPS) && REGION_PANEL_STEPS.every(Object.isFrozen));
});

test('its steps run on a fake hand and ctx without throwing and only ever write through ctx', async () => {
  const w = panelWorld();
  try {
    await runTwice(REGION_PANEL_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    assert.deepEqual([...new Set(w.sets.map(([k]) => k))], ['regionPanelOpens'], 'the one setting goes through ctx.set');
    const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
    for (const sel of [
      KIND('Water'), KIND('Ground'),
      `${PANEL} button[role="switch"][aria-label="Floor texture"]`,
      `${PANEL} .an-rp-seg[aria-label="Built as"] button[data-value="railed"]`,
      `${PANEL} button[role="switch"][aria-label="Posts"]`,
      `${PANEL} .an-rp-steps button[data-step="1"]`,
      EDIT,
      `${PANEL} [data-section="look"] .an-rp-more[aria-expanded="false"]`,
      HIGHER,
      `${PANEL} .an-rp-seg[aria-label="Cliff look"] button[data-value="earth"]`,
    ]) assert.ok(clicks.includes(sel), sel);
    assert.ok(w.did.some(([n, s, v]) => n === 'choose' && s === `${PANEL} select[aria-label="Floor"]` && v), 'a floor is chosen');
    // Every sheet and window the chapter opened is closed again, and the panel by its Close button.
    for (const s of w.sheets) assert.equal(s.rendered, false, `${s.id} is closed`);
    assert.equal(w.steps.app.rendered, false, 'the steps window is closed');
    assert.equal(w.panel.open, false);
    assert.equal(w.panel.removed, 0);
    // Each step starts from plain pieces: what the panel saved on them is gone again.
    const yard = w.region('yard').flags.animater, jetty = w.region('jetty').flags.animater, stage = w.region('stage').flags.animater;
    assert.equal(yard.floor, 'grass');
    assert.ok(!yard.texture || yard.texture === '', 'no painted floor');
    assert.equal(Number(yard.step ?? 0), 0, 'back on its first step');
    assert.ok(!yard.tokenshade, 'no look');
    assert.equal(jetty.overWater, true);
    assert.equal(jetty.dockStyle ?? '', '');
    assert.notEqual(jetty.overPosts, false);
    assert.equal(stage.height, 10);
    assert.equal(stage.cliffLook ?? '', '');
    assert.equal(w.values.regionPanelOpens, 'right');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('the kinds and the height buttons write the practice region, as the panel does', async () => {
  const w = panelWorld();
  try {
    const [kinds, , , , , height] = SETUPS();
    const floors = [];
    const update = async () => {
      const yard = w.region('yard');
      const was = yard.update;
      yard.update = async function (c) { const r = await was.call(this, c); if ('flags.animater.floor' in c) floors.push(c['flags.animater.floor']); return r; };
    };
    await REGION_PANEL_STEPS[0].show(w.hand, w.ctx);
    await update();
    await kinds.show(w.hand, w.ctx);
    assert.deepEqual(floors.slice(0, 2), ['water', 'grass'], 'water, then ground again');
    const heights = [];
    const stage = w.region('stage'), was = stage.update;
    stage.update = async function (c) { const r = await was.call(this, c); if ('flags.animater.height' in c) heights.push(c['flags.animater.height']); return r; };
    await height.show(w.hand, w.ctx);
    assert.deepEqual(heights, [15, 20], 'Higher twice');
    assert.equal(stage.flags.animater.cliffLook, 'earth');
  } finally { w.restore(); }
});

test('the practice regions carry the flags the panel reads', async () => {
  const w = panelWorld();
  try {
    await REGION_PANEL_STEPS[0].show(w.hand, w.ctx);
    const own = (tag) => w.region(tag).flags.animater;
    assert.equal(own('yard').floor, 'grass');
    assert.deepEqual(w.region('yard').shapes[0], { type: 'rectangle', x: 300, y: 300, width: 600, height: 400 });
    // A deck is Ground built out over water (region-panel-model.mjs regionKindOf).
    assert.deepEqual([own('jetty').overWater, own('jetty').floor], [true, 'wood']);
    assert.equal(own('inlet').floor, 'water');
    assert.equal(own('stage').height, 10);
    assert.deepEqual(w.region('stage').shapes[0], { type: 'rectangle', x: 2000, y: 1200, width: 500, height: 400 });
  } finally { w.restore(); }
});

test('the windows a step opens are handed to the runner', async () => {
  const w = panelWorld();
  try {
    for (const s of SETUPS()) await s.show(w.hand, w.ctx);
    assert.ok(w.tracked.includes(w.region('yard').sheet), "the yard's configuration");
    assert.ok(w.tracked.includes(w.steps.app), 'the steps window');
    const closer = w.tracked.find((t) => typeof t?.close === 'function' && !w.sheets.includes(t) && t !== w.steps.app);
    assert.ok(closer, 'a closer for the panel is tracked');
    w.panel.open = true;
    const before = w.panel.closes;
    await closer.close();
    assert.equal(w.panel.closes, before + 1, 'which presses its Close button');
    assert.equal(w.panel.removed, 0);
    assert.ok(w.did.some(([n, sel]) => n === 'moveTo' || n === 'press' || sel === `#${w.steps.app.id} select[aria-label="Step 1 look"]`));
  } finally { w.restore(); }
});

test('a stop mid-step still closes the panel and the steps window', async () => {
  const w = panelWorld();
  try {
    const stepsStep = SETUPS()[3];
    w.hand.pause = async () => { if (w.steps.app?.rendered) throw new Error('stopped'); };
    await assert.rejects(stepsStep.show(w.hand, w.ctx), /stopped/);
    assert.equal(w.steps.app.rendered, false);
    assert.equal(w.panel.open, false);
  } finally { w.restore(); }
});

test('a step cut by Next or Back leaves no panel or steps window open: the next stage closes them', async () => {
  const w = panelWorld();
  try {
    const [kinds, , , stepsStep] = SETUPS();
    const pause = w.hand.pause;
    // Mid-look, Next: the next step begins (its stage runs) while the cut step still sleeps; then the cut step wakes,
    // no longer current, and its finally leaves the panel alone.
    const cutWhen = (open) => {
      let cut = false;
      w.hand.pause = async (...a) => {
        if (open() && !cut) {
          cut = true;
          w.hand.pause = pause;
          await OPTIONS()[0].show(w.hand, w.ctx);
          throw new Error('stopped');
        }
        return pause(...a);
      };
      return () => cut;
    };
    let was = cutWhen(() => w.panel.open);
    await assert.rejects(kinds.show(w.hand, w.ctx), /stopped/);
    assert.ok(was(), 'the step was cut with its panel open');
    assert.equal(w.panel.open, false, 'closed by the next stage');
    assert.equal(w.panel.closes, 1, 'by its Close button, once');
    assert.equal(w.panel.removed, 0);
    was = cutWhen(() => w.steps.app?.rendered);
    await assert.rejects(stepsStep.show(w.hand, w.ctx), /stopped/);
    assert.ok(was(), 'the steps step was cut with its window open');
    assert.equal(w.steps.app.rendered, false, 'closed by the next stage');
    assert.equal(w.steps.closes, 1, 'once');
  } finally { w.restore(); }
});

test('the head drag sends its moves from the head itself (they bubble to the document; sent from the document, Foundry throws)', async () => {
  const w = panelWorld();
  try {
    await SETUPS()[0].show(w.hand, w.ctx);
    const drag = w.did.find(([n]) => n === 'drag');
    assert.ok(drag, 'the head is dragged');
    const [, head, to, , options] = drag;
    assert.ok(head, 'the head element');
    assert.equal(options.receiver, head);
    assert.equal(to.x, 400 + 100 - 200, '200 px left of its centre');
  } finally { w.restore(); }
});

test('no step clicks delete, hole or the configuration cog', async () => {
  const w = panelWorld();
  try {
    await runTwice(REGION_PANEL_STEPS, w.hand, w.ctx);
    for (const [n, sel] of w.did) {
      if (!['click', 'tick', 'choose'].includes(n) || typeof sel !== 'string') continue;
      assert.ok(!/an-rp-delete|an-rp-hole|an-rp-config/.test(sel), `${n} on ${sel}`);
    }
  } finally { w.restore(); }
});

test("regionPanelOpens goes back to the user's value", async () => {
  const w = panelWorld({ values: { regionPanelOpens: 'double' } });
  try {
    await OPTIONS()[0].show(w.hand, w.ctx);
    assert.deepEqual(w.sets.filter(([k]) => k === 'regionPanelOpens').map(([, v]) => v), ['right', 'shift', 'double', 'sheet', 'double']);
    assert.equal(w.values.regionPanelOpens, 'double');
    const yard = w.region('yard').sheet;
    assert.ok(yard.renders.length >= 4, 'the sheet drawn again for each value');
    assert.equal(yard.rendered, false, 'and closed');
    assert.ok(w.did.some(([n, sel]) => n === 'click' && sel === `[id="${yard.id}"] nav [data-tab="animater"]`), 'on its Animater tab');
    // A stop mid-way puts the value back through the layer.
    const v = panelWorld({ values: { regionPanelOpens: 'shift' } });
    try {
      let n = 0;
      v.hand.pause = async () => { if (++n > 3) throw new Error('stopped'); };
      await assert.rejects(OPTIONS()[0].show(v.hand, v.ctx), /stopped/);
      assert.equal(v.values.regionPanelOpens, 'shift');
    } finally { v.restore(); }
  } finally { w.restore(); }
});

test("no step's say repeats a setting hint", () => {
  assertCaptions(REGION_PANEL_STEPS);
});

test('panelZoom fits a region whole in the open map left of the docked panel, never past full size', async () => {
  const { panelZoom } = await import('../../scripts/tours/chapter-region-panel.mjs');
  assert.equal(panelZoom({ width: 600, height: 400 }, { right: 1276, h: 900 }), 1, 'the yard on a wide screen: full size');
  assert.ok(Math.abs(panelZoom({ width: 600, height: 650 }, { right: 1276, h: 900 }) - (0.7 * 900) / 850) < 1e-9, 'the pier, by its height');
  assert.ok(Math.abs(panelZoom({ width: 600, height: 400 }, { right: 700, h: 900 }) - (0.85 * 700) / 800) < 1e-9, 'beside the settings window, by its width');
});

test('each panel step frames its region with a zoom of its own before the panel opens, the pier with its water', async () => {
  const w = panelWorld();
  const pans = [];
  globalThis.canvas.animatePan = async (t) => { pans.push(t); };
  try {
    for (const s of SETUPS()) await s.show(w.hand, w.ctx);
    assert.equal(pans.length, SETUPS().length, 'one pan a step: panelOn is not asked to pan again');
    for (const p of pans) assert.ok(p.scale > 0 && p.scale <= 1, 'a zoom is given');
    // The deck step is centred on the jetty and the inlet together (300..900 by 950..1600), not on the jetty alone.
    assert.equal(pans[2].y, 950 + 650 / 2);
  } finally { w.restore(); }
});

test('the Ground step unpaints the yard first (the practice scene paints every floor), so its switch paints the floor picked', async () => {
  const w = panelWorld();
  try {
    await REGION_PANEL_STEPS[0].show(w.hand, w.ctx);
    const yard = w.region('yard'), was = yard.update, textures = [];
    yard.update = async function (c) { if (`flags.animater.texture` in c) textures.push(c['flags.animater.texture']); return was.call(this, c); };
    await SETUPS()[1].show(w.hand, w.ctx);
    assert.deepEqual(textures, ['off', 'on'], 'unpainted, then painted by the switch');
    await SETUPS()[2].show(w.hand, w.ctx);
    assert.equal(textures.at(-1), '', 'the next stage puts it back as made');
  } finally { w.restore(); }
});

test('the Look step walks Aria into the yard, so the look has a creature to show on', async () => {
  const w = panelWorld();
  try {
    await SETUPS()[4].show(w.hand, w.ctx);
    const inside = w.aria.updates.find((c) => c.x === 550 && c.y === 450);
    assert.ok(inside, "Aria's centre on the yard's centre (600, 500)");
    await SETUPS()[5].show(w.hand, w.ctx);
    assert.deepEqual([w.aria.x, w.aria.y], [1000, 800], 'and the next stage puts her back');
  } finally { w.restore(); }
});
