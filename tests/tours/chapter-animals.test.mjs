import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { ANIMALS_STEPS, LOCAL } from '../../scripts/tours/chapter-animals.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { PRACTICE_ROOM } from '../../scripts/tours/tour-kit.mjs';
import { fakeWorld } from '../helpers/tour-world.mjs';
import { fakeHand, fakeCanvas, expectedOptions, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
const ROWS = SETTINGS_TABS.flatMap((t) => t.rows);
const OPTIONS = () => ANIMALS_STEPS.filter((s) => s.kind === 'option');
const PANEL = '#animater-animals', HUD = '#animater-animal-hud', REGION_PANEL = '.an-region-panel';
const ANIMALS_TOOL = '[data-tool="animaterAnimals"]';

// The fake world with what this chapter touches: a drawn canvas showing the practice scene whose view answers the
// animal aim (a left press while placing puts an animal down) and the animal HUD (a right press and release opens it,
// a left press closes it or answers its pick), the Animater controls with the Animals button whose panel is an app by
// its id, a sheet on the scene and on every region and wall made (every selector inside an open sheet answers; a region
// sheet's Animater button opens the region panel), and Animater's debug api recording each call (immersionDemo hands
// back an undo that counts). The GM's user flags are spied on.
function lifeWorld({ hudComes = true, missOpensPanel = false } = {}) {
  const w = fakeWorld({ values: { toolAnimals: false, wildlifeLocal: false, verminLocal: false, townLifeLocal: false } });
  const calls = [], flagWrites = [], sceneUpdates = [], undos = [], contextMenus = [];
  const canvas = Object.assign(globalThis.canvas, fakeCanvas(), { scene: w.scene });
  canvas.dimensions.size = 100;
  // The camera: the view's middle is the stage's pivot, moved by each pan.
  canvas.stage = { pivot: { x: 0, y: 0 } };
  canvas.animatePan = async (to) => { canvas.stage.pivot = { x: to.x, y: to.y }; };
  const apps = globalThis.foundry.applications.instances;
  const state = { aim: false, placed: 0, hud: false, pick: null, orders: [], regionPanel: false, panelPresses: [] };
  const view = canvas.app.view, dispatch = view.dispatchEvent.bind(view);
  view.dispatchEvent = (e) => {
    if (canvas.scene?.id !== 'practice') throw new Error("a press on the GM's own scene");
    if (e.type === 'pointerdown') {
      if (state.aim) { if (e.button === 0) state.placed++; else state.aim = false; }
      else if (state.pick) { if (e.button === 0) { state.orders.push([state.pick, e.clientX, e.clientY]); state.pick = null; state.hud = false; } else state.pick = null; }
      else if (e.button === 0 && state.hud) state.hud = false;
      else if (e.button === 2) state.armed = true;
    }
    if (e.type === 'pointerup' && e.button === 2 && state.armed) { state.armed = false; if (hudComes && (state.hudLimit === undefined || state.hudLimit-- > 0)) { state.hud = true; if (state.hudNames) state.hudName = state.hudNames.shift(); } else if (missOpensPanel) state.regionPanel = true; }
    if (e.type === 'pointerdown' && e.button === 2) state.rightAt = [...(state.rightAt ?? []), { x: e.clientX, y: e.clientY }];
    return dispatch(e);
  };
  w.game.user.flags = { animater: { prefabs: [{ name: 'Inn' }], ownArt: [{ url: 'mine.webp' }] } };
  w.game.user.setFlag = async (...a) => { flagWrites.push(a); };
  w.game.user.unsetFlag = async (...a) => { flagWrites.push(a); };
  w.game.modules.get('animater').api.debug = {
    verminHere: (count) => { calls.push(['verminHere', count, canvas.scene?.id]); return count; },
    wildlife: {
      voice: (kind, at) => { calls.push(['voice', kind, at, { pivot: { ...canvas.stage.pivot }, selected: canvas.tokens.controlled.length }, canvas.scene?.id]); },
      noise: (x, y, radius) => { calls.push(['noise', x, y, radius, canvas.scene?.id]); },
    },
    immersionDemo: (id) => { calls.push(['immersionDemo', id, canvas.scene?.id]); const undo = { id, n: 0 }; undos.push(undo); return { note: id, undo: () => { undo.n++; } }; },
  };
  const update = w.scene.update;
  w.scene.update = async (change) => { sceneUpdates.push(structuredClone(change)); return update.call(w.scene, change); };
  const sheets = [];
  const sheetOf = (id) => { const s = { id, rendered: false, async render() { s.rendered = true; return s; }, async close() { s.rendered = false; } }; sheets.push(s); return s; };
  w.scene.sheet = sheetOf('SceneConfig-practice');
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    for (const d of docs) { d.sheet = sheetOf(`${type}Config-${d.id}`); d.object = { document: d }; }
    return docs;
  };
  const deleted = [];
  w.scene.deleteEmbeddedDocuments = async (type, ids) => {
    deleted.push([type, [...ids]]);
    if (type === 'Region') w.scene.regions = w.scene.regions.filter((d) => !ids.includes(d.id));
    if (type === 'Wall') w.scene.walls = w.scene.walls.filter((d) => !ids.includes(d.id));
    return ids;
  };
  // The Animals panel: opened by its button, an app by its id; its close ends the aim, as the real one's does.
  const panel = { id: 'animater-animals', rendered: false, async close() { panel.rendered = false; state.aim = false; apps.delete(panel.id); } };
  const element = (sel) => ({
    value: '', checked: false, dataset: {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null,
    click() { if (sel === `${REGION_PANEL} .an-rp-close[aria-label="Close"]`) state.regionPanel = false; },
    dispatchEvent(e) { contextMenus.push([sel, e.type]); return true; },
  });
  globalThis.document.querySelector = (sel) => {
    if (sel === '[data-control="animater"]' || sel === ANIMALS_TOOL) return element(sel);
    if (sel.startsWith(PANEL)) return panel.rendered ? element(sel) : null;
    if (sel.startsWith(HUD)) {
      if (!state.hud) return null;
      if (sel.includes('.an-ahud-pick')) return state.pick ? element(sel) : null;
      // Whose HUD it is: the deer's unless the test says which animal answered this right press.
      if (sel.includes('.an-ahud-name')) return { ...element(sel), textContent: state.hudName ?? 'Deer' };
      // A wild animal has no order to let go of, nor is it placed: no Let it go, no Remove.
      if (/data-ahud="(release|remove)"/.test(sel) && !/deer/i.test(state.hudName ?? 'Deer')) return null;
      return element(sel);
    }
    if (sel.startsWith(REGION_PANEL)) return state.regionPanel ? element(sel) : null;
    const sheet = sheets.find((s) => sel.startsWith(`[id="${s.id}"]`));
    if (sheet) return sheet.rendered ? element(sel) : null;
    return null;
  };
  globalThis.document.querySelectorAll = () => [];
  const { hand, did } = fakeHand();
  hand.click = async (sel) => {
    did.push(['click', sel, canvas.scene?.id]);
    if (sel === ANIMALS_TOOL) { panel.rendered = true; apps.set(panel.id, panel); }
    if (sel.startsWith(PANEL)) state.panelPresses.push(sel);
    if (sel === `${PANEL} [data-action="placeAnimal"][data-kind="deer"]`) state.aim = !state.aim;
    if (sel.endsWith('[data-animater-open-panel]')) state.regionPanel = true;
    if (sel.startsWith(HUD)) {
      const action = /data-ahud="(\w+)"/.exec(sel)?.[1];
      if (action === 'go' || action === 'follow' || action === 'circle') state.pick = action;
      if (action === 'release' || action === 'remove') { state.orders.push([action]); state.hud = false; }
    }
  };
  const tagged = (tag) => [...w.scene.regions, ...w.scene.walls].filter((d) => d.flags?.animater?.tourPiece === tag);
  return { ...w, canvas, calls, flagWrites, sceneUpdates, undos, contextMenus, state, panel, sheets, hand, did, tagged, deleted };
}
// A region's rectangle in squares: [col0, row0, col1, row1], its far edges exclusive.
const squares = (region) => { const s = region.shapes[0]; return [(s.x - 300) / 100, (s.y - 200) / 100, (s.x - 300 + s.width) / 100, (s.y - 200 + s.height) / 100]; };
const overlaps = ([a0, b0, a1, b1], [c0, d0, c1, d1]) => a0 < c1 && c0 < a1 && b0 < d1 && d0 < b1;

test('animals claims its rows, tool, section and surfaces, and covers every row in order', () => {
  const chapter = chapterById('animals');
  assert.equal(chapter.steps, ANIMALS_STEPS);
  assert.deepEqual([...chapter.claims.rows], ['vermin', 'verminSounds', 'doorBurst', 'wildlifeLocal', 'wildlifeSounds', 'firefliesLocal', 'dawnChorusLocal', 'carrionLocal', 'giantsScare', 'townLife', 'tavernMurmur']);
  assert.deepEqual([...chapter.claims.tools], ['toolAnimals']);
  assert.deepEqual([...chapter.claims.regionSections], ['animals']);
  assert.ok(chapter.claims.surfaces.includes('wall.burst'), 'the door burst is this chapter\'s');
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows));
  assert.deepEqual(ANIMALS_STEPS.map((s) => s.kind), ['show', ...Array(6).fill('setup'), ...Array(11).fill('option')]);
  assert.ok(Object.isFrozen(ANIMALS_STEPS) && ANIMALS_STEPS.every(Object.isFrozen));
  assertCaptions(ANIMALS_STEPS);
});

