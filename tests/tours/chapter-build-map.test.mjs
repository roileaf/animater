import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { BUILD_MAP_STEPS } from '../../scripts/tours/chapter-build-map.mjs';
import { MAP_PRESET_IDS } from '../../scripts/engines/mapbuild/map-presets.mjs';
import { setLivePlanView } from '../../scripts/shell/plan-view.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, fakeCanvas, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const TITLE = 'Build a map (Animater)';
const TOOL = '[data-tool="animaterBuildMap"]';
const ROOT = '[id="build-dialog"]';
const BUILD = `${ROOT} button[data-action="build"]`;
const CANCEL = `${ROOT} button[data-action="cancel"]`;
const CLEAR = `${ROOT} button[data-action="clear"]`;

// The fake world with what this chapter touches: a drawn canvas showing the practice scene (no level), the Animater
// controls with the Build a map button, and the dialog it opens (a DialogV2 found by its title: every selector under its
// root answers while it is open, and any of its buttons or close() puts it away). `dress` puts the dress fieldset on
// the dialog (a GM with pictures of their own). The GM's user flags are spied on.
function buildWorld({ values = {}, dress = false } = {}) {
  const w = fakeWorld({ values: { mapMaking: false, toolDecorate: false, ...values } });
  const canvas = Object.assign(globalThis.canvas, fakeCanvas(), { scene: w.scene, level: null });
  const deleted = [], updates = [], flagWrites = [], renders = [], clicks = [], closes = [];
  w.scene.lights = [];
  w.scene.deleteEmbeddedDocuments = async (type, ids) => {
    deleted.push([type, ids]);
    const key = { Region: 'regions', Wall: 'walls', AmbientLight: 'lights' }[type];
    if (key) w.scene[key] = w.scene[key].filter((d) => !ids.includes(d.id));
    return ids;
  };
  const sceneUpdate = w.scene.update;
  w.scene.update = async (change) => { updates.push(change); return sceneUpdate(change); };
  // A room-plan build (the storeys step) keeps its plan in scene flags.
  w.scene.setFlag = (scope, key, value) => w.scene.update({ [`flags.${scope}.${key}`]: value });
  w.scene.unsetFlag = (scope, key) => w.scene.update({ [`flags.${scope}.-=${key}`]: null });
  // What the builder reads from a scene's collections (`.contents`) on top of the fake world's arrays.
  for (const key of ['regions', 'walls', 'lights']) {
    let list = w.scene[key];
    const withContents = (l) => { if (!('contents' in l)) Object.defineProperty(l, 'contents', { get: () => [...l] }); return l; };
    Object.defineProperty(w.scene, key, { configurable: true, get: () => withContents(list), set: (v) => { list = v; } });
  }
  // One ground Level (Foundry v14), the floors the builder makes added to it, and the floors viewed in `viewed`.
  const levels = [{ id: 'ground', elevation: { bottom: 0, top: 10 }, flags: {} }];
  levels.get = (id) => levels.find((l) => l.id === id);
  Object.defineProperty(levels, 'contents', { get: () => [...levels] });
  w.scene.levels = levels;
  const viewed = [];
  w.scene.view = async ({ level }) => { viewed.push(level); };
  const updateEmbedded = w.scene.updateEmbeddedDocuments;
  w.scene.updateEmbeddedDocuments = async (type, changes) => {
    if (type !== 'Level') return updateEmbedded(type, changes);
    for (const { _id, ...c } of changes) { const l = levels.get(_id); for (const [k, v] of Object.entries(c)) if (k.startsWith('flags.animater.')) (l.flags.animater ??= {})[k.slice(15)] = v; }
    return changes;
  };
  const createEmbedded = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await createEmbedded(type, data);
    if (type === 'AmbientLight') w.scene.lights.push(...docs);
    if (type === 'Level') levels.push(...docs);
    return docs;
  };
  w.game.user.flags = { animater: { ownArt: dress ? [{ what: 'wall', url: 'mine.webp', name: 'Mine' }] : [] } };
  w.game.user.getFlag = (scope, key) => w.game.user.flags[scope]?.[key];
  w.game.user.setFlag = async (...args) => { flagWrites.push(args); };
  w.game.user.unsetFlag = async (...args) => { flagWrites.push(args); };
  const apps = globalThis.foundry.applications.instances;
  const dialog = { id: 'build-dialog', rendered: false, options: { window: { title: TITLE } }, async close() { closes.push('close'); dialog.rendered = false; apps.delete(dialog.id); } };
  const open = () => { dialog.rendered = true; apps.set(dialog.id, dialog); };
  const element = (sel) => ({
    click() {
      clicks.push(sel);
      if (sel === TOOL) open();
      if ([BUILD, CANCEL, CLEAR].includes(sel)) { dialog.rendered = false; apps.delete(dialog.id); }
    },
    scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {},
  });
  globalThis.document.querySelector = (sel) => {
    if (sel.includes('[name="dress-much"]')) return dress && dialog.rendered ? element(sel) : null;
    if (sel.startsWith(ROOT)) return dialog.rendered ? element(sel) : null;
    return element(sel);
  };
  const { hand, did } = fakeHand();
  hand.click = async (sel) => { did.push(['click', sel]); const el = globalThis.document.querySelector(sel); if (!el) throw new Error(`no ${sel}`); el.click(); };
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'ui');
  Object.defineProperty(globalThis, 'ui', { value: { controls: { render: async (o) => { renders.push(o); } }, notifications: { info() {}, warn() {}, error() {} } }, configurable: true, writable: true });
  const restore = () => { if (saved) Object.defineProperty(globalThis, 'ui', saved); else delete globalThis.ui; w.restore(); };
  return { ...w, canvas, viewed, levels, dialog, deleted, updates, flagWrites, renders, clicks, closes, hand, did, restore };
}
const pressed = (w, sel) => w.did.some(([n, s]) => n === 'click' && s === sel);

