import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { CARRIERS_STEPS, WAGON } from '../../scripts/tours/chapter-carriers.mjs';
import { releaseAll } from '../../scripts/tours/tour-kit.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { fakeWorld, runTwice, applyUpdate } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const TAB = SETTINGS_TABS.find((t) => t.id === 'scenes');
const OPTIONS = () => CARRIERS_STEPS.filter((s) => s.kind === 'option');
const SETUPS = () => CARRIERS_STEPS.filter((s) => s.kind === 'setup');
const keyOf = (s) => s.field ?? s.row;
const step = (row, field) => CARRIERS_STEPS.find((s) => s.row === row && s.field === field);
const CARRY = '#token-hud [data-action="animater-carry"]';
const TOOL = '[data-tool="animaterCarry"]';
const SUBMIT = 'button[type="submit"]';

// The fake world's scene makes plain embedded documents: a Token made there gets what a real one has on the canvas (an
// object that can be selected and targeted, a sheet) and records its updates and target calls.
function withWagon(w) {
  const targets = [];
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    if (type !== 'Token') return docs;
    for (const t of docs) {
      t.updates = [];
      t.update = async (change) => { t.updates.push(change); applyUpdate(t, change); return t; };
      t.object = {
        controlled: false, targeted: false,
        control() { t.object.controlled = true; return true; },
        release() { t.object.controlled = false; return true; },
        setTarget(on) { targets.push(on); t.object.targeted = on; if (on) w.game.user.targets.add(t.object); else w.game.user.targets.delete(t.object); },
      };
      t.sheet = { id: 'sheet-wagon', rendered: false, async render() { t.sheet.rendered = true; }, async close() { t.sheet.rendered = false; } };
    }
    return docs;
  };
  return { targets, wagon: () => w.scene.tokens.find((t) => t.name === WAGON) };
}
// The Animater controls' Carrier tool on the page.
function withTool() {
  const was = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => (sel === TOOL || sel === '[data-control="animater"]'
    ? { click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {} }
    : was(sel));
}

test('claims and order', () => {
  const chapter = chapterById('carriers');
  assert.equal(chapter.steps, CARRIERS_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['carriers', 'carrierSounds']);
  assert.deepEqual([...chapter.claims.rows], TAB.rows.filter((r) => ['carriers', 'carrierSounds'].includes(r.world)).map((r) => r.world));
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row and extra, in the settings window order');
  assert.deepEqual(OPTIONS().map(keyOf), ['carriers', 'carrierVolume', 'carrierSounds']);
  const kinds = CARRIERS_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.deepEqual(kinds.slice(1, 5), ['setup', 'setup', 'setup', 'setup']);
  assert.deepEqual(kinds.slice(5), OPTIONS().map(() => 'option'), 'the options come last');
  for (const s of CARRIERS_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(CARRIERS_STEPS) && CARRIERS_STEPS.every(Object.isFrozen));
});

test('steps run twice with no direct writes', async () => {
  const w = fakeWorld();
  try {
    const { wagon } = withWagon(w);
    const { hand, did } = fakeHand();
    await runTwice(CARRIERS_STEPS, hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const s of OPTIONS()) assert.ok(set.has(keyOf(s)), `the ${keyOf(s)} step sets it through ctx.set`);
    const tokens = w.made.filter(([t]) => t === 'Token');
    assert.equal(tokens.length, 1, 'the wagon is made once');
    const data = tokens[0][1];
    assert.equal(data.name, 'Animater practice wagon');
    assert.deepEqual([data.x, data.y, data.width, data.height], [1200, 1100, 2, 1]);
    assert.equal(data.texture.src, 'icons/svg/mystery-man.svg');
    assert.equal(data.actorLink, false);
    assert.deepEqual(data.flags.animater, { carrier: 'wagon', carrierLook: 'wagon' });
    assert.ok(w.scene.tokens.includes(wagon()), 'the wagon is on the practice scene');
    assert.equal(w.made.filter(([t]) => t === 'Actor').length, 0, 'a carrier needs no actor');
    assert.ok(wagon().updates.some((u) => u.x === 1800), 'the wagon rides to x 1800');
    assert.ok(w.aria.updates.some((u) => u.x === 1700), 'Aria is dragged off, five squares right of the wagon');
    assert.ok(did.some(([name]) => name === 'pause'));
    assertNoForbidden(did);
  } finally { w.restore(); }
});