test('LOCAL matches each row\'s screen switch in SETTINGS_TABS', () => {
  for (const key of chapterById('animals').claims.rows) {
    const row = ROWS.find((r) => rowKey(r) === key);
    assert.equal(LOCAL[key], row.local !== key ? row.local : undefined, key);
  }
  assert.ok(Object.isFrozen(LOCAL));
});

test('its steps run twice writing only through ctx and the practice scene', async () => {
  const w = lifeWorld();
  try {
    const steps = chapterSteps(chapterById('animals'), new Map(), w.ctx);
    assert.equal(steps.length, 18);
    for (const step of steps) for (let i = 0; i < 2; i++) await step.show(w.hand);
    assert.deepEqual(w.world, [], 'no real document is written');
    assert.deepEqual(w.flagWrites, [], "the GM's user flags are never written");
    const set = new Set(w.sets.map(([k]) => k));
    for (const step of OPTIONS()) assert.ok(set.has(step.row), `${step.row} set through ctx.set`);
    assert.ok(w.sets.some(([k, v]) => k === 'wildlifeLocal' && v === true), 'animals turned on for this screen');
    assert.ok(w.sets.some(([k, v]) => k === 'toolAnimals' && v === true), 'the Animals button shown');
    // The immersion demos: aftermath, town and tavern, each undone.
    const shown = w.calls.filter(([n]) => n === 'immersionDemo').map(([, id]) => id);
    for (const id of ['aftermath', 'town', 'tavern']) assert.ok(shown.includes(id), `${id} shown`);
    assert.ok(w.undos.length && w.undos.every((u) => u.n >= 1), 'every immersion demo undone');
    // Debug calls only on the practice scene; the voices are the engine's own kinds.
    assert.ok(w.calls.every((c) => c.at(-1) === 'practice'));
    assert.ok(w.calls.some(([n, k]) => n === 'verminHere' && k === 10));
    const voices = new Set(w.calls.filter(([n]) => n === 'voice').map(([, k]) => k));
    assert.deepEqual([...voices].sort(), ['duckQuack', 'hawkCry']);
    assert.ok(w.calls.some(([n, , , r]) => n === 'noise' && r === 300), 'a noise scares them on the on pass');
    // The Animals panel: pressed open, handed to the runner, and closed.
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === ANIMALS_TOOL));
    assert.ok(w.tracked.some((c) => c === w.panel) || w.tracked.some((c) => c && !c.id && typeof c.close === 'function'), 'the panel is with the runner');
    assert.equal(w.panel.rendered, false, 'and closed');
    assert.equal(w.state.aim, false, 'no animal left being placed');
    assert.ok(w.state.placed >= 2, 'deer put down by hand');
    for (const p of ['[data-action="setLife"][data-value="on"]', '[data-action="presetAnimals"][data-value="many"]', '[data-action="removeAnimal"][data-kind="deer"]', '[data-action="reshuffleAnimals"]']) {
      assert.ok(w.state.panelPresses.includes(`${PANEL} ${p}`), `pressed ${p}`);
    }
    // The animal HUD: opened by a right press, gone at the end.
    assert.ok(w.state.orders.some(([o]) => o === 'go'), 'sent somewhere');
    assert.equal(w.state.hud, false, 'the HUD is closed');
    // The region panel's animals.
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === `${REGION_PANEL} [data-animal="rabbits"]`));
    assert.ok(w.contextMenus.some(([s, t]) => s === `${REGION_PANEL} [data-animal="rabbits"]` && t === 'contextmenu'), 'one taken away by a right-click');
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === `${REGION_PANEL} [data-keep-out="deer"]`));
    assert.equal(w.state.regionPanel, false, 'the region panel is closed');
    // The pieces, each once, clear of the tokens, the room, the fire chapter's pond and the ground marks pieces.
    const [pond, meadow] = [w.tagged('animal-pond'), w.tagged('animal-meadow')];
    assert.equal(pond.length, 1);
    assert.equal(meadow.length, 1);
    assert.equal(pond[0].flags.animater.floor, 'water');
    assert.equal(meadow[0].flags.animater.floor, 'grass');
    const room = [PRACTICE_ROOM.left, PRACTICE_ROOM.top, PRACTICE_ROOM.right, PRACTICE_ROOM.bottom];
    for (const region of [pond[0], meadow[0]]) {
      const box = squares(region), name = region.flags.animater.tourPiece;
      assert.ok(!overlaps(box, [10, 4, 15, 9]) && !overlaps(box, [5, 4, 10, 9]), `${name} two squares clear of the tokens`);
      assert.ok(!overlaps(box, room), `${name} clear of the practice room`);
      assert.ok(!overlaps(box, [2, 11, 9, 17]) && !overlaps(box, [14, 11, 23, 17]), `${name} clear of the fire chapter's pond and field`);
      assert.ok(!overlaps(box, [6, 0, 24, 2]) && !overlaps(box, [24, 0, 30, 4]) && !overlaps(box, [9, 12, 13, 16]), `${name} clear of the ground marks pieces`);
    }
    // The scene's own life, as the stage leaves it; Brute back to his size and square; the door sends nothing.
    assert.equal(w.scene.flags.animater.outdoorLife, 'on');
    assert.equal(w.scene.flags.animater.floor, 'grass');
    assert.ok(w.sceneUpdates.some((u) => u['flags.animater.underground'] === true), 'underground for the vermin');
    assert.ok(!w.scene.flags.animater.underground, 'and above ground again');
    assert.ok(w.brute.updates.some((u) => u.width === 3 && u.height === 3), 'Brute grows huge');
    assert.deepEqual([w.brute.width, w.brute.height, w.brute.x, w.brute.y], [1, 1, 1500, 800], 'and is put back');
    assert.deepEqual([w.aria.x, w.aria.y], [1000, 800]);
    const [door] = w.tagged('door');
    assert.ok(door, 'the room\'s door');
    assert.ok(!door.flags.animater.doorBurst, 'its burst taken off again');
    assert.equal(door.ds ?? 0, 0, 'and shut');
    assertNoForbidden(w.did);
  } finally { w.restore(); }
});

