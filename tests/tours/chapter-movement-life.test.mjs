import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { MOVEMENT_LIFE_STEPS } from '../../scripts/tours/chapter-movement-life.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const TAB = SETTINGS_TABS.find((t) => t.id === 'motion');
const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
const OPTIONS = () => MOVEMENT_LIFE_STEPS.filter((s) => s.kind === 'option');
const SETUPS = () => MOVEMENT_LIFE_STEPS.filter((s) => s.kind === 'setup');
const keyOf = (s) => s.field ?? s.row;
const SUBMIT = 'button[type="submit"]';

test('claims and order', () => {
  const chapter = chapterById('movement-life');
  assert.equal(chapter.steps, MOVEMENT_LIFE_STEPS);
  assert.deepEqual([...chapter.claims.rows], TAB.rows.map(rowKey));
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row and extra, in the settings window order');
  const kinds = MOVEMENT_LIFE_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.deepEqual(kinds.slice(1, 4), ['setup', 'setup', 'setup']);
  assert.deepEqual(kinds.slice(4), OPTIONS().map(() => 'option'), 'the options come last');
  for (const step of MOVEMENT_LIFE_STEPS) assert.equal(typeof step.show, 'function');
  assert.ok(Object.isFrozen(MOVEMENT_LIFE_STEPS) && MOVEMENT_LIFE_STEPS.every(Object.isFrozen));
});

test('steps run twice with no direct writes', async () => {
  const w = fakeWorld();
  try {
    const { hand, did } = fakeHand();
    const colds = [];
    const update = w.scene.update;
    w.scene.update = async (change) => { colds.push(change); return update.call(w.scene, change); };
    await runTwice(MOVEMENT_LIFE_STEPS, hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const step of OPTIONS()) {
      if (step.explainOnly) assert.ok(!set.has(keyOf(step)), `${keyOf(step)} is explained, not set`);
      else assert.ok(set.has(keyOf(step)), `the ${keyOf(step)} step sets it through ctx.set`);
    }
    assert.ok(w.sets.some(([k, v]) => k === 'heldTorches' && v === true), 'held torches turned on before the light tab is shown');
    assert.deepEqual(w.made.filter(([t]) => t === 'Actor').map(([, d]) => d.name), ['Aria'], 'one practice actor, for Aria');
    const ponds = w.made.filter(([t]) => t === 'Region');
    assert.equal(ponds.length, 1, 'the pond is made once');
    assert.equal(ponds[0][1].flags.animater.floor, 'water');
    assert.deepEqual(ponds[0][1].shapes, [{ type: 'rectangle', x: 1400, y: 1100, width: 600, height: 300 }]);
    assert.ok(w.brute.updates.some((u) => u.width === 3 && u.height === 3), 'Brute is made a giant');
    assert.ok(w.aria.updates.some((u) => u.light?.animation?.type === 'torch' && u.light.dim === 4 && u.light.bright === 2), 'Aria is given a torch light');
    assert.ok(!w.brute.updates.some((u) => u.light), 'Brute is never lit');
    assert.ok(w.aria.updates.some((u) => u.movementAction === 'fly'), 'Aria flies for the hover');
    assert.ok(colds.some((c) => c['flags.animater.cold'] === 'cold'), 'the cold goes on the practice scene');
    const rushes = w.plays.filter(([r]) => r?.id === 'animater-tour-rush');
    assert.ok(rushes.length >= 3 && rushes.every(([, c]) => c.source === w.aria), 'the rush plays from Aria');
    assert.ok(rushes.some(([, , v]) => v.afterimages === false) && rushes.some(([, , v]) => v.afterimages === true), 'a rush with afterimages off and one with them on');
    assert.ok(did.some(([name]) => name === 'pause'));
    assertNoForbidden(did);
  } finally { w.restore(); }
});

