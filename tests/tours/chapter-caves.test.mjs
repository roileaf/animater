import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { CAVES_STEPS } from '../../scripts/tours/chapter-caves.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const OPTIONS = () => CAVES_STEPS.filter((s) => s.kind === 'option');
const SETUPS = () => CAVES_STEPS.filter((s) => s.kind === 'setup');
const keyOf = (s) => s.field ?? s.row;
const optionFor = (row, field) => OPTIONS().find((s) => s.row === row && s.field === field);
const PANEL = '.an-region-panel';
const CLOSE = '.an-region-panel .an-rp-close[aria-label="Close"]';
const ROWS = ['caveMist', 'caveFungus', 'caveCrystals', 'caveLava', 'caveWebs', 'caveWet', 'caveSteam', 'caveFoul', 'caveSoot', 'caveEyes', 'caveMoths', 'cavePebbles', 'caveRubble',
  'caveSkylight', 'fireHaze', 'fireSmoke', 'roomSmoke', 'lampEmbers', 'torchDraft', 'fireSounds', 'lampMotes', 'ceilingDust', 'drips', 'drafts'];
const CAVE_IN = '[data-tool="animaterCaveIn"]', TIDY = '[data-tool="animaterTidy"]';
const PICK = '[data-action="toolClearRubble"]', YES = '[data-action="yes"]';

const VALUES = { fireSmokeAmount: 1, fireVolume: 1, heldFireSounds: true, quality: 'full', toolCaveIn: true, toolClearRubble: true, mapDistortion: true };
for (const key of ROWS) Object.assign(VALUES, { [key]: true, [`${key}Local`]: true });

