import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { BLOOD_STEPS, colourRows } from '../../scripts/tours/chapter-blood.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden, withRegionPanel } from '../helpers/tour-chapter-checks.mjs';

const TAB = SETTINGS_TABS.find((t) => t.id === 'blood');
const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
const OPTIONS = () => BLOOD_STEPS.filter((s) => s.kind === 'option');
const keyOf = (s) => s.field ?? s.row;

// The Blood palette on the page: the control's button and a DialogV2 titled "Blood (Animater)" whose buttons answer,
// the Bake button at its own place so the hand's way to it can be told apart.
function withPalette(w) {
  const BAKE = { left: 700, top: 300, width: 20, height: 10 };
  const dialog = { id: 'blood-dialog', rendered: true, options: { window: { title: 'Blood (Animater)' } }, async close() { dialog.rendered = false; } };
  globalThis.foundry.applications.instances.set(dialog.id, dialog);
  const was = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (sel === '[data-tool="animaterBlood"]' || (dialog.rendered && sel.startsWith(`#${dialog.id}`))) {
      const rect = sel.includes('toolBakeBlood') ? BAKE : { left: 0, top: 0, width: 10, height: 10 };
      return { click() {}, scrollIntoView() {}, getBoundingClientRect: () => rect, closest: () => null, dataset: {} };
    }
    return was(sel);
  };
  return { dialog, bakeAt: { x: BAKE.left + BAKE.width / 2, y: BAKE.top + BAKE.height / 2 } };
}

test('claims cover every Blood row and extra in order', () => {
  const chapter = chapterById('blood');
  assert.equal(chapter.steps, BLOOD_STEPS);
  assert.deepEqual([...chapter.claims.rows], TAB.rows.map(rowKey));
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row and extra, in the settings window order');
  const kinds = BLOOD_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.deepEqual(kinds.slice(1, 3), ['setup', 'setup']);
  assert.deepEqual(kinds.slice(3), OPTIONS().map(() => 'option'), 'the options come last');
  for (const step of BLOOD_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(BLOOD_STEPS) && BLOOD_STEPS.every(Object.isFrozen));
});

test('steps run twice with no direct writes', async () => {
  const w = fakeWorld();
  try {
    const { hand, did } = fakeHand();
    await runTwice(BLOOD_STEPS, hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const step of OPTIONS()) {
      if (step.explainOnly) assert.ok(!set.has(keyOf(step)), `${keyOf(step)} is explained, not set`);
      else if (step.row !== 'bloodColorsMenu') assert.ok(set.has(keyOf(step)), `the ${keyOf(step)} step sets it through ctx.set`);
    }
    assert.ok(set.has('automatic'), 'the stage turns on automatic play');
    assert.deepEqual(w.made.filter(([t]) => t === 'Actor').map(([, d]) => d.name), ['Brute'], 'one practice actor, for Brute');
    assert.ok(w.clocks.some((c) => c.weather?.id === 'rain'), 'Rain washes blood away shows rain through ctx.clock');
    assert.ok(w.brute.actor.system.attributes.hp.value < 40, 'the last step leaves Brute hurt');
    assert.ok(did.some(([name]) => name === 'pause'));
    assertNoForbidden(did);
  } finally { w.restore(); }
});

test('Bake is never clicked', async () => {
  const w = fakeWorld();
  try {
    const { bakeAt } = withPalette(w);
    const { hand, did } = fakeHand();
    await runTwice(BLOOD_STEPS, hand, w.ctx);
    for (const [name, sel] of did) if (['click', 'tick', 'choose'].includes(name) && typeof sel === 'string') assert.ok(!sel.includes('toolBakeBlood'), `${name} on ${sel}`);
    const at = did.findIndex(([name, p]) => name === 'moveTo' && p?.x === bakeAt.x && p?.y === bakeAt.y);
    assert.ok(at >= 0, 'the hand goes to Bake');
    assert.equal(did[at + 1]?.[0], 'press', 'and presses it without a click');
    assert.ok(did.some(([name, sel]) => name === 'click' && String(sel).includes('toolSplatBlood')), 'Splat is clicked');
    assert.ok(did.some(([name, sel]) => name === 'click' && String(sel).includes('toolClearBlood')), 'Clear is clicked');
    assert.ok(w.tracked.some((a) => a?.id === 'blood-dialog'), 'the palette goes to ctx.track');
  } finally { w.restore(); }
});

