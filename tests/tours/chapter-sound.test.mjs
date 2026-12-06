import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { SOUND_STEPS, SURFACE_STRIKE, FIELD, ROOM_BOX } from '../../scripts/tours/chapter-sound.mjs';
import { STRIKE } from '../../scripts/tours/tour-kit.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { SETTINGS_TABS } from '../../scripts/ui/settings-window.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, expectedOptions, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const TAB = SETTINGS_TABS.find((t) => t.id === 'sound');
const rowKey = (row) => row.world ?? row.local ?? row.menu ?? row.id;
const OPTIONS = () => SOUND_STEPS.filter((s) => s.kind === 'option');
const keyOf = (s) => s.field ?? s.row;
const step = (row) => SOUND_STEPS.find((s) => s.row === row);
// The practice scene able to delete what a stage takes away (the shared fake world makes and updates only): the
// deletions, in order.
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
// What an option step sets through ctx.set when it is not its own row's key.
const SETS = { volumes: 'weatherVolume' };

test('claims and order', () => {
  const chapter = chapterById('sound');
  assert.equal(chapter.steps, SOUND_STEPS);
  assert.deepEqual([...chapter.claims.rows], TAB.rows.map(rowKey));
  assert.deepEqual(OPTIONS().map((s) => [s.row, s.field]), expectedOptions(chapter.claims.rows), 'one option step per row, in the settings window order');
  const kinds = SOUND_STEPS.map((s) => s.kind);
  assert.equal(kinds[0], 'show');
  assert.equal(kinds[1], 'setup');
  assert.deepEqual(kinds.slice(2), OPTIONS().map(() => 'option'), 'the options come last');
  for (const s of SOUND_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(SOUND_STEPS) && SOUND_STEPS.every(Object.isFrozen));
});

test('the volumes step sets weatherVolume, not volumes, with rain on', async () => {
  const w = fakeWorld();
  try {
    await step('volumes').show(fakeHand().hand, w.ctx);
    assert.ok(w.sets.some(([k, v]) => k === 'weatherVolume' && v === 20));
    assert.ok(w.sets.some(([k, v]) => k === 'weatherVolume' && v === 100));
    assert.ok(!w.sets.some(([k]) => k === 'volumes'));
    assert.ok(w.clocks.some((c) => c.weather?.id === 'rain'), 'rain through ctx.clock');
  } finally { w.restore(); }
});