// The fake world, with what this chapter opens: a sheet on the practice scene and on every region made on it (a region
// sheet's panel button opens the floated panel, closed by its Close button), the Animater controls' Cave-in and Tidy
// buttons, the Tidy palette and its confirm (DialogV2 windows), and the map's view, where a click with Cave-in armed brings
// the ceiling down on the scene on screen as main.mjs bringCeilingDown does. `log` holds scene updates and map presses in order.
function cavesWorld({ values = {} } = {}) {
  const w = fakeWorld({ values: { ...VALUES, ...values } });
  const log = [];
  const sheetOf = (id) => {
    const s = { id, rendered: false, closes: 0, async render() { s.rendered = true; return s; }, async close() { s.rendered = false; s.closes++; } };
    return s;
  };
  const sheets = [];
  w.scene.lights = [];
  w.scene.sheet = sheetOf('SceneConfig-practice');
  sheets.push(w.scene.sheet);
  w.scene.environment = { globalLight: { enabled: true }, darknessLevel: 0 };
  const update = w.scene.update;
  w.scene.update = async (change) => { log.push(['update', change]); return update.call(w.scene, change); };
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    if (type === 'AmbientLight') w.scene.lights.push(...docs);
    for (const d of docs) {
      d.sheet = sheetOf(`${type}Config-${d.id}`);
      sheets.push(d.sheet);
      const own = d.update;
      d.updates = [];
      d.update = async function (c) { d.updates.push(c); return own.call(this, c); };
    }
    return docs;
  };
  // Lights taken up again (a step's lantern), recorded.
  const deleted = [];
  w.scene.deleteEmbeddedDocuments = async (type, ids) => {
    deleted.push([type, ...ids]);
    if (type === 'AmbientLight') for (const i of ids) { const at = w.scene.lights.findIndex((d) => d.id === i); if (at >= 0) w.scene.lights.splice(at, 1); }
    return ids;
  };
  // Two DialogV2 windows, found by the element their buttons sit in (placed where a step moves them).
  const dialogOf = (name) => {
    const frame = { name };
    const app = { element: frame, rendered: false, closes: 0, placed: [], setPosition(p) { app.placed.push(p); }, async close() { app.rendered = false; app.closes++; } };
    globalThis.foundry.applications.instances.set(name, app);
    return app;
  };
  const palette = dialogOf('tidy'), confirm = dialogOf('confirm');
  const panel = { open: false, closes: 0, removed: 0, region: null };
  const armed = { on: false };
  const element = (sel, frame = null) => ({
    value: '', events: [],
    click() { if (sel === CLOSE) { panel.open = false; panel.closes++; } },
    remove() { panel.removed++; panel.open = false; },
    dispatchEvent(e) { this.events.push(e.type); },
    scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: (s) => (s === '.application' ? frame : null), dataset: {},
  });
  const page = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (sheets.some((s) => s.rendered && sel.startsWith(`[id="${s.id}"]`))) return element(sel);
    if (panel.open && sel.startsWith(PANEL) && !sel.includes('[data-open="true"]')) return element(sel);
    if (sel === CAVE_IN || sel === TIDY) return element(sel);
    if (palette.rendered && sel === PICK) return element(sel, palette.element);
    if (confirm.rendered && sel === YES) return element(sel, confirm.element);
    if (sel.startsWith('.animater-settings [data-setting=')) return element(sel);
    return page(sel);
  };
  // The map: canvas coordinates are the screen's, and the view takes pointer events.
  const view = {
    dispatchEvent(e) {
      log.push([e.type, e.clientX, e.clientY]);
      if (e.type === 'pointerdown' && armed.on) {
        armed.on = false;
        void w.scene.update({ 'flags.animater.rubble': [...(w.scene.flags.animater?.rubble ?? []), { x: e.clientX, y: e.clientY, radius: 150, seed: log.length }] });
      }
    },
  };
  Object.assign(globalThis.canvas, { app: { view }, clientCoordinatesFromCanvas: (p) => ({ x: p.x, y: p.y }) });
  const { hand, did } = fakeHand();
  const click = hand.click;
  hand.click = async (sel, ...rest) => {
    const opener = sheets.find((s) => s.rendered && sel === `[id="${s.id}"] [data-animater-open-panel]`);
    if (opener) {
      panel.region = w.scene.regions.find((r) => r.sheet === opener) ?? null;
      opener.rendered = false;
      panel.open = true;
    }
    if (panel.open && sel === `${PANEL} .an-rp-seg[aria-label="What's here"] button[data-value="mist"]`) await panel.region?.update({ 'flags.animater.cavern': 'mist' });
    if (panel.open && sel === `${PANEL} .an-rp-seg[aria-label="Stage"] button[data-value="0"]`) await panel.region?.update({ 'flags.animater.caveStep': 0 });
    if (sel === CAVE_IN) armed.on = true;
    if (sel === TIDY) palette.rendered = true;
    if (sel === PICK) { palette.rendered = false; confirm.rendered = true; }
    if (sel === YES) { confirm.rendered = false; await update.call(w.scene, { 'flags.animater.-=rubble': null }); }
    return click(sel, ...rest);
  };
  return {
    ...w, sheets, panel, palette, confirm, armed, hand, did, log, deleted,
    region: (tag) => w.scene.regions.find((r) => r.flags?.animater?.tourPiece === tag),
    light: (tag) => w.scene.lights.find((l) => l.flags?.animater?.tourPiece === tag),
    door: () => w.scene.walls.find((x) => x.flags?.animater?.tourPiece === 'inner' && x.door === 1),
  };
}

test('the caves chapter claims and covers every claimed Caves row, extra, tool and region section in order', () => {
  const chapter = chapterById('caves');
  assert.equal(chapter.steps, CAVES_STEPS);
  assert.deepEqual([...chapter.claims.rows], ROWS);
  assert.deepEqual([...chapter.claims.tools], ['toolCaveIn', 'toolClearRubble']);
  assert.deepEqual([...chapter.claims.regionSections], ['cavern']);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row and extra, in the settings window order');
  assert.equal(OPTIONS().length, 27, '24 rows and their 3 extras');
  assert.deepEqual(CAVES_STEPS.map((s) => s.kind), ['show', 'setup', 'setup', 'setup', 'setup', ...OPTIONS().map(() => 'option')]);
  for (const s of CAVES_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(CAVES_STEPS) && CAVES_STEPS.every(Object.isFrozen));
});