test('the door sends bats only through the practice wall, opened off and on', async () => {
  const w = lifeWorld();
  try {
    const step = ANIMALS_STEPS.find((s) => s.row === 'doorBurst');
    const opens = [];
    const make = w.scene.createEmbeddedDocuments;
    w.scene.createEmbeddedDocuments = async (type, data) => {
      const docs = await make.call(w.scene, type, data);
      for (const d of docs) { const up = d.update.bind(d); d.update = async (c) => { if (c.ds !== undefined) opens.push([c.ds, w.values.doorBurst, d.flags.animater.doorBurst]); return up(c); }; }
      return docs;
    };
    await step.show(w.hand, w.ctx);
    assert.deepEqual(opens.filter(([ds]) => ds === 1).map(([, on, kind]) => [on, kind]), [[false, 'bats'], [true, 'bats']]);
    const [door] = w.tagged('door');
    assert.ok(!door.flags.animater.doorBurst, 'nothing left to burst');
  } finally { w.restore(); }
});

test('the room is a closed painted building with its roof, made for its steps and taken off the field by the others', async () => {
  const w = lifeWorld();
  try {
    const door = ANIMALS_STEPS.find((s) => s.row === 'doorBurst'), wild = ANIMALS_STEPS.find((s) => s.row === 'wildlifeLocal');
    const roofs = () => (w.scene.flags.animater?.roofs ?? []).filter((r) => r.id === 'tour-room');
    const roomRegions = () => w.scene.regions.filter((r) => ['room-floor', 'room-roof'].includes(r.flags?.animater?.tourPiece));
    await door.show(w.hand, w.ctx);
    assert.ok(w.scene.walls.length >= 6 && w.scene.walls.every((d) => d.flags.animater.material === 'timber'), 'painted timber walls');
    assert.equal(roofs().length, 1, 'its painted roof');
    assert.ok(roomRegions().some((r) => r.behaviors?.some((b) => b.type === 'suppressWeather')), 'its roof region');
    await wild.show(w.hand, w.ctx);
    assert.deepEqual([w.scene.walls.length, roomRegions().length, roofs().length], [0, 0, 0], 'a field step plays on the open field');
    assert.ok(w.tagged('animal-pond').length && w.tagged('animal-meadow').length, 'the chapter\'s own pieces stay');
    await door.show(w.hand, w.ctx);
    await door.show(w.hand, w.ctx);
    assert.equal(roofs().length, 1, 'made again once, never stacked');
    assert.equal(w.tagged('door').length, 1);
  } finally { w.restore(); }
});