test('with Splatter deciding, the stage turns splatterSync off through ctx.set', async () => {
  const w = fakeWorld({ modules: ['splatter'], values: { splatterSync: true } });
  try {
    await BLOOD_STEPS[0].show(fakeHand().hand, w.ctx);
    assert.ok(w.sets.some(([k, v]) => k === 'splatterSync' && v === false));
    assert.equal(w.values.splatterSync, false);
  } finally { w.restore(); }
});

test('without Splatter, splatterSync is left alone', async () => {
  const w = fakeWorld({ values: { splatterSync: true } });
  try {
    await BLOOD_STEPS[0].show(fakeHand().hand, w.ctx);
    assert.ok(!w.sets.some(([k]) => k === 'splatterSync'));
  } finally { w.restore(); }
});

test('the pond is made once', async () => {
  const w = fakeWorld();
  try {
    await runTwice(BLOOD_STEPS, fakeHand().hand, w.ctx);
    const ponds = w.made.filter(([t]) => t === 'Region');
    assert.equal(ponds.length, 1);
    assert.equal(ponds[0][1].name, 'Animater practice pond');
    assert.equal(ponds[0][1].flags.animater.floor, 'water');
    assert.deepEqual(ponds[0][1].shapes, [{ type: 'rectangle', x: 1400, y: 700, width: 400, height: 300 }]);
  } finally { w.restore(); }
});

test("bloodInWater shows the pond's panel first, at Water → Flows toward, pointed at and closed", async () => {
  const w = fakeWorld();
  try {
    const { hand, did } = fakeHand();
    const panel = withRegionPanel(w, hand);
    await OPTIONS().find((s) => s.field === 'bloodInWater').show(hand, w.ctx);
    const pond = w.scene.regions.find((r) => r.name === 'Animater practice pond');
    assert.equal(pond.flags.animater.flowTo, 'e', 'the pond has a way to flow');
    assert.deepEqual(panel.opened, [pond], "the pond's panel opened");
    assert.ok(did.some(([n, s]) => n === 'click' && s === '.an-region-panel [data-section="water"] .an-rp-title'), 'its Water section');
    assert.ok(panel.pressedIn.includes(pond), 'the hand pressed inside it');
    assert.ok(!did.some(([n, s]) => n === 'click' && /Flows toward/.test(s)), 'never clicked');
    assert.equal(panel.open, null, 'closed');
  } finally { w.restore(); }
});

test("bloodColorsMenu shows Brute's own blood colour on his Token configuration first, then closes it unsaved", async () => {
  const w = fakeWorld();
  try {
    const { hand, did } = fakeHand();
    let pressedOpen = false;
    const press = hand.press;
    hand.press = async (...a) => { if (w.brute.sheet.rendered) pressedOpen = true; return press(...a); };
    await OPTIONS().find((s) => s.row === 'bloodColorsMenu').show(hand, w.ctx);
    assert.ok(did.some(([n, s]) => n === 'click' && s === `[id="${w.brute.sheet.id}"] nav [data-tab="appearance"]`), 'on its Appearance tab');
    assert.ok(pressedOpen, 'the hand pressed while it was open');
    assert.ok(!did.some(([n, s]) => (n === 'choose' || n === 'click') && /data-animater-blood-mode|button\[type="submit"\]/.test(s) && s.startsWith(`[id="${w.brute.sheet.id}"]`)), 'nothing changed or saved on it');
    assert.equal(w.brute.sheet.rendered, false, 'closed');
  } finally { w.restore(); }
});

test('floorBloodForever is the only explain-only step', () => {
  assert.deepEqual(OPTIONS().filter((s) => s.explainOnly).map(keyOf), ['floorBloodForever']);
});

test('no say repeats a hint', () => {
  assertCaptions(BLOOD_STEPS);
});