test('build map claims panel.buildMap and is show then setup', () => {
  const chapter = chapterById('build-map');
  assert.equal(chapter.steps, BUILD_MAP_STEPS);
  assert.deepEqual([...chapter.claims.surfaces], ['panel.buildMap']);
  const kinds = BUILD_MAP_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.ok(kinds.slice(1).every((k) => k === 'setup'), 'no option step: the chapter claims no row');
  assert.equal(BUILD_MAP_STEPS.length, 9);
  for (const s of BUILD_MAP_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(BUILD_MAP_STEPS) && BUILD_MAP_STEPS.every(Object.isFrozen));
  assertCaptions(BUILD_MAP_STEPS);
});

test('its steps run twice and every build lands on the practice scene', async () => {
  const w = buildWorld();
  try {
    await runTwice(BUILD_MAP_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    assert.deepEqual(w.flagWrites, [], "the GM's user flags are never written");
    assert.ok(w.made.length > 0, 'maps were built');
    assert.ok(w.made.every(([type]) => ['Region', 'Wall', 'AmbientLight', 'Level', 'Tile'].includes(type)), 'only map pieces, floors and stairs');
    assert.ok(w.made.some(([type]) => type === 'Level'), 'the storeys step made its floors on the practice scene');
    const storeyOf = (id) => w.levels.get(id)?.flags?.animater?.storey;
    assert.ok(w.viewed.some((id) => storeyOf(id) === 1) && w.viewed.some((id) => storeyOf(id) === -1), 'upstairs and the cellar were shown');
    assert.equal(storeyOf(w.viewed.at(-1)), 0, 'the ground viewed again at the end');;
    assert.ok(w.scene.regions.length > 0 && w.scene.regions.every((r) => r.flags?.animater?.built === true), 'every region went to the practice scene');
    assert.ok(w.updates.some((u) => u['flags.animater.builtMap']), 'the practice scene remembers what was built');
    // Every preset was built (each with seed 77).
    const presets = new Set(w.updates.map((u) => u['flags.animater.builtMap']?.preset).filter(Boolean));
    for (const id of MAP_PRESET_IDS) assert.ok(presets.has(id), id);
    assert.ok(w.tracked.includes(w.dialog), 'ctx.track received the dialog');
    assert.ok(w.sets.some(([k, v]) => k === 'mapMaking' && v === true), 'map making turned on through ctx.set');
    assert.ok(w.sets.some(([k, v]) => k === 'toolDecorate' && v === true), 'the hidden button shown through ctx.set');
    assert.ok(w.renders.length >= 1, 'the controls drawn again for it');
    // The dialog's choices, its Build (no dress form), its Clear, and Close.
    assert.ok(w.did.some(([n, s, v]) => n === 'choose' && s === `${ROOT} select[name="preset"]` && v === 'inn'));
    assert.ok(w.did.some(([n, s, v]) => n === 'choose' && s === `${ROOT} select[name="trees"]` && v === 'thick'));
    assert.ok(w.did.some(([n, s, v]) => n === 'type' && s === `${ROOT} input[name="seed"]` && v === '1234'));
    assert.ok(pressed(w, BUILD), 'Build pressed with no dress form');
    assert.ok(pressed(w, CLEAR), 'Clear pressed');
    assert.ok(pressed(w, CANCEL), 'Close pressed on the dress step');
    assert.equal(w.dialog.rendered, false, 'no dialog left open');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('with a dress form on the dialog it never presses Build', async () => {
  const w = buildWorld({ dress: true });
  try {
    await runTwice(BUILD_MAP_STEPS, w.hand, w.ctx);
    assert.ok(!pressed(w, BUILD), 'Build is never pressed');
    assert.ok(!w.clicks.includes(BUILD), 'nor through a closer');
    assert.deepEqual(w.flagWrites, [], 'no buildDress (nor any user flag) written');
    // The inn was built by the chapter's own builder, on the practice scene.
    assert.ok(w.updates.some((u) => u['flags.animater.builtMap']?.preset === 'inn' && u['flags.animater.builtMap']?.seed === 1234 && u['flags.animater.builtMap']?.trees === 'thick'));
    assert.ok(w.made.length > 0);
    // The dress fieldset pointed at.
    assert.ok(w.did.some(([n, s]) => n === 'press' || (n === 'moveTo' && s)), 'pointed at');
  } finally { w.restore(); }
});

test('Stop with the dialog open leaves nothing that can act on the scene', async () => {
  const w = buildWorld();
  try {
    // The closer is with the runner before the button is pressed.
    const click = w.hand.click;
    w.hand.click = async (sel) => { if (sel === TOOL) assert.ok(w.tracked.some((t) => typeof t?.close === 'function' && t !== w.dialog), 'a closer tracked first'); return click(sel); };
    // Stop while the dialog is open: the setup step is cut while the hand types the seed into it.
    w.hand.type = async () => { assert.equal(w.dialog.rendered, true); throw new Error('stopped'); };
    await assert.rejects(BUILD_MAP_STEPS[1].show(w.hand, w.ctx), /stopped/);
    assert.equal(w.dialog.rendered, false, "the step's finally closed it");
    assert.ok(!pressed(w, BUILD), 'Build was not pressed');
    // A dialog still open when the runner stops (the step's own close skipped as stale): every tracked closer shuts it.
    w.dialog.rendered = true;
    globalThis.foundry.applications.instances.set(w.dialog.id, w.dialog);
    for (const t of w.tracked) await t.close?.();
    assert.equal(w.dialog.rendered, false);
    assert.equal(w.tracked.filter((t) => t !== w.dialog).length, 1, 'one closer per play');
    assert.ok(!w.clicks.includes(BUILD) && !w.clicks.includes(CLEAR), 'closing never builds nor clears');
  } finally { w.restore(); }
});

test('a GM with their own Build a map window open: never pressed over, never closed', async () => {
  const w = buildWorld();
  try {
    w.dialog.rendered = true;
    globalThis.foundry.applications.instances.set(w.dialog.id, w.dialog);
    await BUILD_MAP_STEPS[1].show(w.hand, w.ctx);
    assert.ok(!pressed(w, TOOL), 'the button is not pressed');
    assert.ok(!pressed(w, BUILD));
    assert.deepEqual(w.closes, [], 'their window stays');
    assert.ok(w.updates.some((u) => u['flags.animater.builtMap']?.preset === 'inn'), 'the inn built by the chapter on the practice scene');
  } finally { w.restore(); }
});

test('nothing is built when the canvas shows another scene', async () => {
  const w = buildWorld();
  try {
    w.canvas.scene = { id: 'the-gms-own', update: async () => { throw new Error("the GM's scene is never written"); }, createEmbeddedDocuments: async () => { throw new Error("the GM's scene is never written"); } };
    for (const s of BUILD_MAP_STEPS) {
      const from = w.did.length;
      await s.show(w.hand, w.ctx);
      assert.ok(w.did.slice(from).some(([n, ms]) => n === 'pause' && ms >= 2000), 'the caption still gets its moment');
    }
    assert.deepEqual(w.made, []);
    assert.deepEqual(w.deleted, []);
    assert.deepEqual(w.updates, []);
    assert.ok(!pressed(w, TOOL), 'the button is never pressed');
    assert.equal(w.tracked.length, 0);
  } finally { w.restore(); }
});

// Seen live: the dialog opened in the middle of the screen, over the village it builds.
test("the dialog is moved aside to the screen's right as it opens, and the show starts on an empty field", async () => {
  const w = buildWorld();
  const placed = [];
  w.dialog.setPosition = (p) => { placed.push(p); };
  w.dialog.position = { width: 480 };
  try {
    await BUILD_MAP_STEPS[1].show(w.hand, w.ctx);
    assert.ok(placed.length >= 1, "placed once it came");
    assert.equal(placed[0].left, 1600 - 480 - 20);
    assert.equal(placed[0].top, 60);
    // A village built by a first show: the show again clears it first, so the village is seen coming.
    await BUILD_MAP_STEPS[0].show(w.hand, w.ctx);
    const before = w.deleted.length;
    await BUILD_MAP_STEPS[0].show(w.hand, w.ctx);
    assert.ok(w.deleted.length > before, "the earlier map cleared before the village is built");
  } finally { w.restore(); }
});

// The Plan view steps (piles, then groups): a fake view put up by its button, its acts recorded.
const PLAN_TOOL = '[data-tool="animaterPlanView"]';
function fakePlanView(w, { gmsOwn = false } = {}) {
  const calls = [];
  const plan = { ox: 0, oy: 0, grid: 100, rooms: [{ id: 'r1', x: 2, y: 2, w: 5, h: 4, items: [] }, { id: 'r2', x: 9, y: 2, w: 2, h: 2, items: [] }] };
  let open = gmsOwn, mode = 'plan', n = 0;
  const room = (id) => plan.rooms.find((r) => r.id === id);
  const view = {
    act: {
      select: (...a) => calls.push(['select', ...a]),
      addItem: (it) => { calls.push(['addItem', it.what]); room('r1').items.push({ id: `i${++n}`, what: it.what, fx: 0.5, fy: 0.5 }); },
      oneOnTop: () => { calls.push(['oneOnTop']); const top = room('r1').items.filter((x) => x.what === 'crate').at(-1); room('r1').items.push({ ...top, id: `i${++n}`, lift: (top.lift ?? 0) + 1 }); },
      dropOn: (...a) => calls.push(['dropOn', ...a]),
    },
    plan: () => plan, sel: () => null, mode: () => mode, busy: () => false, open: () => open,
    close: () => { calls.push(['close']); open = false; },
    roomAt: () => ({ x: 400, y: 300 }), itemAt: () => ({ x: 420, y: 320 }),
  };
  setLivePlanView(view);
  const query = globalThis.document.querySelector;
  globalThis.document.querySelector = (sel) => {
    if (sel === '#an-plan-view' || sel.startsWith('#an-plan-view ')) {
      if (!open) return null;
      const el = query(sel);
      return { ...el, click() { calls.push(['press', sel]); if (sel.includes('ontop')) view.act.oneOnTop(); if (sel.includes('painted')) mode = 'painted'; } };
    }
    const el = query(sel);
    return sel === PLAN_TOOL ? { ...el, click() { open = true; } } : el;
  };
  return { view, calls, plan };
}
const PILES = BUILD_MAP_STEPS.findIndex((s) => s.say.includes('+ One on top'));

test('the piles step piles crates with + One on top and drops a barrel on them, then closes the Plan view', async () => {
  const w = buildWorld();
  const f = fakePlanView(w);
  try {
    await BUILD_MAP_STEPS[PILES].show(w.hand, w.ctx);
    assert.ok(pressed(w, PLAN_TOOL), 'opened from its button');
    assert.equal(f.calls.filter(([n]) => n === 'oneOnTop').length, 2, 'two on top');
    assert.ok(f.calls.some(([n]) => n === 'press'), 'the panel button pressed by the hand');
    const drop = f.calls.find(([n]) => n === 'dropOn');
    assert.ok(drop && drop[1] === 'r1', 'a barrel dropped on the pile in the biggest room');
    assert.deepEqual(f.calls.at(-1), ['close'], 'closed at the end');
    assert.ok(w.tracked.some((t) => typeof t?.close === 'function'), 'a closer with the runner');
  } finally { setLivePlanView(null); w.restore(); }
});

test('the groups step picks the pile and sacks, groups, turns and paints', async () => {
  const w = buildWorld();
  const f = fakePlanView(w);
  try {
    await BUILD_MAP_STEPS[PILES + 1].show(w.hand, w.ctx);
    const more = f.calls.filter(([n, , , o]) => n === 'select' && o?.more);
    assert.ok(more.length >= 2, 'several picked with Shift');
    const presses = f.calls.filter(([n]) => n === 'press').map(([, s]) => s);
    assert.ok(presses.some((s) => s.includes('"group"')) && presses.some((s) => s.includes('"turn"')) && presses.some((s) => s.includes('painted')));
    assert.deepEqual(f.calls.at(-1), ['close']);
  } finally { setLivePlanView(null); w.restore(); }
});

test("a GM with their own Plan view open: the button is not pressed and theirs stays", async () => {
  const w = buildWorld();
  const f = fakePlanView(w, { gmsOwn: true });
  try {
    await BUILD_MAP_STEPS[PILES].show(w.hand, w.ctx);
    assert.ok(!pressed(w, PLAN_TOOL));
    assert.ok(!f.calls.some(([n]) => n === 'close' || n === 'addItem'));
  } finally { setLivePlanView(null); w.restore(); }
});