test('the rats and bats run with Aria stood inside the room and held, so its roof is out of the way', async () => {
  for (const row of ['vermin', 'verminSounds']) {
    const w = lifeWorld();
    try {
      const debug = w.game.modules.get('animater').api.debug, own = debug.verminHere, seen = [];
      debug.verminHere = (n) => { seen.push([w.aria.object.controlled, w.aria.x, w.aria.y]); return own(n); };
      await ANIMALS_STEPS.find((s) => s.row === row).show(w.hand, w.ctx);
      assert.deepEqual(seen, [[true, 2300, 800]], `${row}: Aria held on the room's middle square`);
      await ANIMALS_STEPS.find((s) => s.row === 'wildlifeLocal').show(w.hand, w.ctx);
      assert.deepEqual([w.aria.object.controlled, w.aria.x, w.aria.y], [false, 1000, 800], `${row}: let go and back on her square`);
    } finally { w.restore(); }
  }
});

test('bodies draw flies on a body: Brute lies Defeated in the middle of the view while the demo plays, and is up again after', async () => {
  const w = lifeWorld();
  try {
    const seen = [];
    w.game.modules.get('animater').api.debug.immersionDemo = (id) => {
      const actor = w.brute.actor;
      seen.push({ id, dead: !!actor?.statuses?.has('dead'), pivot: { ...w.canvas.stage.pivot } });
      return { undo: () => {} };
    };
    await ANIMALS_STEPS.find((s) => s.row === 'carrionLocal').show(w.hand, w.ctx);
    assert.equal(seen.length, 1);
    assert.ok(seen[0].dead, 'Brute marked Defeated');
    const c = { x: w.brute.x + 50, y: w.brute.y + 50 };
    assert.ok(Math.hypot(seen[0].pivot.x - c.x, seen[0].pivot.y - c.y) <= 100, 'the view\'s middle on him');
    await ANIMALS_STEPS.find((s) => s.row === 'wildlifeLocal').show(w.hand, w.ctx);
    assert.equal(w.brute.actor.statuses.has('dead'), false, 'the next stage puts him back on his feet');
  } finally { w.restore(); }
});