test('token sheets are tracked, and only the practice token is ever submitted', async () => {
  const w = fakeWorld();
  try {
    const { hand, did } = fakeHand();
    await runTwice(MOVEMENT_LIFE_STEPS, hand, w.ctx);
    assert.ok(w.tracked.includes(w.brute.sheet), "Brute's sheet goes to ctx.track");
    assert.ok(w.tracked.includes(w.aria.sheet), "Aria's sheet goes to ctx.track");
    const submits = did.filter(([name, sel]) => name === 'click' && String(sel).includes(SUBMIT));
    assert.ok(submits.length >= 1, 'the breath and light step submits');
    // The only submit is the breath and light step's, on Aria's own (practice) token sheet; Brute's is never submitted.
    for (const [, sel] of submits) assert.ok(sel.startsWith(`[id="${w.aria.sheet.id}"]`), `submit only on Aria's sheet: ${sel}`);
    for (const sel of w.clicks.filter((s) => s.includes(SUBMIT))) assert.ok(sel.startsWith(`[id="${w.aria.sheet.id}"]`), sel);
    assert.ok(!did.some(([name, sel]) => name === 'click' && String(sel).startsWith(`[id="${w.brute.sheet.id}"] ${SUBMIT}`)));
  } finally { w.restore(); }
});

test('the movement sounds and voice steps close the sheet without saving', async () => {
  const w = fakeWorld();
  try {
    for (const step of SETUPS().slice(0, 2)) {
      const { hand, did } = fakeHand();
      await step.show(hand, w.ctx);
      assert.ok(!did.some(([name, sel]) => name === 'click' && String(sel).includes(SUBMIT)), 'nothing submitted');
      assert.equal(w.brute.sheet.rendered, false, 'the sheet is closed');
      assert.ok(did.some(([name, sel]) => name === 'click' && /data-movement-preview|data-animater-voice-preview/.test(String(sel))), 'a preview is played');
    }
  } finally { w.restore(); }
});

test('the giant and the flyer are put back by the stage', async () => {
  const w = fakeWorld();
  try {
    const { hand } = fakeHand();
    await runTwice(MOVEMENT_LIFE_STEPS, hand, w.ctx);
    // Left as a cut-short demo would leave them: Brute a lit 3x3 giant with tour flags, Aria flying, the scene cold.
    await w.brute.update({ width: 3, height: 3, light: { dim: 4, bright: 2, animation: { type: 'torch' } }, 'flags.animater.breathFrom': 'left', 'flags.animater.lightAs': 'lantern', 'flags.animater.torchHand': 'left', 'flags.animater.noShadow': true });
    await w.aria.update({ movementAction: 'fly', light: { dim: 4, bright: 2, animation: { type: 'torch' } }, 'flags.animater.breathFrom': 'left', 'flags.animater.lightAs': 'lantern', 'flags.animater.torchHand': 'left', 'flags.animater.noShadow': true });
    await w.aria.sheet.render();
    await w.scene.update({ 'flags.animater.cold': 'cold' });
    await OPTIONS()[0].show(hand, w.ctx);
    assert.equal(w.brute.width, 1);
    assert.equal(w.brute.height, 1);
    assert.equal(w.aria.movementAction, 'walk');
    assert.equal(w.brute.light.dim, 0);
    assert.equal(w.brute.light.bright, 0);
    assert.equal(w.brute.light.animation?.type ?? null, null, 'the torch animation goes too');
    for (const key of ['breathFrom', 'lightAs', 'torchHand', 'noShadow']) assert.equal(w.brute.flags.animater?.[key], undefined, key);
    assert.equal(w.aria.light.dim, 0);
    assert.equal(w.aria.light.bright, 0);
    assert.equal(w.aria.light.animation?.type ?? null, null, "Aria's torch animation goes too");
    for (const key of ['breathFrom', 'lightAs', 'torchHand', 'noShadow']) assert.equal(w.aria.flags.animater?.[key], undefined, `Aria ${key}`);
    assert.equal(w.scene.flags.animater?.cold, undefined, 'the cold is cleared');
    assert.equal(w.brute.sheet.rendered, false);
    assert.equal(w.aria.sheet.rendered, false);
  } finally { w.restore(); }
});