test('steps run twice with no direct writes', async () => {
  const w = fakeWorld();
  try {
    const { hand, did } = fakeHand();
    await runTwice(SOUND_STEPS, hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    const set = new Set(w.sets.map(([k]) => k));
    for (const s of OPTIONS()) {
      if (s.explainOnly) assert.ok(!set.has(keyOf(s)), `${keyOf(s)} is explained, not set`);
      else if (s.row !== 'hitSoundsMenu') assert.ok(set.has(SETS[s.row] ?? keyOf(s)), `the ${keyOf(s)} step sets it through ctx.set`);
    }
    assert.deepEqual(w.made.filter(([t]) => t === 'Actor').map(([, d]) => d.name), ['Brute'], 'one practice actor, for Brute');
    assert.ok(w.brute.updates.some((u) => u['flags.animater.voice'] === 'brute'), 'Brute is given the brute voice');
    assert.ok(w.brute.updates.some((u) => u.x === 1800), 'Brute goes to square 18 for the range');
    assert.ok(w.plays.some(([r, c]) => r?.id?.startsWith('animater-tour-strike') && c.source === w.aria), 'Aria strikes');
    assert.equal(w.scene.flags.animater?.acoustics ?? '', '', 'the last stage puts the acoustics back');
    assert.ok(did.some(([name]) => name === 'pause'));
    assertNoForbidden(did);
  } finally { w.restore(); }
});

test('the wall is a painted stone wall made by the demos that hear it, and gone at the next stage', async () => {
  const w = fakeWorld();
  try {
    const deleted = deletes(w);
    await step('muffleWalls').show(fakeHand().hand, w.ctx);
    await step('muffleWalls').show(fakeHand().hand, w.ctx);
    const walls = () => w.scene.walls.filter((x) => x.flags?.animater?.tourWall);
    assert.equal(walls().length, 1, 'one wall: Replay finds it taken away and makes it again');
    assert.deepEqual(walls()[0].c, [1300, 500, 1300, 1200]);
    assert.equal(walls()[0].flags.animater.material, 'dressed', 'painted, so it shows on the token layer');
    assert.ok(w.sets.some(([k, v]) => k === 'footstepAcoustics' && v === true), 'the muffle demo turns footstep acoustics on');
    await step('footstepRange').show(fakeHand().hand, w.ctx);
    assert.deepEqual(walls(), [], 'the next stage takes it away');
    assert.ok(deleted.some(([type]) => type === 'Wall'));
    await step('footstepAcoustics').show(fakeHand().hand, w.ctx);
    assert.equal(walls().length, 1, 'the acoustics demo has its wall too');
  } finally { w.restore(); }
});

test('Aria is the listener in every walking demo', async () => {
  const w = fakeWorld();
  try {
    let controls = 0;
    const control = w.aria.object.control;
    w.aria.object.control = (...a) => { controls++; return control(...a); };
    const walks = [];
    const update = w.brute.update;
    w.brute.update = async (change, options) => { if (('x' in change || 'y' in change) && !options?.animater?.teleport) walks.push(w.aria.object.controlled); return update(change); };
    // resetPracticeTokens moves Brute through the scene, not his own update: those are not walks.
    await runTwice(SOUND_STEPS, fakeHand().hand, w.ctx);
    assert.ok(controls > 0, 'aria.object.control was called');
    assert.ok(walks.length > 10, 'Brute walks');
    assert.ok(walks.every(Boolean), 'Aria is selected for every walk');
  } finally { w.restore(); }
});

test('the practice room: four closed, painted, sound-blocking walls, made by its demo and gone at the next stage', async () => {
  const w = fakeWorld();
  try {
    deletes(w);
    await step('roomAcoustics').show(fakeHand().hand, w.ctx);
    await step('roomAcoustics').show(fakeHand().hand, w.ctx);
    const room = () => w.scene.walls.filter((x) => Number.isInteger(x.flags?.animater?.tourRoom));
    assert.deepEqual(room().map((d) => d.flags.animater.tourRoom), [0, 1, 2, 3], 'each wall once, by index');
    const cs = room().map((d) => d.c);
    for (let i = 0; i < 4; i++) assert.deepEqual(cs[i].slice(2), cs[(i + 1) % 4].slice(0, 2), 'the ring is closed');
    const xs = cs.flatMap((c) => [c[0], c[2]]), ys = cs.flatMap((c) => [c[1], c[3]]);
    const area = ((Math.max(...xs) - Math.min(...xs)) / 100) * ((Math.max(...ys) - Math.min(...ys)) / 100);
    assert.ok(area > 120, 'big enough to be heard as a hall');
    // Their home squares (the demo has walked Brute on): Aria at 1000, Brute at 1500, both on row 8.
    for (const [name, x, y] of [['Aria', 1000, 800], ['Brute', 1500, 800]]) assert.ok(x > Math.min(...xs) && x + 400 < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys), `${name} and his walk inside`);
    assert.deepEqual(room().map((x) => x.sound), [20, 20, 20, 20], 'the room demo blocks sound');
    assert.ok(room().every((x) => x.flags.animater.material === 'dressed' && x.flags.animater.thick > 0), 'painted walls: seen on the token layer');
    assert.ok(w.sets.some(([k, v]) => k === 'roomAcoustics' && v === true));
    await step('footstepSounds').show(fakeHand().hand, w.ctx);
    assert.deepEqual(room(), [], 'the next stage takes the room away');
    assert.equal(w.scene.walls.length, 0, 'no tour wall is left either');
  } finally { w.restore(); }
});