test('its steps run on a fake hand and ctx without throwing and only ever write through ctx', async () => {
  const w = cavesWorld();
  try {
    await runTwice(CAVES_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const s of OPTIONS()) assert.ok(set.has(keyOf(s)), `the ${keyOf(s)} step sets it through ctx.set`);
    // Number settings are stepped through values, never off and on.
    for (const key of ['fireSmokeAmount', 'fireVolume']) assert.ok(!w.sets.some(([k, v]) => k === key && typeof v === 'boolean'), `${key} never switched`);
    assert.deepEqual(w.sets.filter(([k]) => k === 'fireSmokeAmount').map(([, v]) => v), [0.25, 2, 1, 0.25, 2, 1], 'across its range, then back');
    assert.deepEqual(w.sets.filter(([k]) => k === 'fireVolume').map(([, v]) => v), [0.3, 2, 1, 0.3, 2, 1]);
    // The panel's Cavern section: what's here, its stone, its stage, its size, and More's Cavern choice.
    const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
    for (const sel of [
      `${PANEL} [data-section="cavern"] .an-rp-title`,
      `${PANEL} .an-rp-seg[aria-label="What's here"] button[data-value="crystals"]`,
      `${PANEL} .an-rp-seg[aria-label="Stone"] button[data-value="quartz"]`,
      `${PANEL} .an-rp-seg[aria-label="Stage"] button[data-value="2"]`,
      `${PANEL} [data-section="cavern"] .an-rp-more[aria-expanded="false"]`,
    ]) assert.ok(clicks.includes(sel), sel);
    assert.ok(w.did.some(([n, s, v]) => n === 'choose' && s === `${PANEL} select[aria-label="Cavern"]` && v === 'steam'));
    // The scene's own Animater tab: underground pointed at, eyes chosen often (never saved: the sheet closes unsaved).
    assert.ok(w.did.some(([n, s, v]) => n === 'choose' && s === `[id="SceneConfig-practice"] select[name="flags.animater.eyes"]` && v === 'often'));
    // Every sheet the chapter opened is closed again, the panel by its Close button, the dialogs answered or closed.
    for (const s of w.sheets) assert.equal(s.rendered, false, `${s.id} is closed`);
    assert.equal(w.panel.open, false);
    assert.equal(w.panel.removed, 0);
    assert.equal(w.palette.rendered, false);
    assert.equal(w.confirm.rendered, false);
    assert.equal(w.armed.on, false, 'no cave-in is left armed on the map');
    // Each step starts from plain crystals: what the panel saved on them is gone again.
    const crystals = w.region('crystals').flags.animater;
    assert.equal(crystals.cavern, 'crystals-amethyst');
    assert.equal(crystals.caveStep ?? '', '');
    // Aria and Brute are home, the door shut; the settings it showed are put back.
    assert.deepEqual([w.aria.x, w.aria.y, w.aria.light.dim], [1000, 800, 0]);
    assert.deepEqual([w.brute.x, w.brute.y, w.brute.width], [1500, 800, 1]);
    assert.equal(w.door().ds ?? 0, 0);
    for (const [key, value] of Object.entries(VALUES)) assert.equal(w.values[key], value, `${key} put back`);
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('the practice cave carries the flags the engine reads', async () => {
  const w = cavesWorld();
  try {
    await CAVES_STEPS[0].show(w.hand, w.ctx);
    const own = (tag) => w.region(tag).flags.animater;
    assert.equal(w.scene.flags.animater.underground, true, 'an underground scene');
    assert.equal(w.scene.environment.globalLight.enabled, false);
    assert.equal(w.scene.environment.darknessLevel, 0.9);
    // region-steps.mjs caveKindFlags: the word the cavern draws by.
    assert.equal(own('crystals').cavern, 'crystals-amethyst');
    assert.equal(own('fungus').cavern, 'fungus-green');
    assert.equal(own('mist').cavern, 'mist');
    for (const kind of ['webs', 'wet', 'steam', 'foul']) assert.equal(own(kind).cavern, kind);
    assert.equal(own('lava').floor, 'lava');
    assert.equal(own('drips').drips, true);
    assert.equal(own('skylight').openSky, true);
    assert.equal(own('pebbles').floor, 'pebbles');
    // The way out the drafts run toward (main.mjs rebuildDraft: a region marked as opening outside).
    assert.equal(own('mouth').opensOutside, true);
    // Two torches and a brazier, all fire lights.
    for (const tag of ['torchA', 'torchB', 'brazier']) assert.ok(['torch', 'fire'].includes(w.light(tag).config.animation.type), tag);
    // The inner wall's door, shut.
    assert.ok(w.door(), 'the inner wall has a door');
    assert.equal(w.door().ds ?? 0, 0);
  } finally { w.restore(); }
});

test('pieces are made once across two runs', async () => {
  const w = cavesWorld();
  try {
    await runTwice(CAVES_STEPS, w.hand, w.ctx);
    await runTwice(CAVES_STEPS, w.hand, w.ctx);
    const count = (type) => w.made.filter(([t]) => t === type).length;
    assert.equal(count('Region'), 12, 'the cave regions and the way out, once');
    assert.equal(count('Wall'), 7, 'the chamber and the inner wall, once');
    const lights = w.made.filter(([t]) => t === 'AmbientLight').map(([, d]) => d.flags.animater.tourPiece);
    assert.equal(lights.filter((t) => t !== 'lantern').length, 3, 'two torches and a brazier, once');
    // A lantern for each run of mist, cobwebs, wet walls, steam, bad air and drips (six steps, four runs), each taken up.
    assert.equal(lights.filter((t) => t === 'lantern').length, 24, 'a lantern per lit step run');
    assert.equal(w.light('lantern'), undefined, 'no lantern left on the floor');
    // Painted natural rock, the inner door painted as a door.
    assert.ok(w.scene.walls.every((x) => x.flags.animater.material === 'natural'), 'every cave wall is painted rock');
    assert.ok(w.door().flags.animater.door, 'the inner door is painted');
  } finally { w.restore(); }
});

test('the windows a step opens are handed to the runner', async () => {
  const w = cavesWorld();
  try {
    for (const s of SETUPS()) await s.show(w.hand, w.ctx);
    assert.ok(w.tracked.includes(w.scene.sheet), "the scene's configuration");
    assert.ok(w.did.some(([n, sel]) => n === 'click' && sel === '[id="SceneConfig-practice"] nav [data-tab="animater"]'), 'on its Animater tab');
    assert.ok(w.tracked.includes(w.region('crystals').sheet), "the crystals' configuration");
    const closer = w.tracked.find((t) => typeof t?.close === 'function' && !w.sheets.includes(t) && t !== w.palette && t !== w.confirm);
    assert.ok(closer, 'a closer for the panel');
    w.panel.open = true;
    await closer.close();
    assert.equal(w.panel.closes >= 2, true, 'it presses the Close button');
    assert.ok(w.tracked.includes(w.palette), 'the Tidy palette');
    assert.ok(w.tracked.includes(w.confirm), 'its confirm');
  } finally { w.restore(); }
});

test('a hidden tool is shown through ctx.set', async () => {
  const w = cavesWorld({ values: { toolCaveIn: false, toolClearRubble: false } });
  try {
    const [, , caveIn, clear] = SETUPS();
    await caveIn.show(w.hand, w.ctx);
    await clear.show(w.hand, w.ctx);
    assert.ok(w.sets.some(([k, v]) => k === 'toolCaveIn' && v === true), 'Cave-in shown through the layer');
    assert.ok(w.sets.some(([k, v]) => k === 'toolClearRubble' && v === true), 'Clear rubble shown through the layer');
    // The layer gives the GM's choice back when the tour ends: the chapter never sets them back itself.
    assert.ok(!w.sets.some(([k, v]) => k.startsWith('tool') && v === false));
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === CAVE_IN));
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === TIDY));
  } finally { w.restore(); }
});