test('carrion, town life and tavern murmur show their demo only with the switch on', async () => {
  const w = lifeWorld();
  try {
    for (const [row, id] of [['carrionLocal', 'aftermath'], ['townLife', 'town'], ['tavernMurmur', 'tavern']]) {
      const values = [];
      w.game.modules.get('animater').api.debug.immersionDemo = (which) => { values.push([which, w.values[row]]); return { undo: () => {} }; };
      await ANIMALS_STEPS.find((s) => s.row === row).show(w.hand, w.ctx);
      assert.deepEqual(values, [[id, true]], `${row}: the demo with the switch on only`);
    }
  } finally { w.restore(); }
});

test('Stop while a deer is being placed closes the panel, which ends the aim', async () => {
  const w = lifeWorld();
  try {
    const setup = ANIMALS_STEPS.filter((s) => s.kind === 'setup')[0];
    // Cut short once the aim is armed: the next pause after it throws, as Stop does.
    const pause = w.hand.pause;
    w.hand.pause = async (...a) => { if (w.state.aim) throw new Error('stopped'); return pause(...a); };
    await assert.rejects(setup.show(w.hand, w.ctx));
    for (const c of w.tracked) await c?.close?.();
    assert.equal(w.panel.rendered, false, 'the panel closed with the tour');
    assert.equal(w.state.aim, false, 'no aim left on the map');
  } finally { w.restore(); }
});