test('Brute is placed without a step: square 18 for the range and home before a walk', async () => {
  const w = fakeWorld();
  try {
    const moves = [];
    const update = w.brute.update;
    w.brute.update = async (change, options) => { if ('x' in change) moves.push([change.x, options]); return update(change); };
    // Twice, as Back runs it again: the second stage brings him home from where the walk left him.
    for (let i = 0; i < 2; i++) await step('footstepRange').show(fakeHand().hand, w.ctx);
    const quiet = moves.filter(([, o]) => o?.animater?.teleport && o.animate === false);
    assert.ok(quiet.some(([x]) => x === 1800), 'square 18 by a quiet move');
    assert.ok(quiet.some(([x]) => x === 1500), 'home by a quiet move');
    assert.ok(moves.filter(([, o]) => !o).every(([x]) => x === 1600), 'the only walks are two squares toward Aria');
  } finally { w.restore(); }
});

test('the strike carries a surface sound stage', () => {
  assert.ok(SURFACE_STRIKE.stages.length > STRIKE.stages.length);
  assert.ok(SURFACE_STRIKE.stages.some((s) => s.kind === 'sound' && s.surfaces && s.blow === 'blade'));
  assert.ok(Object.isFrozen(SURFACE_STRIKE));
});

test('the hits play from Aria at Brute as attacks, with the surface sound only while surface sounds are on', async () => {
  const w = fakeWorld({ values: { surfaceSounds: false } });
  try {
    await step('creatureVoices').show(fakeHand().hand, w.ctx);
    const hits = w.plays.filter(([r]) => r?.id?.startsWith('animater-tour-strike'));
    assert.ok(hits.length >= 2);
    for (const [r, c] of hits) {
      assert.equal(c.source, w.aria);
      assert.deepEqual(c.targets, [w.brute]);
      assert.equal(c.type, 'attack');
      assert.equal(c.outcome, 'success');
      assert.equal(r, STRIKE, 'surface sounds off: the plain strike');
    }
    assert.ok(w.brute.actor.system.attributes.hp.value < 40, 'the hits hurt Brute through his actor');
    w.values.surfaceSounds = true;
    w.plays.length = 0;
    await step('creatureVoices').show(fakeHand().hand, w.ctx);
    assert.ok(w.plays.some(([r]) => r === SURFACE_STRIKE));
  } finally { w.restore(); }
});

test('the hit sounds menu: volume, blood, placement, two hits and a save; the window closes', async () => {
  const w = fakeWorld({ values: { surfaceSpace: true } });
  try {
    let closed = 0;
    globalThis.foundry.applications.instances.set('animater-hit-sounds', { id: 'animater-hit-sounds', close: async () => { closed++; } });
    const was = globalThis.document.querySelector;
    globalThis.document.querySelector = (sel) => (sel.includes('[data-menu="hitSoundsMenu"]') || sel.startsWith('#animater-hit-sounds')
      ? { click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {}, checked: true }
      : was(sel));
    const { hand, did } = fakeHand();
    await step('hitSoundsMenu').show(hand, w.ctx);
    assert.ok(did.some(([n, sel, v]) => n === 'choose' && sel.includes('range-picker[name="surfaceVolume"]') && Number(v) === 0.4));
    assert.ok(did.some(([n, sel, v]) => n === 'choose' && sel.includes('select[name="surfaceGore"]') && v === 'subtle'));
    assert.ok(did.some(([n, sel]) => n === 'tick' && sel.includes('[name="surfaceSpace"]')));
    assert.ok(did.some(([n, sel]) => n === 'click' && sel.includes('#animater-hit-sounds button[type="submit"]')));
    assert.ok(w.sets.some(([k, v]) => k === 'surfaceVolume' && v === 0.4));
    assert.ok(w.sets.some(([k, v]) => k === 'surfaceGore' && v === 'subtle'));
    assert.ok(w.sets.some(([k, v]) => k === 'surfaceSpace' && v === false));
    assert.ok(w.sets.some(([k, v]) => k === 'surfaceSounds' && v === true), 'surface sounds turned on first');
    assert.equal(w.plays.filter(([r]) => r === SURFACE_STRIKE).length, 2, 'two hits');
    assert.ok(w.tracked.some((a) => a?.id === 'animater-hit-sounds'), 'the menu goes to ctx.track');
    assert.equal(closed, 1);
  } finally { w.restore(); }
});