test('the cave-in step clears its own rubble before it brings the ceiling down', async () => {
  const w = cavesWorld();
  try {
    const caveIn = SETUPS()[2];
    w.scene.flags.animater = { ...w.scene.flags.animater, rubble: [{ x: 5, y: 5, radius: 150, seed: 1 }] };
    await caveIn.show(w.hand, w.ctx);
    const cleared = w.log.findIndex(([n, c]) => n === 'update' && c && 'flags.animater.-=rubble' in c);
    const down = w.log.findIndex(([n]) => n === 'pointerdown');
    assert.ok(cleared >= 0, 'the old rubble is cleared through the practice scene');
    assert.ok(down > cleared, 'before the ceiling comes down');
    assert.equal(w.scene.flags.animater.rubble.length, 1, 'one fall, not a pile');
    // Replay: still one.
    await caveIn.show(w.hand, w.ctx);
    assert.equal(w.scene.flags.animater.rubble.length, 1);
  } finally { w.restore(); }
});

test('the cave-in click lands on canvas.app.view', async () => {
  const w = cavesWorld();
  try {
    await SETUPS()[2].show(w.hand, w.ctx);
    assert.ok(w.log.some(([n, x, y]) => n === 'pointerdown' && x === 1000 && y === 700), 'pressed at (1000, 700) on the view');
    assert.deepEqual(w.scene.flags.animater.rubble.map((r) => [r.x, r.y]), [[1000, 700]]);
    // Not on the practice scene: nothing is pressed, since the fall lands on the scene on screen.
    const before = w.log.length;
    globalThis.canvas.scene = { id: 'real' };
    await SETUPS()[2].show(w.hand, w.ctx);
    assert.ok(!w.log.slice(before).some(([n]) => n === 'pointerdown'));
  } finally { w.restore(); }
});