test('the stage wipes the blood Splat dressed the practice scene with, without a send', async () => {
  const w = fakeWorld();
  try {
    w.scene.flags.animater = { bloodDressed: [[1, 2, 3]], bloodKept: [[4]] };
    await BLOOD_STEPS[0].show(fakeHand().hand, w.ctx);
    assert.deepEqual(w.scene.flags.animater.bloodDressed, []);
    assert.deepEqual(w.scene.flags.animater.bloodKept, []);
    assert.deepEqual(w.world, []);
  } finally { w.restore(); }
});

test('a cut-short run whose step began again puts no setting back late', async () => {
  const w = fakeWorld({ values: { bloodTrail: true } });
  try {
    const step = BLOOD_STEPS.find((s) => s.row === 'bloodTrail' && !s.field);
    // The first run sleeps in its first pause until Back runs the step again.
    let wake;
    const first = { ...fakeHand().hand, pause: () => new Promise((_, reject) => { wake = () => reject(new Interrupted()); }) };
    const cut = step.show(first, w.ctx);
    while (!wake) await new Promise((r) => setTimeout(r, 0));
    await step.show(fakeHand().hand, w.ctx);
    const before = w.sets.length;
    wake();
    await assert.rejects(cut, Interrupted);
    assert.equal(w.sets.length, before, 'the stale run set nothing');
  } finally { w.restore(); }
});

test('the colour menu edits the row Brute bleeds and ticks No blood on another', async () => {
  const w = fakeWorld();
  try {
    await BLOOD_STEPS[0].show(fakeHand().hand, w.ctx);
    assert.deepEqual(colourRows(w.ctx), ['default', 'humanoid'], 'a practice NPC with no type bleeds the Anything else row');
    w.brute.actor.system.traits = { value: ['dragon'] };
    assert.deepEqual(colourRows(w.ctx), ['dragon', 'humanoid']);
    w.brute.actor.system.traits = { value: ['humanoid'] };
    assert.deepEqual(colourRows(w.ctx), ['humanoid', 'giant']);
    delete w.brute.actor.system.traits;
    // The menu on the page: the button and the window answer.
    globalThis.foundry.applications.instances.set('animater-blood-colors', { id: 'animater-blood-colors', close: async () => {} });
    const was = globalThis.document.querySelector;
    globalThis.document.querySelector = (sel) => (sel.includes('[data-menu="bloodColorsMenu"]') || sel.startsWith('#animater-blood-colors')
      ? { click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {}, checked: false }
      : was(sel));
    const { hand, did } = fakeHand();
    await BLOOD_STEPS.find((s) => s.row === 'bloodColorsMenu').show(hand, w.ctx);
    assert.ok(did.some(([n, sel, v]) => n === 'choose' && sel.includes('[data-blood-type="default"]') && sel.includes('color-default') && v === '#2f6bd8'));
    assert.ok(did.some(([n, sel]) => n === 'tick' && sel.includes('none-humanoid')));
    assert.ok(did.some(([n, sel]) => n === 'click' && sel.includes('button[type="submit"]')));
  } finally { w.restore(); }
});

test('a hit on a Brute with no readable health says so once', async () => {
  const w = fakeWorld();
  const warned = [], warn = console.warn;
  console.warn = (...a) => { warned.push(a.join(' ')); };
  try {
    await BLOOD_STEPS[0].show(fakeHand().hand, w.ctx);
    delete w.brute.actor.system.attributes;
    const step = BLOOD_STEPS.find((s) => s.field === 'floorBloodAmount');
    await step.show(fakeHand().hand, w.ctx);
    await step.show(fakeHand().hand, w.ctx);
    assert.equal(warned.filter((m) => m.includes('no health')).length, 1);
  } finally { console.warn = warn; w.restore(); }
});