test('the scene sheet is tracked, its acoustics go through the practice scene, and it closes unsaved', async () => {
  const w = fakeWorld();
  try {
    const sheet = { id: 'scene-sheet', rendered: false, async render() { sheet.rendered = true; }, async close() { sheet.rendered = false; } };
    w.scene.sheet = sheet;
    const acoustics = [];
    const update = w.scene.update;
    w.scene.update = async (c) => { if ('flags.animater.acoustics' in c) acoustics.push(c['flags.animater.acoustics']); return update.call(w.scene, c); };
    const was = globalThis.document.querySelector;
    globalThis.document.querySelector = (sel) => (sheet.rendered && sel.startsWith('[id="scene-sheet"]')
      ? { click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {} }
      : was(sel));
    const { hand, did } = fakeHand();
    await SOUND_STEPS[1].show(hand, w.ctx);
    assert.ok(w.tracked.includes(sheet));
    const chosen = did.filter(([n, sel]) => n === 'choose' && sel.includes('[data-scene-row="acoustics"] select[name="flags.animater.acoustics"]')).map(([, , v]) => v);
    assert.deepEqual(chosen, ['hall', 'cave']);
    assert.deepEqual(acoustics, ['hall', 'cave']);
    assert.ok(!did.some(([n, sel]) => n === 'click' && String(sel).includes('submit')), 'nothing submitted');
    assert.equal(sheet.rendered, false);
  } finally { w.restore(); }
});

test('a cut-short run whose step began again puts no setting back late', async () => {
  const w = fakeWorld({ values: { footstepSounds: true } });
  try {
    const s = step('footstepSounds');
    let wake;
    const first = { ...fakeHand().hand, pause: () => new Promise((_, reject) => { wake = () => reject(new Interrupted()); }) };
    const cut = s.show(first, w.ctx);
    while (!wake) await new Promise((r) => setTimeout(r, 0));
    await s.show(fakeHand().hand, w.ctx);
    const before = w.sets.length;
    wake();
    await assert.rejects(cut, Interrupted);
    assert.equal(w.sets.length, before, 'the stale run set nothing');
  } finally { w.restore(); }
});

test('explain-only is exactly creatureIdleSounds and creatureVoiceFolder', () => {
  assert.deepEqual(OPTIONS().filter((s) => s.explainOnly).map(keyOf), ['creatureIdleSounds', 'creatureVoiceFolder']);
});

test('no say repeats a hint', () => {
  assertCaptions(SOUND_STEPS);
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

test('every step frames Brute\'s walks and the wall, the room demo its whole ring, and every stage cleans the floor here', async () => {
  const w = fakeWorld();
  try {
    deletes(w);
    const list = pans(w);
    const { marks } = floorCalls(w);
    assert.deepEqual(FIELD, { x0: 1000, y0: 500, x1: 1900, y1: 1200 }, 'Aria, the wall and Brute out to square 18');
    for (const s of SOUND_STEPS) {
      list.length = 0;
      await s.show(fakeHand().hand, w.ctx);
      const box = s.row === 'roomAcoustics' ? ROOM_BOX : FIELD;
      assert.ok(list.some((p) => shows(p, box)), `${s.row ?? s.say} frames what it plays on`);
    }
    assert.ok(marks.length >= SOUND_STEPS.length && marks.every((o) => o?.everyone === false), 'the footprints of earlier walks cleared here only');
  } finally { w.restore(); }
});

test('the hit sounds window stands aside while its hits play', async () => {
  const w = fakeWorld();
  try {
    const placed = [];
    const app = { id: 'animater-hit-sounds', rendered: true, position: { width: 480 }, setPosition: (p) => placed.push(p), async close() { app.rendered = false; } };
    globalThis.foundry.applications.instances.set(app.id, app);
    const was = globalThis.document.querySelector;
    const el = () => ({ click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null, dataset: {} });
    globalThis.document.querySelector = (sel) => (sel.includes('hitSoundsMenu') || sel.startsWith('#animater-hit-sounds') ? el() : was(sel));
    await step('hitSoundsMenu').show(fakeHand().hand, w.ctx);
    assert.deepEqual(placed, [{ left: 1600 - 480 - 20, top: 60 }], 'moved to the right side of the screen');
  } finally { w.restore(); }
});