test('a cave-in aim cut short is called off with a right press on the practice map, never a synthetic Escape', async () => {
  const keys = [], presses = [];
  const savedWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: { dispatchEvent: (e) => { keys.push(e.type); return true; } }, configurable: true, writable: true });
  try {
    for (const onPractice of [true, false]) {
      const w = cavesWorld();
      try {
        const view = globalThis.canvas.app.view, dispatch = view.dispatchEvent.bind(view);
        view.dispatchEvent = (e) => { if (e.type === 'pointerdown') presses.push([onPractice, e.button]); return dispatch(e); };
        // Next, Back or Stop while the hand travels to the spot: the aim is armed and nothing has landed.
        w.hand.moveTo = async () => { if (w.armed.on) { if (!onPractice) globalThis.canvas.scene = { id: 'the-gms-own' }; throw new Interrupted(); } };
        await assert.rejects(SETUPS()[2].show(w.hand, w.ctx), Interrupted);
      } finally { w.restore(); }
    }
    assert.deepEqual(keys.filter((t) => t === 'keydown'), [], 'no key sent');
    assert.deepEqual(presses, [[true, 2]], 'one right press, and only on the practice scene');
  } finally { if (savedWindow) Object.defineProperty(globalThis, 'window', savedWindow); else delete globalThis.window; }
});

test('the clear rubble step answers the palette and its confirm, with rubble there to clear', async () => {
  const w = cavesWorld();
  try {
    await SETUPS()[3].show(w.hand, w.ctx);
    const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
    assert.deepEqual(clicks.filter((s) => [TIDY, PICK, YES].includes(s)), [TIDY, PICK, YES]);
    assert.equal(w.scene.flags.animater?.rubble, undefined, 'the rubble is gone');
  } finally { w.restore(); }
});

test('every option step starts with the tokens home and the door closed', async () => {
  const w = cavesWorld();
  try {
    await CAVES_STEPS[0].show(w.hand, w.ctx);
    const set = w.ctx.set;
    for (const step of OPTIONS()) {
      // Left as a step before might have left them: the door open, Aria and Brute moved, Aria holding a light.
      await w.door().update({ ds: 1 });
      await w.aria.update({ x: 200, y: 200, 'light.dim': 4 });
      await w.brute.update({ x: 1500, y: 500, width: 3, height: 3 });
      let seen = null;
      w.ctx.set = async (k, v) => { seen ??= { aria: [w.aria.x, w.aria.y, w.aria.light.dim], brute: [w.brute.x, w.brute.y], door: w.door().ds }; return set(k, v); };
      await step.show(w.hand, w.ctx);
      w.ctx.set = set;
      assert.ok(seen, `${keyOf(step)} sets something`);
      // (The held torch demo lights her itself before its first switch.)
      assert.deepEqual(seen.aria, [1000, 800, keyOf(step) === 'heldFireSounds' ? 4 : 0], `${keyOf(step)}: Aria home and unlit`);
      assert.deepEqual(seen.brute, [1500, 800], `${keyOf(step)}: Brute home`);
      assert.equal(seen.door, 0, `${keyOf(step)}: the door closed`);
    }
  } finally { w.restore(); }
});