test('Stop while the animal HUD asks for a spot ends the pick and closes the HUD', async () => {
  const w = lifeWorld();
  try {
    const hudStep = ANIMALS_STEPS.filter((s) => s.kind === 'setup')[2];
    const pause = w.hand.pause;
    w.hand.pause = async (...a) => { if (w.state.pick) throw new Error('stopped'); return pause(...a); };
    await assert.rejects(hudStep.show(w.hand, w.ctx));
    w.state.hud = true; w.state.pick = 'go';
    for (const c of w.tracked) await c?.close?.();
    assert.equal(w.state.pick, null, 'no pick left');
    assert.equal(w.state.hud, false, 'no HUD left');
    assert.deepEqual(w.state.orders.filter(([o]) => o === 'go'), [], 'no animal sent anywhere by the closer');
  } finally { w.restore(); }
});

test('looking for the animal that follows Aria, no right press lands on a token (that would be Foundry\'s token HUD)', async () => {
  const w = lifeWorld();
  try {
    // The tokens as the engine's tokenUnder sees them: their boxes where their documents stand (read at press time).
    const box = (d) => ({ visible: true, get x() { return d.x; }, get y() { return d.y; }, w: 100 * (d.width ?? 1), h: 100 * (d.height ?? 1) });
    globalThis.canvas.tokens.placeables = [box(w.aria), box(w.brute)];
    // The deer's HUD and the Go spot's come; round Aria nothing answers, so the whole search is pressed.
    w.state.hudLimit = 2;
    await ANIMALS_STEPS.filter((s) => s.kind === 'setup')[2].show(w.hand, w.ctx);
    const presses = w.state.rightAt ?? [];
    assert.ok(presses.length > 4, 'the search round Aria was pressed');
    const on = presses.filter((p) => globalThis.canvas.tokens.placeables.some((t) => p.x >= t.x && p.y >= t.y && p.x <= t.x + t.w && p.y <= t.y + t.h));
    assert.deepEqual(on, [], 'no right press on a token');
  } finally { w.restore(); }
});