test('the stage puts the wagon back and drops what rode it', async () => {
  const w = fakeWorld();
  try {
    const { wagon } = withWagon(w);
    await runTwice(CARRIERS_STEPS, fakeHand().hand, w.ctx);
    const v = wagon();
    // As if a demo had left the wagon loaded, moved and made a boat.
    applyUpdate(v, { x: 1900, 'flags.animater.aboard': [{ id: w.aria.id }], 'flags.animater.carrier': 'boat', 'flags.animater.carrierLook': 'boat', 'flags.animater.carrierSeats': 2, 'flags.animater.carrierStow': true });
    applyUpdate(w.aria, { 'flags.animater.ridingOn': v.id });
    await step('carriers', undefined).show(fakeHand().hand, w.ctx);
    assert.equal(v.x, 1200);
    assert.equal(v.y, 1100);
    assert.equal(v.flags.animater.aboard, undefined);
    assert.equal(v.flags.animater.carrier, 'wagon');
    assert.equal(v.flags.animater.carrierLook, 'wagon');
    assert.equal(v.flags.animater.carrierSeats, undefined);
    assert.equal(v.flags.animater.carrierStow, undefined);
    assert.equal(w.aria.flags.animater?.ridingOn, undefined, 'resetPracticeTokens drops ridingOn');
  } finally { w.restore(); }
});

test('loading goes through the HUD with Aria and Brute selected', async () => {
  const w = fakeWorld();
  try {
    withWagon(w);
    let selected = null;
    const { hand, did } = fakeHand();
    const click = hand.click;
    hand.click = async (sel) => { if (sel === CARRY && !selected) selected = globalThis.canvas.tokens.controlled.map((o) => o === w.aria.object ? 'Aria' : o === w.brute.object ? 'Brute' : '?'); return click(sel); };
    await CARRIERS_STEPS[0].show(hand, w.ctx);
    assert.ok(did.some(([n, sel]) => n === 'click' && sel === CARRY), 'the HUD button is clicked');
    assert.deepEqual(selected, ['Aria', 'Brute']);
  } finally { w.restore(); }
});

test('the carrier sheet: boat, boat, two seats, stowed, submitted only on the wagon', async () => {
  const w = fakeWorld();
  try {
    const { wagon } = withWagon(w);
    const { hand, did } = fakeHand();
    await runTwice(CARRIERS_STEPS, hand, w.ctx);
    const root = '[id="sheet-wagon"]';
    const chose = (name, value) => did.some(([n, sel, v]) => n === 'choose' && sel === `${root} ${name}` && String(v) === value);
    assert.ok(chose('select[name="flags.animater.carrier"]', 'boat'));
    assert.ok(chose('select[name="flags.animater.carrierLook"]', 'boat'));
    assert.ok(chose('input[name="flags.animater.carrierSeats"]', '2'));
    assert.ok(w.tracked.includes(wagon().sheet), "the wagon's sheet goes to ctx.track");
    const submits = did.filter(([n, sel]) => n === 'click' && String(sel).includes(SUBMIT));
    assert.ok(submits.length >= 1);
    for (const [, sel] of submits) assert.ok(sel.startsWith(root), `submit only on the wagon's sheet: ${sel}`);
    assert.ok(!did.some(([, sel]) => String(sel).startsWith('[id="sheet-aria"]') || String(sel).startsWith('[id="sheet-brute"]')), "Aria's and Brute's sheets are never touched");
    assert.equal(wagon().sheet.rendered, false, 'the sheet is closed');
  } finally { w.restore(); }
});

