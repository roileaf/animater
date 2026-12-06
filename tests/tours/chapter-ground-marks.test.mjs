import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { GROUND_MARKS_STEPS, LOCAL } from '../../scripts/tours/chapter-ground-marks.mjs';
import { optionFor } from '../../scripts/tours/tour-options.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { PRACTICE_ROOM } from '../../scripts/tours/tour-kit.mjs';
import { fakeWorld } from '../helpers/tour-world.mjs';
import { fakeHand, fakeCanvas, expectedOptions, assertCaptions, assertNoForbidden, withRegionPanel } from '../helpers/tour-chapter-checks.mjs';

const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
const ROWS = SETTINGS_TABS.flatMap((t) => t.rows);
const OPTIONS = () => GROUND_MARKS_STEPS.filter((s) => s.kind === 'option');
const TIDY = 'Tidy up (Animater)';
const FLOORS = ['sand', 'mud', 'snow', 'dirt', 'grass', 'stone', 'wood', 'water', 'ice'];

// The fake world with what this chapter touches: a drawn canvas showing the practice scene, Animater's debug api
// recording each mark, print and heard step, the GM's user flags spied on, every update of the practice scene kept, and
// (when `palette` is set) the Animater controls with the Tidy up button whose palette opens as a DialogV2.
function groundWorld({ palette = false } = {}) {
  const w = fakeWorld({ values: { groundMarksLocal: false, movementFeelLocal: false } });
  const calls = [], flagWrites = [], sceneUpdates = [];
  const canvas = Object.assign(globalThis.canvas, fakeCanvas(), { scene: w.scene });
  canvas.dimensions.size = 100;
  w.game.time = { worldTime: 100000 };
  w.game.user.flags = { animater: { prefabs: [{ name: 'Inn' }], ownArt: [{ url: 'mine.webp' }] } };
  w.game.user.setFlag = async (...a) => { flagWrites.push(a); };
  w.game.user.unsetFlag = async (...a) => { flagWrites.push(a); };
  w.game.modules.get('animater').api.debug = {
    landMark: (center, element, radius) => { calls.push(['landMark', center, element, radius, canvas.scene?.id, { local: w.values.groundMarksLocal, feel: w.values.movementFeelLocal, quality: w.values.quality }]); return { mark: element }; },
    printHere: (x, y, o) => { calls.push(['printHere', x, y, o]); return () => {}; },
    heardStepHere: (x, y, o) => { calls.push(['heardStepHere', x, y, o, canvas.scene?.id]); return 1; },
  };
  w.game.modules.get('animater').api.clearGroundMarks = (o) => { calls.push(['clearGroundMarks', o, canvas.scene?.id]); return { here: true, everyone: false }; };
  const update = w.scene.update;
  w.scene.update = async (change) => { sceneUpdates.push(structuredClone(change)); return update.call(w.scene, change); };
  // The palette: its button in the controls, a DialogV2 found by its title once pressed, its buttons answering.
  const state = { dialog: null, cleared: 0 };
  const apps = globalThis.foundry.applications.instances;
  if (palette) {
    const element = (sel) => ({ dataset: {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, click() {} });
    globalThis.document.querySelector = (sel) => {
      if (sel === '[data-control="animater"]' || sel === '[data-tool="animaterTidy"]') return element(sel);
      if (state.dialog && sel.startsWith(`[id="${state.dialog.id}"]`)) return element(sel);
      return null;
    };
  }
  const { hand, did } = fakeHand();
  hand.click = async (sel) => {
    did.push(['click', sel, canvas.scene?.id]);
    if (sel === '[data-tool="animaterTidy"]') {
      const app = { id: 'tidy-dialog', rendered: true, options: { window: { title: TIDY } }, async close() { app.rendered = false; apps.delete(app.id); state.dialog = null; } };
      apps.set(app.id, app);
      state.dialog = app;
    }
    if (state.dialog && sel === `[id="${state.dialog.id}"] button[data-action="toolClearGroundMarks"]`) { state.cleared++; await state.dialog.close(); }
  };
  const tagged = (tag) => w.scene.regions.filter((d) => d.flags?.animater?.tourPiece === tag);
  return { ...w, canvas, calls, flagWrites, sceneUpdates, state, hand, did, tagged };
}
// A region's rectangle in squares: [col0, row0, col1, row1], its far edges exclusive.
const squares = (region) => { const s = region.shapes[0]; return [(s.x - 300) / 100, (s.y - 200) / 100, (s.x - 300 + s.width) / 100, (s.y - 200 + s.height) / 100]; };
const overlaps = ([a0, b0, a1, b1], [c0, d0, c1, d1]) => a0 < c1 && c0 < a1 && b0 < d1 && d0 < b1;

test('ground marks claims its rows and covers each with its extras, in order', () => {
  const chapter = chapterById('ground-marks');
  assert.equal(chapter.steps, GROUND_MARKS_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['groundMarks', 'elementReactions', 'marksChangeFloor', 'movementFeel', 'movementGmPerception', 'quietSneaking', 'heardSteps', 'oldTracks', 'floorCover', 'regionSteps']);
  assert.deepEqual([...chapter.claims.tools], ['toolClearGroundMarks']);
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows));
  assert.equal(OPTIONS().length, 38);
  assert.deepEqual(GROUND_MARKS_STEPS.map((s) => s.kind), ['show', 'setup', ...Array(38).fill('option')]);
  assert.ok(Object.isFrozen(GROUND_MARKS_STEPS) && GROUND_MARKS_STEPS.every(Object.isFrozen));
  const explained = OPTIONS().filter((s) => s.explainOnly).map((s) => s.field ?? s.row);
  assert.deepEqual(explained, ['groundMarkMinutes', 'movementStealth', 'quietSneaking']);
  assertCaptions(GROUND_MARKS_STEPS);
});