test('a cut-short demo puts its setting back only while no later run has begun', async () => {
  const w = fakeWorld({ values: { afterimages: true } });
  try {
    const step = OPTIONS().find((s) => s.row === 'afterimages' && !s.field);
    let cut;
    const held = new Promise((_, reject) => { cut = () => reject(new Interrupted()); });
    held.catch(() => {});
    const { hand } = fakeHand();
    let first = true;
    const stale = { ...hand, pause: async () => { if (first) { first = false; return held; } } };
    const running = step.show(stale, w.ctx);
    // Wait until the demo has turned afterimages off and sleeps in its look.
    for (let i = 0; i < 50 && first; i++) await new Promise((r) => setTimeout(r, 0));
    assert.equal(first, false, 'the demo reached its pause');
    assert.equal(w.values.afterimages, false);
    // Back: another run of the play begins, then the stale one wakes up interrupted.
    await OPTIONS()[0].show(fakeHand().hand, w.ctx);
    const before = w.sets.length;
    cut();
    await assert.rejects(running, Interrupted);
    assert.ok(!w.sets.slice(before).some(([k]) => k === 'afterimages'), 'the stale run puts nothing back');
    assert.equal(w.values.afterimages, false);
  } finally { w.restore(); }
});

test('explain-only is exactly motionPriority and earthSpells', () => {
  assert.deepEqual(OPTIONS().filter((s) => s.explainOnly).map(keyOf), ['motionPriority', 'earthSpells']);
});

test('no say repeats a hint', () => {
  assertCaptions(MOVEMENT_LIFE_STEPS);
});

// ---- what each step shows is in view, on a clean floor
// The camera's pans on the fake canvas, and whether a pan shows a box whole. The screen is a narrow 1000 x 900 (as the
// open map beside the settings window is): framed on the tokens alone, a demo east of Brute would be cut off.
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
// The api's floor cleaning recorded: floor blood wiped, ground marks cleared (with their options).
function floorCalls(w) {
  const cleared = [], marks = [];
  Object.assign(w.game.modules.get('animater').api, { debug: { floorBlood: { clear: () => cleared.push(1), hit() {} } }, clearGroundMarks: (o) => marks.push(o) });
  return { cleared, marks };
}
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
// Aria's square to the giant's three squares east of Brute's, and the pond under his walk.
const FIELD = { x0: 1000, y0: 800, x1: 2400, y1: 1400 };
const option = (row, field) => OPTIONS().find((s) => s.row === row && s.field === field);

test('the pond the ripples step makes is gone at the next stage, and every stage cleans the floor here', async () => {
  const w = fakeWorld();
  try {
    deletes(w);
    const { marks } = floorCalls(w);
    await option('cameraShake', 'giantRipples').show(fakeHand().hand, w.ctx);
    assert.ok(w.scene.regions.some((r) => r.name === 'Animater practice pond'), 'the step has its pond');
    await option('cameraShake', 'earthSpells').show(fakeHand().hand, w.ctx);
    assert.deepEqual(w.scene.regions, [], 'the next stage took it away');
    assert.ok(marks.length >= 2 && marks.every((o) => o?.everyone === false), "the giant's footprints cleared here only");
  } finally { w.restore(); }
});

test('every option step frames the giant\'s walk and the pond, and the show frames it too', async () => {
  const w = fakeWorld();
  try {
    const list = pans(w);
    for (const s of [MOVEMENT_LIFE_STEPS[0], ...OPTIONS()]) {
      list.length = 0;
      await s.show(fakeHand().hand, w.ctx);
      assert.ok(list.some((p) => shows(p, FIELD)), `${keyOf(s) ?? s.say} frames the field`);
    }
  } finally { w.restore(); }
});

test('idle life, breathing, breath and hover are seen close on Aria', async () => {
  const w = fakeWorld();
  try {
    const list = pans(w);
    for (const [row, field] of [['idleLife'], ['idleLife', 'idleLifeStrength'], ['idleLife', 'breathVapor'], ['idleBreathing'], ['idleHover']]) {
      list.length = 0;
      await option(row, field).show(fakeHand().hand, w.ctx);
      assert.ok(list.some((p) => p.scale >= 1.5 && Math.abs(p.x - 1050) < 1 && Math.abs(p.y - 850) < 1), `${field ?? row} close on Aria`);
    }
  } finally { w.restore(); }
});