test('the draft demos open the inner door and close it again, the dust demo makes Brute heavy', async () => {
  const w = cavesWorld();
  try {
    await CAVES_STEPS[0].show(w.hand, w.ctx);
    for (const row of ['torchDraft', 'drafts']) {
      const before = w.door().updates.length;
      await optionFor(row).show(w.hand, w.ctx);
      const opened = w.door().updates.slice(before).map((u) => u.ds);
      assert.ok(opened.includes(1), `${row} opens the door`);
      assert.equal(w.door().ds, 0, `${row} closes it again`);
    }
    await optionFor('ceilingDust').show(w.hand, w.ctx);
    assert.ok(w.brute.updates.some((u) => u.width === 3 && u.height === 3), 'Brute weighs as a Huge creature');
    assert.ok(w.brute.updates.some((u) => u.y === 500), 'and walks 300 px');
    await optionFor('caveEyes').show(w.hand, w.ctx);
    assert.equal(w.scene.flags.animater.eyes, 'often');
    await optionFor('cavePebbles').show(w.hand, w.ctx);
    const steps = w.aria.updates.filter((u) => 'x' in u && !('width' in u)).length;
    assert.ok(steps >= 8, 'Aria walks over the pebbles, step by step');
    await optionFor('fireSounds', 'heldFireSounds').show(w.hand, w.ctx);
    assert.ok(w.aria.updates.some((u) => u.light?.animation?.type === 'torch'), 'Aria holds a torch');
  } finally { w.restore(); }
});

test('a demo turns on what it depends on through ctx.set when it reads off', async () => {
  const off = { animaterSounds: false, animaterSoundsLocal: false, footstepSounds: false, footstepSoundsLocal: false, movementFeel: false, movementFeelLocal: false, footstepsOutsideCombat: 'off', mapDistortion: false, mapDistortionLocal: false };
  const cases = [
    [optionFor('ceilingDust'), { animaterSounds: true, animaterSoundsLocal: true, footstepSounds: true, footstepSoundsLocal: true, movementFeel: true, movementFeelLocal: true, footstepsOutsideCombat: 'normal' }],
    [optionFor('cavePebbles'), { movementFeel: true, movementFeelLocal: true }],
    [optionFor('fireHaze'), { mapDistortion: true, mapDistortionLocal: true }],
  ];
  for (const [step, want] of cases) {
    const w = cavesWorld({ values: off });
    try {
      await step.show(w.hand, w.ctx);
      for (const [key, value] of Object.entries(want)) assert.ok(w.sets.some(([k, v]) => k === key && v === value), `${step.row}: ${key} set to ${value}`);
    } finally { w.restore(); }
  }
});

test('the pebble walk stays inside the pebbles, clear of the inner door', async () => {
  const w = cavesWorld();
  try {
    await optionFor('cavePebbles').show(w.hand, w.ctx);
    const xs = w.aria.updates.filter((u) => 'x' in u).map((u) => u.x);
    assert.ok(xs.length >= 10, 'two steps off, eight on');
    // The band runs 750 to 1290; the door is at x 1300. Aria's square is 100 wide.
    for (const x of xs) assert.ok(x + 50 >= 750 && x + 100 <= 1290, `Aria at ${x}`);
  } finally { w.restore(); }
});

test('every stage clears the rubble, so later steps do not play over the pile', async () => {
  const w = cavesWorld();
  try {
    await SETUPS()[2].show(w.hand, w.ctx);
    assert.equal(w.scene.flags.animater.rubble.length, 1);
    await optionFor('caveMist').show(w.hand, w.ctx);
    assert.equal(w.scene.flags.animater.rubble, undefined);
  } finally { w.restore(); }
});

test("a step whose caption names the region panel shows where its practice region is marked first: pointed at, never clicked, closed", async () => {
  // [row, the region's tag, the section opened (none: the kind button at the panel's top)]
  const CASES = [['caveMist', 'mist', 'cavern'], ['caveFungus', 'fungus', 'cavern'], ['caveCrystals', 'crystals', 'cavern'], ['caveLava', 'lava', null],
    ['caveWebs', 'webs', 'cavern'], ['caveWet', 'wet', 'cavern'], ['caveSteam', 'steam', 'cavern'], ['caveFoul', 'foul', 'cavern'],
    ['caveSkylight', 'skylight', 'air'], ['drips', 'drips', 'drips']];
  for (const [row, tag, section] of CASES) {
    const w = cavesWorld();
    try {
      let pressedIn = null;
      const press = w.hand.press;
      w.hand.press = async (...a) => { if (w.panel.open) pressedIn = w.panel.region; return press(...a); };
      await optionFor(row).show(w.hand, w.ctx);
      const clicks = w.did.filter(([n]) => n === 'click').map(([, s]) => s);
      assert.ok(clicks.includes(`[id="${w.region(tag).sheet.id}"] [data-animater-open-panel]`), `${row}: the ${tag} region's panel opened from its sheet`);
      if (section) assert.ok(clicks.includes(`${PANEL} [data-section="${section}"] .an-rp-title`), `${row}: its ${section} section`);
      assert.equal(pressedIn, w.region(tag), `${row}: the hand pressed inside that panel`);
      assert.ok(!clicks.some((s) => /data-value=|aria-label="(Lava|Open to the sky|Drips from the ceiling)"/.test(s)), `${row}: nothing in it clicked`);
      assert.equal(w.panel.open, false, `${row}: closed`);
    } finally { w.restore(); }
  }
});