test('selection and targets are released', async () => {
  const w = fakeWorld();
  try {
    const { targets } = withWagon(w);
    withTool();
    const { hand, did } = fakeHand();
    await runTwice(CARRIERS_STEPS, hand, w.ctx);
    assert.ok(did.some(([n, sel]) => n === 'click' && sel === TOOL), 'the Carrier tool is clicked');
    assert.ok(targets.includes(true), 'the wagon is targeted for the tool');
    assert.equal(targets.at(-1), false, 'the last setTarget call on the wagon is false');
    assert.ok(w.tracked.some((a) => a?.close === releaseAll), 'releaseAll goes to ctx.track');
    // Something selected and targeted when a step begins: its stage lets go of both before the demo.
    const wagon = w.scene.tokens.find((t) => t.name === WAGON);
    w.aria.object.control();
    wagon.object.setTarget(true);
    let at = null;
    const look = { ...fakeHand().hand, pause: async () => { at ??= { controlled: globalThis.canvas.tokens.controlled.length, targets: w.game.user.targets.size }; } };
    await step('carriers', undefined).show(look, w.ctx);
    assert.deepEqual(at, { controlled: 0, targets: 0 });
  } finally { w.restore(); }
});

test('the tool step targets only the wagon, then lets the target go', async () => {
  const w = fakeWorld();
  try {
    const { targets } = withWagon(w);
    withTool();
    const tool = SETUPS()[2];
    const { hand, did } = fakeHand();
    await tool.show(hand, w.ctx);
    const i = did.findIndex(([n, sel]) => n === 'click' && sel === TOOL);
    assert.ok(i >= 0);
    assert.deepEqual(targets, [true, false]);
    assert.equal(w.game.user.targets.size, 0);
  } finally { w.restore(); }
});

test("Carriers and Carrier sounds first show the wagon's carrier kind on its Token configuration, unchanged, then close it", async () => {
  for (const row of ['carriers', 'carrierSounds']) {
    const w = fakeWorld();
    try {
      const { wagon } = withWagon(w);
      const { hand, did } = fakeHand();
      let pressedOpen = false;
      const press = hand.press;
      hand.press = async (...a) => { if (wagon()?.sheet.rendered) pressedOpen = true; return press(...a); };
      await step(row, undefined).show(hand, w.ctx);
      assert.ok(did.some(([n, s]) => n === 'click' && s === '[id="sheet-wagon"] nav [data-tab="appearance"]'), `${row}: its sheet opened`);
      assert.ok(pressedOpen, `${row}: pointed while it was open`);
      assert.ok(!did.some(([n, s]) => ['choose', 'click', 'tick'].includes(n) && typeof s === 'string' && s.startsWith('[id="sheet-wagon"]') && /carrier|submit/.test(s)), `${row}: nothing changed or saved`);
      assert.equal(wagon().sheet.rendered, false, `${row}: closed`);
    } finally { w.restore(); }
  }
});

test('no flag is written to a token outside the practice scene', async () => {
  const w = fakeWorld();
  try {
    withWagon(w);
    withTool();
    await runTwice(CARRIERS_STEPS, fakeHand().hand, w.ctx);
    assert.deepEqual(w.world, []);
    const flagged = w.scene.embedded.flatMap(([, updates]) => updates.map((u) => u._id));
    const ids = new Set(w.scene.tokens.map((t) => t.id));
    for (const id of flagged) assert.ok(ids.has(id), `a token update outside the practice scene: ${id}`);
  } finally { w.restore(); }
});

test('with the canvas on another scene nothing is selected, targeted or loaded', async () => {
  const w = fakeWorld();
  try {
    const { targets } = withWagon(w);
    withTool();
    // The GM's own scene is on the canvas: the practice tokens have no object there, and the HUD and the tool are left alone.
    await CARRIERS_STEPS[0].show(fakeHand().hand, w.ctx);
    globalThis.canvas.scene = { id: 'real', tokens: [] };
    for (const t of w.scene.tokens) { t.object.control = () => assert.fail(`${t.name} selected off the practice scene`); }
    const { hand, did } = fakeHand();
    targets.length = 0;
    await runTwice(CARRIERS_STEPS, hand, w.ctx);
    assert.ok(!did.some(([n, sel]) => n === 'click' && (sel === CARRY || sel === TOOL)), 'no HUD or tool click');
    assert.deepEqual(targets, [], 'the wagon is never targeted');
    assert.deepEqual(w.world, []);
  } finally { w.restore(); }
});