test('round Aria, a wild animal\'s HUD is put away unordered and the deer\'s is the one let go', async () => {
  const w = lifeWorld();
  try {
    // The deer, the deer at the Go spot, then a rabbit wandering by Aria, then the deer following her.
    w.state.hudNames = ['Deer', 'Deer', 'Rabbit', 'Deer', 'Deer'];
    await ANIMALS_STEPS.filter((s) => s.kind === 'setup')[2].show(w.hand, w.ctx);
    const acts = w.state.orders.map(([o]) => o);
    assert.deepEqual(acts.slice(0, 3), ['go', 'follow', 'release'], 'go, follow, then the deer let go');
    assert.equal(w.state.hud, false, 'no HUD left');
  } finally { w.restore(); }
});

test('the duck quacks within its reach of the listener the engine uses: the view\'s middle, nothing selected', async () => {
  const w = lifeWorld();
  try {
    // A token the GM had selected would be the listener instead.
    w.aria.object.control();
    await ANIMALS_STEPS.find((s) => s.row === 'wildlifeSounds').show(w.hand, w.ctx);
    const ducks = w.calls.filter(([n, k]) => n === 'voice' && k === 'duckQuack');
    assert.equal(ducks.length, 1, 'one duck, on the on pass');
    const [, , at, { pivot, selected }] = ducks[0];
    assert.equal(selected, 0, 'no token is the listener');
    // duckQuack's reach in main.mjs's WILD_SOUND, in squares of 100 px.
    const reach = Number(/duckQuack: \{[^}]*reach: (\d+)/.exec(readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8'))[1]) * 100;
    assert.ok(Math.hypot(at.x - pivot.x, at.y - pivot.y) < reach * 0.75, `the duck at ${at.x},${at.y} is well within ${reach} px of the view's middle ${pivot.x},${pivot.y}`);
    const [pond] = w.tagged('animal-pond'), s = pond.shapes[0];
    assert.ok(at.x > s.x && at.x < s.x + s.width && at.y > s.y && at.y < s.y + s.height, 'on the pond');
  } finally { w.restore(); }
});

test('a region panel a missed right press opened is closed, one the GM had open is left', async () => {
  const w = lifeWorld({ hudComes: false, missOpensPanel: true });
  try {
    const hudStep = ANIMALS_STEPS.filter((s) => s.kind === 'setup')[2];
    await hudStep.show(w.hand, w.ctx);
    assert.equal(w.state.regionPanel, false, 'the panel the press opened is closed again');
    // The GM's own panel open before the press: the stage's freshField closes leftovers as every chapter's does, so the
    // panel is opened after the stage (at the step's first pause, before its first right press), as the GM would mid-step.
    const pause = w.hand.pause;
    let opened = false;
    w.hand.pause = async (...a) => { if (!opened) { opened = true; assert.ok(!w.did.some(([n]) => n === 'moveTo'), 'before any press'); w.state.regionPanel = true; } return pause(...a); };
    w.did.length = 0;
    await hudStep.show(w.hand, w.ctx);
    assert.ok(opened);
    assert.equal(w.state.regionPanel, true, "the GM's panel is left open");
  } finally { w.restore(); }
});

test('a HUD that never comes is skipped', async () => {
  const w = lifeWorld({ hudComes: false });
  try {
    await ANIMALS_STEPS.filter((s) => s.kind === 'setup')[2].show(w.hand, w.ctx);
    assert.ok(!w.did.some(([n, s]) => n === 'click' && s.startsWith(HUD)));
  } finally { w.restore(); }
});

test('off the practice scene nothing is pressed, written or asked of the debug api', async () => {
  const w = lifeWorld();
  try {
    w.canvas.scene = { id: 'the-gms-own', update: async () => { throw new Error("the GM's scene is never written"); } };
    for (const s of ANIMALS_STEPS) await s.show(w.hand, w.ctx);
    assert.deepEqual(w.calls, [], 'no debug call');
    assert.deepEqual(w.made, [], 'no piece made');
    assert.deepEqual(w.sceneUpdates, [], 'the practice scene is not written either');
    assert.ok(!w.did.some(([n]) => n === 'click'), 'nothing pressed');
    assert.deepEqual(w.brute.updates, []);
  } finally { w.restore(); }
});

test('a step whose caption names a window or the region panel opens it on the practice piece, points, never changes it, and closes it', async () => {
  // [row, the window's sheet (by the piece it is on), what is pointed at inside it]
  const pressOpen = (w) => {
    const seen = [];
    const press = w.hand.press;
    w.hand.press = async (...a) => { seen.push([...w.sheets.filter((s) => s.rendered).map((s) => s.id), ...(w.panel.rendered ? ['animals'] : []), ...(w.state.regionPanel ? ['region'] : [])]); return press(...a); };
    return seen;
  };
  const run = async (row, check) => {
    const w = lifeWorld();
    try {
      const seen = pressOpen(w);
      await OPTIONS().find((s) => s.row === row).show(w.hand, w.ctx);
      await check(w, seen);
      assert.ok(w.sheets.every((s) => !s.rendered), `${row}: every sheet closed`);
      assert.equal(w.state.regionPanel, false, `${row}: no region panel left`);
    } finally { w.restore(); }
  };
  await run('vermin', (w, seen) => {
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === '[id="SceneConfig-practice"] nav [data-tab="animater"]'), 'vermin: the scene on its Animater tab');
    assert.ok(seen.some((open) => open.includes('SceneConfig-practice')), 'vermin: pointed while it was open');
    assert.ok(!w.did.some(([n, s]) => ['click', 'tick'].includes(n) && /underground"\]/.test(s)), 'vermin: never ticked');
  });
  await run('doorBurst', (w, seen) => {
    const door = w.tagged('door').find((d) => !d.flags.animater.breakWall?.breachOf);
    assert.ok(seen.some((open) => open.includes(door.sheet.id)), "doorBurst: pointed while the door's configuration was open");
    assert.ok(!w.did.some(([n, s]) => n === 'choose' && s.startsWith(`[id="${door.sheet.id}"]`)), 'doorBurst: nothing chosen in it');
  });
  await run('townLife', (w, seen) => {
    assert.ok(seen.some((open) => open.includes('animals')), 'townLife: pointed while the Animals panel was open');
    assert.ok(!w.state.panelPresses.some((s) => /pigeons/.test(s)), 'townLife: nothing pressed in it');
    assert.equal(w.panel.rendered, false, 'townLife: the panel closed');
  });
  await run('wildlifeLocal', (w, seen) => {
    assert.ok(seen.some((open) => open.includes('animals')), 'wildlifeLocal: pointed while the Animals panel was open');
    assert.ok(!w.state.panelPresses.some((s) => /foxes/.test(s)), 'wildlifeLocal: nothing pressed in it');
    assert.equal(w.panel.rendered, false, 'wildlifeLocal: the panel closed');
  });
  await run('tavernMurmur', (w, seen) => {
    const [tavern] = w.tagged('animal-tavern');
    assert.ok(tavern, 'tavernMurmur: a practice tavern is made');
    assert.equal(tavern.flags.animater.tavern, true);
    assert.ok(w.did.some(([n, s]) => n === 'click' && s === `[id="${tavern.sheet.id}"] [data-animater-open-panel]`), "tavernMurmur: the tavern's panel opened from its sheet");
    assert.ok(seen.some((open) => open.includes('region')), 'tavernMurmur: pointed while it was open');
    assert.ok(!w.did.some(([n, s]) => n === 'click' && /Tavern murmur/.test(s)), 'tavernMurmur: never switched');
  });
});

test('main.mjs gives immersionDemo in api.debug', () => {
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /immersionDemo: \(id\) => immersionDemo\(id\),/);
});
