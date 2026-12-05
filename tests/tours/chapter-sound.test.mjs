import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { SOUND_STEPS, SURFACE_STRIKE } from '../../scripts/tours/chapter-sound.mjs';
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

test('the wall is made once, silent outside the wall demos', async () => {
  const w = fakeWorld();
  try {
    await runTwice(SOUND_STEPS, fakeHand().hand, w.ctx);
    const walls = w.made.filter(([t, d]) => t === 'Wall' && d.flags?.animater?.tourWall);
    assert.equal(walls.length, 1);
    assert.deepEqual(walls[0][1].c, [1300, 500, 1300, 1200]);
    const sounds = [];
    const wall = w.scene.walls.find((x) => x.flags?.animater?.tourWall);
    const update = wall.update;
    wall.update = async function (c) { sounds.push(c.sound); return update.call(this, c); };
    await step('muffleWalls').show(fakeHand().hand, w.ctx);
    assert.deepEqual(sounds, [20], 'the muffle demo makes the wall block sound');
    await step('footstepRange').show(fakeHand().hand, w.ctx);
    assert.deepEqual(sounds, [20, 0], 'the next stage lets sound through again');
    assert.ok(w.sets.some(([k, v]) => k === 'footstepAcoustics' && v === true), 'the muffle demo turns footstep acoustics on');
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

test('the practice room: four closed sound-blocking walls, made once, blocking only in its demo', async () => {
  const w = fakeWorld();
  try {
    await runTwice(SOUND_STEPS, fakeHand().hand, w.ctx);
    const made = w.made.filter(([t, d]) => t === 'Wall' && Number.isInteger(d.flags?.animater?.tourRoom));
    assert.deepEqual(made.map(([, d]) => d.flags.animater.tourRoom), [0, 1, 2, 3], 'each wall once, by index');
    const cs = made.map(([, d]) => d.c);
    for (let i = 0; i < 4; i++) assert.deepEqual(cs[i].slice(2), cs[(i + 1) % 4].slice(0, 2), 'the ring is closed');
    const xs = cs.flatMap((c) => [c[0], c[2]]), ys = cs.flatMap((c) => [c[1], c[3]]);
    const area = ((Math.max(...xs) - Math.min(...xs)) / 100) * ((Math.max(...ys) - Math.min(...ys)) / 100);
    assert.ok(area > 120, 'big enough to be heard as a hall');
    for (const t of [w.aria, w.brute]) assert.ok(t.x > Math.min(...xs) && t.x + 400 < Math.max(...xs) && t.y > Math.min(...ys) && t.y < Math.max(...ys), `${t.name} and his walk inside`);
    const room = () => w.scene.walls.filter((x) => Number.isInteger(x.flags?.animater?.tourRoom)).map((x) => x.sound);
    assert.deepEqual(room(), [0, 0, 0, 0], 'the last stage lets sound through');
    await step('roomAcoustics').show(fakeHand().hand, w.ctx);
    assert.deepEqual(room(), [20, 20, 20, 20], 'the room demo blocks sound');
    assert.ok(w.sets.some(([k, v]) => k === 'roomAcoustics' && v === true));
    await step('footstepSounds').show(fakeHand().hand, w.ctx);
    assert.deepEqual(room(), [0, 0, 0, 0], 'the next stage lets it through again');
    assert.equal(w.scene.walls.length, 5, 'still four room walls and the tour wall');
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