test('Stop mid ride: the tracked closer lets go of the selection and the target', async () => {
  const w = fakeWorld();
  try {
    withWagon(w);
    withTool();
    const tool = SETUPS()[2];
    // Cut at the first pause once the wagon is targeted (mid tool demo, riders aboard in a real world).
    let wake;
    const hand = { ...fakeHand().hand, pause: () => (w.game.user.targets.size ? new Promise((_, reject) => { wake = () => reject(new Interrupted()); }) : Promise.resolve()) };
    const run = tool.show(hand, w.ctx);
    while (!wake) await new Promise((r) => setTimeout(r, 0));
    w.aria.object.control();
    // Stop: the runner closes what was tracked while the step still sleeps.
    for (const t of w.tracked) if (t?.close === releaseAll) t.close();
    assert.equal(globalThis.canvas.tokens.controlled.length, 0);
    assert.equal(w.game.user.targets.size, 0);
    wake();
    await assert.rejects(run, Interrupted);
  } finally { w.restore(); }
});

test('a ride cut short whose step began again puts no setting back late', async () => {
  const w = fakeWorld({ values: { carrierSounds: true } });
  try {
    withWagon(w);
    const s = step('carrierSounds', undefined);
    let wake;
    // The first run is cut once carrier sounds are off, mid ride.
    const first = { ...fakeHand().hand, pause: () => (w.values.carrierSounds === false ? new Promise((_, reject) => { wake = () => reject(new Interrupted()); }) : Promise.resolve()) };
    const cut = s.show(first, w.ctx);
    while (!wake) await new Promise((r) => setTimeout(r, 0));
    await s.show(fakeHand().hand, w.ctx);
    const before = w.sets.length;
    wake();
    await assert.rejects(cut, Interrupted);
    assert.equal(w.sets.length, before, 'the stale run set nothing');
  } finally { w.restore(); }
});

test('the volume is heard at 0.3 and 2, each with a ride', async () => {
  const w = fakeWorld();
  try {
    const { wagon } = withWagon(w);
    await step('carriers', 'carrierVolume').show(fakeHand().hand, w.ctx);
    assert.ok(w.sets.some(([k, v]) => k === 'carrierVolume' && v === 0.3));
    assert.ok(w.sets.some(([k, v]) => k === 'carrierVolume' && v === 2));
    assert.deepEqual(wagon().updates.filter((u) => typeof u.x === 'number').map((u) => u.x), [1500, 1200], 'a three-square ride for each value, out and back');
  } finally { w.restore(); }
});

test('with Carriers off, the sound demos turn it on before loading', async () => {
  for (const [row, field] of [['carriers', 'carrierVolume'], ['carrierSounds', undefined]]) {
    const w = fakeWorld({ values: { carriers: false } });
    try {
      withWagon(w);
      const { hand, did } = fakeHand();
      await step(row, field).show(hand, w.ctx);
      const on = w.sets.findIndex(([k, v]) => k === 'carriers' && v === true);
      assert.ok(on >= 0, `${field ?? row} turns carriers on`);
      assert.ok(did.some(([n, sel]) => n === 'click' && sel === CARRY), `${field ?? row} loads through the HUD`);
    } finally { w.restore(); }
  }
});

test('with Carriers switched off, the hand presses nothing where the people button was', async () => {
  const w = fakeWorld({ values: { carriers: true } });
  try {
    withWagon(w);
    // The HUD draws the people button only while the switch is on; with it off, the next button takes its place.
    const was = globalThis.document.querySelector;
    globalThis.document.querySelector = (sel) => (sel === CARRY && w.values.carriers === false ? null : was(sel));
    const { hand, did } = fakeHand();
    const set = w.ctx.set;
    w.ctx.set = async (key, value) => { did.push(['set', key, value]); return set(key, value); };
    await step('carriers', undefined).show(hand, w.ctx);
    const off = did.findIndex(([n, k, v]) => n === 'set' && k === 'carriers' && v === false);
    const on = did.findIndex(([n, k, v], i) => i > off && n === 'set' && k === 'carriers' && v === true);
    assert.ok(off >= 0 && on > off, 'off, then on again');
    assert.deepEqual(did.slice(off + 1, on).filter(([n]) => n === 'press' || n === 'moveTo'), [], 'no move and no press while the button is gone');
    assert.ok(did.slice(on).some(([n]) => n === 'press'), 'pointed at once it is back');
  } finally { w.restore(); }
});

test('no explain-only steps', () => {
  assert.deepEqual(OPTIONS().filter((s) => s.explainOnly), []);
});

test('no say repeats a hint', () => {
  assertCaptions(CARRIERS_STEPS);
});