test('LOCAL matches each row\'s screen switch in SETTINGS_TABS', () => {
  for (const key of chapterById('ground-marks').claims.rows) {
    const row = ROWS.find((r) => rowKey(r) === key);
    assert.equal(LOCAL[key], row.local !== key ? row.local : undefined, key);
  }
  assert.ok(Object.isFrozen(LOCAL));
});

test('its steps run twice writing only through ctx and the practice scene', async () => {
  const w = groundWorld();
  try {
    const steps = chapterSteps(chapterById('ground-marks'), new Map(), w.ctx);
    assert.equal(steps.length, 40);
    for (const step of steps) for (let i = 0; i < 2; i++) await step.show(w.hand);
    assert.deepEqual(w.world, [], 'no real document is written');
    assert.deepEqual(w.flagWrites, [], "the GM's user flags are never written");
    const set = new Set(w.sets.map(([k]) => k));
    for (const step of OPTIONS()) assert.ok(set.has(step.field ?? step.row), `${step.field ?? step.row} set through ctx.set`);
    assert.ok(w.sets.some(([k, v]) => k === 'groundMarksLocal' && v === true), 'ground marks turned on for this screen');
    assert.ok(w.sets.some(([k, v]) => k === 'movementFeelLocal' && v === true), 'movement effects turned on for this screen');
    assert.ok(w.sets.some(([k, v]) => k === 'toolClearGroundMarks' && v === true) || w.values.toolClearGroundMarks !== false);
    const actions = new Set(w.aria.updates.map((u) => u.movementAction).filter(Boolean));
    for (const a of ['walk', 'swim', 'burrow', 'fly']) assert.ok(actions.has(a), `Aria ${a}s`);
    assert.ok(w.aria.updates.some((u) => u.movementAction === 'swim' && u.elevation === -5), 'Aria swims under the surface');
    assert.ok(w.aria.updates.some((u) => u.movementAction === 'burrow' && u.elevation === -5), 'Aria burrows');
    assert.ok(w.aria.updates.some((u) => u.movementAction === 'fly' && u.elevation === 20), 'Aria takes off');
    assert.ok(w.aria.updates.some((u) => u.hidden === true), 'Aria walks hidden');
    assert.equal(w.aria.hidden, false, 'and is shown again');
    assert.ok(!w.brute.updates.length, 'Brute is never moved');
    assert.equal(w.brute.object.controlled, false, 'Brute is released');
    // The pieces, each once: nine floors in a row, the deep pond and the steps region.
    for (const kind of FLOORS) {
      const [floor, more] = w.tagged(`floor-${kind}`);
      assert.ok(floor && !more, `one floor-${kind}`);
      assert.equal(floor.flags.animater.floor, kind);
    }
    const [deep] = w.tagged('deep'), [stepsRegion] = w.tagged('steps');
    assert.equal(w.tagged('deep').length, 1);
    assert.equal(w.tagged('steps').length, 1);
    assert.equal(deep.flags.animater.floor, 'water');
    assert.equal(deep.flags.animater.waterDepth, 'deep');
    assert.equal(stepsRegion.flags.animater.floor, 'grass');
    assert.equal(w.scene.regions.length, 11);
    const floors = FLOORS.map((k) => squares(w.tagged(`floor-${k}`)[0]));
    for (const [c0, r0, c1, r1] of floors) assert.deepEqual([c1 - c0, r1 - r0], [2, 2], '2 x 2');
    assert.equal(new Set(floors.map(([, r0]) => r0)).size, 1, 'in a row');
    // Clear of Brute (two squares), of Aria's square, of the practice room and of the fire chapter's pond and field.
    const room = [PRACTICE_ROOM.left, PRACTICE_ROOM.top, PRACTICE_ROOM.right, PRACTICE_ROOM.bottom];
    for (const region of w.scene.regions) {
      const box = squares(region), name = region.flags.animater.tourPiece;
      assert.ok(!overlaps(box, [10, 4, 15, 9]), `${name} two squares clear of Brute`);
      assert.ok(!overlaps(box, [7, 6, 8, 7]), `${name} off Aria's square`);
      assert.ok(!overlaps(box, room), `${name} clear of the practice room`);
      assert.ok(!overlaps(box, [2, 11, 9, 17]) && !overlaps(box, [14, 11, 23, 17]), `${name} clear of the fire chapter's pond and field`);
    }
    // Marks and heard steps only while the practice scene shows.
    const marks = w.calls.filter(([n]) => n === 'landMark');
    const [, , , , , firstOn] = marks[0];
    assert.equal(firstOn.local, true, 'ground marks on for this screen before the first mark');
    assert.equal(firstOn.feel, true, 'movement effects on for this screen before the first mark');
    assert.equal(firstOn.quality, 'full', 'Full quality on this screen before the first mark');
    const clears = w.calls.filter(([n]) => n === 'clearGroundMarks');
    assert.ok(clears.length >= 39, 'every stage clears the marks');
    assert.ok(clears.every(([, o, scene]) => o?.everyone === false && scene === 'practice'), 'this screen only, on the practice scene');
    assert.ok(w.calls.findIndex(([n]) => n === 'clearGroundMarks') < w.calls.findIndex(([n]) => n === 'landMark'), 'cleared before the show lands its marks');
    assert.ok(marks.some(([, , e]) => e === 'fire') && marks.some(([, , e]) => e === 'cold'));
    assert.ok(marks.every(([, , , , scene]) => scene === 'practice'));
    const heard = w.calls.filter(([n]) => n === 'heardStepHere');
    assert.ok(heard.some(([, , , o]) => o?.vague === true) && heard.some(([, , , o]) => o?.vague === false), 'vague and exact heard steps');
    // Rain on the practice scene for Weather on the ground, then gone again; old tracks off again.
    assert.ok(w.sceneUpdates.some((u) => u.weather === 'rain'), 'it rains on the practice scene');
    assert.equal(w.scene.weather, '', 'and stops');
    assert.equal(w.scene.flags.animater.oldTracks, 'off', 'old tracks off again');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('old tracks are written to the practice scene\'s flags only', async () => {
  const w = groundWorld();
  try {
    const step = GROUND_MARKS_STEPS.find((s) => s.row === 'oldTracks');
    await step.show(w.hand, w.ctx);
    const write = w.sceneUpdates.find((u) => Array.isArray(u['flags.animater.tracks']));
    assert.ok(write, 'the tracks are written to the practice scene');
    assert.equal(write['flags.animater.oldTracks'], 'gm');
    assert.equal(write['flags.animater.oldTrackHours'], 24);
    const tracks = write['flags.animater.tracks'];
    assert.ok(tracks.length > 6);
    const ages = new Set(tracks.map((s) => (100000 - s[5]) / 3600));
    assert.deepEqual([...ages].sort((a, b) => a - b), [1, 8, 18], 'an hour old, eight hours and eighteen');
    assert.ok(tracks.every((s) => s[4] === 1), 'on mud');
    assert.ok(w.sets.some(([k]) => k === 'oldTracks'));
    assert.equal(w.scene.flags.animater.oldTracks, 'off', 'off again afterwards');
    assert.deepEqual(w.world, []);
  } finally { w.restore(); }
});

test('the region moves from its blood step to a burnt one', async () => {
  const w = groundWorld();
  try {
    await GROUND_MARKS_STEPS.find((s) => s.row === 'regionSteps').show(w.hand, w.ctx);
    const [region] = w.tagged('steps');
    const looks = region.flags.animater.steps.map((s) => s.look);
    assert.equal(looks[region.flags.animater.step], 'burnt', 'its own Burnt step');
    assert.ok(w.sets.some(([k, v]) => k === 'regionSteps' && v === false));
    await GROUND_MARKS_STEPS[0].show(w.hand, w.ctx);
    assert.equal(looks[region.flags.animater.step], 'blood', 'the next stage puts it back on its blood step');
  } finally { w.restore(); }
});

test('the Tidy up palette is with the runner before its press, and the clear is pressed on the practice scene', async () => {
  const w = groundWorld({ palette: true });
  try {
    const setup = GROUND_MARKS_STEPS.find((s) => s.kind === 'setup');
    await setup.show(w.hand, w.ctx);
    const press = w.did.findIndex(([n, s]) => n === 'click' && s === '[data-tool="animaterTidy"]');
    assert.ok(press >= 0, 'the palette opened from its button');
    assert.equal(w.state.cleared, 1, 'Clear ground marks pressed');
    assert.ok(w.did.filter(([n]) => n === 'click').every(([, , scene]) => scene === 'practice'));
    assert.ok(w.calls.filter(([n]) => n === 'landMark').length >= 2, 'two marks to clear');
    assert.ok(w.tracked.some((c) => c && typeof c.close === 'function' && !c.id), 'a closer for the palette');
    // A Stop while the palette shows: the closer closes it.
    const apps = globalThis.foundry.applications.instances;
    const app = { id: 'left-open', rendered: true, options: { window: { title: TIDY } }, async close() { app.rendered = false; } };
    apps.set(app.id, app);
    for (const c of w.tracked) await c?.close?.();
    assert.equal(app.rendered, false, 'closed with the tour');
  } finally { w.restore(); }
});

test('a palette the GM has open is never pressed', async () => {
  const w = groundWorld({ palette: true });
  try {
    const app = { id: 'gms-own', rendered: true, options: { window: { title: TIDY } }, async close() { app.rendered = false; } };
    globalThis.foundry.applications.instances.set(app.id, app);
    await GROUND_MARKS_STEPS.find((s) => s.kind === 'setup').show(w.hand, w.ctx);
    assert.ok(!w.did.some(([n, s]) => n === 'click' && s === '[data-tool="animaterTidy"]'));
    assert.equal(app.rendered, true, "the GM's palette is left open");
  } finally { w.restore(); }
});

test('off the practice scene nothing lands, moves or opens', async () => {
  const w = groundWorld({ palette: true });
  try {
    w.canvas.scene = { id: 'the-gms-own', update: async () => { throw new Error("the GM's scene is never written"); } };
    for (const s of GROUND_MARKS_STEPS) await s.show(w.hand, w.ctx);
    assert.deepEqual(w.calls, [], 'no mark, print or heard step');
    assert.deepEqual(w.made, [], 'no piece made');
    assert.deepEqual(w.aria.updates, [], 'Aria is not moved');
    assert.ok(!w.did.some(([n]) => n === 'click'), 'nothing pressed');
  } finally { w.restore(); }
});

test("regionSteps shows the steps region's panel first, at its Steps, the step it is on pointed at; then closed", async () => {
  const w = groundWorld();
  try {
    const panel = withRegionPanel(w, w.hand);
    await OPTIONS().find((s) => s.row === 'regionSteps').show(w.hand, w.ctx);
    const steps = w.tagged('steps')[0];
    assert.deepEqual(panel.opened, [steps], "the steps region's panel opened");
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === '.an-region-panel [data-section="steps"] .an-rp-title'), 'its Steps section');
    assert.ok(panel.pressedIn.includes(steps), 'the hand pressed inside it');
    assert.ok(!w.did.some(([n, s]) => n === 'click' && /an-rp-steps/.test(s)), 'no step is clicked');
    assert.equal(panel.open, null, 'closed');
  } finally { w.restore(); }
});

test("oldTracks shows the scene's Old tracks on its Scene configuration, once set, then closes it unsaved", async () => {
  const w = groundWorld();
  try {
    const sheet = { id: 'SceneConfig-practice', rendered: false, async render() { sheet.rendered = true; }, async close() { sheet.rendered = false; } };
    w.scene.sheet = sheet;
    const page = globalThis.document.querySelector;
    globalThis.document.querySelector = (sel) => (sheet.rendered && sel.startsWith('[id="SceneConfig-practice"]') ? { dataset: {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, click() {} } : page(sel));
    let pressedOn = null;
    const press = w.hand.press;
    w.hand.press = async (...a) => { if (sheet.rendered) pressedOn = w.scene.flags.animater?.oldTracks; return press(...a); };
    await OPTIONS().find((s) => s.row === 'oldTracks').show(w.hand, w.ctx);
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === '[id="SceneConfig-practice"] nav [data-tab="animater"]'), 'on its Animater tab');
    assert.equal(pressedOn, 'gm', 'pointed at while the scene asks for old tracks');
    assert.ok(!w.did.some(([n, s]) => (n === 'click' || n === 'choose') && /oldTracks"\]/.test(s ?? '')), 'never changed');
    assert.equal(sheet.rendered, false, 'closed');
  } finally { w.restore(); }
});

test("movementFeel first points at the scene's Floor on its Scene configuration (the caption's place), unchanged, then closes it", async () => {
  const w = groundWorld();
  try {
    const sheet = { id: 'SceneConfig-practice', rendered: false, async render() { sheet.rendered = true; }, async close() { sheet.rendered = false; } };
    w.scene.sheet = sheet;
    const page = globalThis.document.querySelector;
    const asked = [];
    globalThis.document.querySelector = (sel) => {
      if (sheet.rendered && sel.startsWith('[id="SceneConfig-practice"]')) { asked.push(sel); return { dataset: {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, click() {} }; }
      return page(sel);
    };
    let pressedOpen = false;
    const press = w.hand.press;
    w.hand.press = async (...a) => { if (sheet.rendered) pressedOpen = true; return press(...a); };
    await OPTIONS().find((s) => s.row === 'movementFeel' && !s.field).show(w.hand, w.ctx);
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === '[id="SceneConfig-practice"] nav [data-tab="animater"]'), 'on its Animater tab');
    assert.ok(asked.some((s) => s.includes('[data-scene-row="floor"]')), 'the Floor row looked for');
    assert.ok(pressedOpen, 'pointed while it was open');
    assert.ok(!w.did.some(([n, s]) => n === 'choose' && /flags\.animater\.floor"/.test(s ?? '')), 'never chosen');
    assert.equal(sheet.rendered, false, 'closed');
  } finally { w.restore(); }
});

test("burrowHolesStay points at the Tidy up button (the caption's Clear rubble), its button shown through the layer, not opened", async () => {
  const w = groundWorld({ palette: true });
  w.values.toolClearRubble = false;
  try {
    const moved = [];
    const moveTo = w.hand.moveTo;
    w.hand.moveTo = async (...a) => { moved.push(a); return moveTo(...a); };
    await OPTIONS().find((s) => s.field === 'burrowHolesStay').show(w.hand, w.ctx);
    assert.ok(w.sets.some(([k, v]) => k === 'toolClearRubble' && v === true), 'the Clear rubble button shown through the layer');
    assert.ok(moved.length > 0, 'the hand went to it');
    assert.ok(!w.did.some(([n, s]) => n === 'click' && s === '[data-tool="animaterTidy"]'), 'Tidy up is pointed at, not opened');
    assert.ok(w.sets.some(([k]) => k === 'burrowHolesStay'), 'then the switch is shown');
  } finally { w.restore(); }
});

test('optionFor makes optionStep steps on its tab, turning the chapter\'s screen switch on first', async () => {
  const w = fakeWorld({ values: { someLocal: false } });
  try {
    const staged = [], shown = [];
    const option = optionFor({ tab: 'ground', locals: { someRow: 'someLocal' }, stage: async (hand, ctx) => { staged.push(ctx); } });
    const step = option('someRow', null, async () => { shown.push(w.values.someLocal); });
    assert.equal(step.kind, 'option');
    assert.equal(step.row, 'someRow');
    const { hand } = fakeHand();
    await step.show(hand, w.ctx);
    assert.deepEqual(staged, [w.ctx]);
    assert.deepEqual(shown, [true], 'the screen switch is on for the demo');
    const explained = option('someRow', 'f', async () => {}, { explainOnly: true });
    assert.equal(explained.explainOnly, true);
    assert.equal(explained.field, 'f');
  } finally { w.restore(); }
});

test('an option step frames what its demo plays on (its floor, the pond), the tokens left out when they would make it small', async () => {
  const w = groundWorld();
  const width = Object.getOwnPropertyDescriptor(globalThis, 'innerWidth');
  Object.defineProperty(globalThis, 'innerWidth', { value: 900, configurable: true, writable: true });
  const pans = [];
  w.canvas.animatePan = async (t) => { pans.push(t); };
  try {
    await OPTIONS().find((s) => s.field === 'movementFootprintMudSeconds').show(w.hand, w.ctx);
    // The mud is squares 18-19 of row 0: (2100, 200) to (2300, 400) on the scene with its padding.
    assert.ok(pans.some((p) => p.x === 2200 && p.y === 300), 'the camera on the mud');
    pans.length = 0;
    await OPTIONS().find((s) => s.field === 'underwaterOpacity').show(w.hand, w.ctx);
    assert.ok(pans.some((p) => p.x === 3000 && p.y === 400), 'the camera on the deep pond');
  } finally {
    if (width) Object.defineProperty(globalThis, 'innerWidth', width); else delete globalThis.innerWidth;
    w.restore();
  }
});

test('the stage takes away the burrow holes a burrowing step dug, through the rubble clear, only on the practice scene', async () => {
  const w = groundWorld();
  let cleared = 0;
  w.game.modules.get('animater').api.debug.clearRubble = () => { cleared++; return true; };
  try {
    await OPTIONS().find((s) => s.field === 'burrowHoles').show(w.hand, w.ctx);
    assert.equal(cleared, 0, 'nothing dug before it');
    await OPTIONS().find((s) => s.row === 'heardSteps' && !s.field).show(w.hand, w.ctx);
    assert.equal(cleared, 1, 'the next stage clears the holes');
    await OPTIONS().find((s) => s.field === 'heardStepsPlace').show(w.hand, w.ctx);
    assert.equal(cleared, 1, 'once');
  } finally { w.restore(); }
});