// ---- what each step shows is in view, on a clean floor
// The practice scene able to delete what a stage takes away (the shared fake world makes and updates only).
function deletes(w) {
  const done = [];
  w.scene.deleteEmbeddedDocuments = async (type, ids) => {
    done.push([type, ids]);
    const list = type === 'Wall' ? w.scene.walls : type === 'Region' ? w.scene.regions : w.scene.tokens;
    for (const id of ids) { const i = list.findIndex((d) => d.id === id); if (i >= 0) list.splice(i, 1); }
    return ids;
  };
  return done;
}
// The camera's pans on the fake canvas, and whether a pan shows a box whole. The screen is a narrow 1000 x 900 (as the
// open map beside the settings window is): framed on the tokens alone, the walk east of Brute would be cut off.
function pans(w) {
  const list = [];
  globalThis.canvas.animatePan = async (o) => { list.push(o); };
  globalThis.innerWidth = 1000; globalThis.innerHeight = 900;
  // The settings window opened beside the field stands at the screen's right edge: the whole 1000 px is open map.
  w.ctx.openSettings = async () => ({ element: { style: {}, classList: { toggle() {} }, getBoundingClientRect: () => ({ left: 1000 }) }, setPosition() {} });
  const restore = w.restore;
  w.restore = () => { delete globalThis.innerWidth; delete globalThis.innerHeight; restore(); };
  return list;
}
const shows = (pan, { x0, y0, x1, y1 }) => !!pan?.scale && pan.x - 500 / pan.scale <= x0 && pan.x + 500 / pan.scale >= x1 && pan.y - 450 / pan.scale <= y0 && pan.y + 450 / pan.scale >= y1;
// Aria's square to three squares past Brute's: where the chapter's blood lands and its walks go.
const WALKS = { x0: 1000, y0: 700, x1: 2000, y1: 1000 };

test('the pond the blood-in-water step makes is gone at the next stage (Brute no longer stands in it)', async () => {
  const w = fakeWorld();
  try {
    const deleted = deletes(w);
    withRegionPanel(w, fakeHand().hand);
    await OPTIONS().find((s) => s.field === 'bloodInWater').show(fakeHand().hand, w.ctx);
    assert.ok(w.scene.regions.some((r) => r.name === 'Animater practice pond'), 'the step has its pond');
    await OPTIONS().find((s) => s.field === 'bloodFootprints').show(fakeHand().hand, w.ctx);
    assert.ok(!w.scene.regions.some((r) => r.name === 'Animater practice pond'), 'the next stage took it away');
    assert.deepEqual(deleted.map(([t]) => t), ['Region']);
  } finally { w.restore(); }
});

test('every stage cleans the floor on this screen only: floor blood and ground marks', async () => {
  const w = fakeWorld();
  try {
    const cleared = [], marks = [];
    Object.assign(w.game.modules.get('animater').api, { debug: { floorBlood: { clear: () => cleared.push(1), hit() {} } }, clearGroundMarks: (o) => marks.push(o) });
    for (const s of BLOOD_STEPS.slice(0, 3)) await s.show(fakeHand().hand, w.ctx);
    assert.ok(cleared.length >= 3, 'the floor blood wiped by each stage');
    assert.ok(marks.length >= 3 && marks.every((o) => o?.everyone === false), 'the ground marks cleared here, nothing sent');
  } finally { w.restore(); }
});

test('the show, the setups and every option step frame the field Aria and Brute walk on', async () => {
  const w = fakeWorld();
  try {
    const list = pans(w);
    for (const s of [BLOOD_STEPS[0], ...BLOOD_STEPS.filter((x) => x.kind === 'setup'), ...OPTIONS()]) {
      list.length = 0;
      withRegionPanel(w, fakeHand().hand);
      await s.show(fakeHand().hand, w.ctx);
      assert.ok(list.some((p) => shows(p, WALKS)), `${s.field ?? s.row ?? s.say} frames the whole walk`);
    }
  } finally { w.restore(); }
});

test("the wound blood step sees Brute close, and a hit plays Aria's strike before his health drops", async () => {
  const w = fakeWorld();
  try {
    const list = pans(w);
    await OPTIONS().find((s) => s.row === 'woundBloodAmount').show(fakeHand().hand, w.ctx);
    assert.ok(list.some((p) => p.scale >= 1.5 && Math.abs(p.x - 1550) < 1 && Math.abs(p.y - 850) < 1), "close on Brute's square");
    w.plays.length = 0;
    await OPTIONS().find((s) => s.row === 'bloodTrail' && !s.field).show(fakeHand().hand, w.ctx);
    assert.ok(w.plays.some(([r, c]) => r.id === 'animater-tour-strike' && c.source === w.aria && c.targets?.[0] === w.brute), 'the hit is seen');
  } finally { w.restore(); }
});