test("Moths and Fire sounds open the first torch's Light configuration on its Animation tab, point at its button, and close it unsaved", async () => {
  for (const [row, label] of [['caveMoths', 'Moths'], ['fireSounds', 'Fire']]) {
    const w = cavesWorld();
    try {
      let pressedIn = null;
      const press = w.hand.press;
      w.hand.press = async (...a) => { pressedIn = w.sheets.find((s) => s.rendered) ?? pressedIn; return press(...a); };
      await optionFor(row).show(w.hand, w.ctx);
      const sheet = w.light('torchA').sheet;
      assert.equal(pressedIn, sheet, `${row}: pressed while the torch's configuration was open`);
      assert.ok(w.did.some(([n, s]) => n === 'click' && s === `[id="${sheet.id}"] nav [data-tab="animation"]`), `${row}: on its Animation tab`);
      assert.ok(!w.did.some(([n, s]) => n === 'click' && s.includes(`aria-label="${label}"`)), `${row}: the button is never clicked`);
      assert.equal(sheet.rendered, false, `${row}: closed`);
    } finally { w.restore(); }
  }
});

test("no step's say repeats a setting hint", () => {
  assertCaptions(CAVES_STEPS);
});

test('every cave region lies on the scene, not in its padding, and the dark ones get a lantern for their step', async () => {
  const w = cavesWorld();
  try {
    await CAVES_STEPS[0].show(w.hand, w.ctx);
    // The practice scene: 30 by 18 squares with a padding of 0.1 (300 px across, 200 down).
    for (const r of w.scene.regions) {
      const { x, y, width, height } = r.shapes[0];
      assert.ok(x >= 300 && y >= 200 && x + width <= 3300 && y + height <= 2000, `${r.name} is on the scene`);
    }
    for (const [row, tag] of [['caveMist', 'mist'], ['caveWebs', 'webs'], ['caveWet', 'wet'], ['caveSteam', 'steam'], ['caveFoul', 'foul'], ['drips', 'drips']]) {
      let during = null;
      const set = w.ctx.set;
      w.ctx.set = async (k, v) => { if (k === row && v === true) during ??= w.light('lantern') ?? false; return set(k, v); };
      await optionFor(row).show(w.hand, w.ctx);
      w.ctx.set = set;
      const { x, y, width, height } = w.region(tag).shapes[0];
      assert.ok(during, `${row}: a lantern while it plays`);
      assert.deepEqual([during.x, during.y], [x + width / 2, y + height / 2], `${row}: in the middle of its region`);
      assert.equal(during.config.animation, undefined, `${row}: a plain light, no flame`);
    }
    // The next stage takes it up; the fungus glows by itself.
    await optionFor('caveFungus').show(w.hand, w.ctx);
    assert.equal(w.light('lantern'), undefined);
  } finally { w.restore(); }
});

test('option steps frame their region or the fires, and the Tidy palette and its confirm sit at the right edge', async () => {
  const w = cavesWorld();
  const pans = [];
  globalThis.canvas.animatePan = async (t) => { pans.push(t); };
  globalThis.canvas.stage = { scale: { x: 1 } };
  try {
    for (const [row, y0, y1] of [['caveLava', 1000, 1650], ['caveSteam', 1400, 1850], ['caveSoot', 420, 900], ['lampEmbers', 420, 900]]) {
      pans.length = 0;
      await optionFor(row).show(w.hand, w.ctx);
      const { y } = pans.at(-1);
      assert.ok(y >= y0 && y <= y1, `${row}: framed on it (y ${y})`);
    }
    await SETUPS()[3].show(w.hand, w.ctx);
    for (const app of [w.palette, w.confirm]) {
      assert.equal(app.placed.length, 1, 'placed once');
      assert.equal(app.placed[0].top, 60);
    }
  } finally { w.restore(); }
});
