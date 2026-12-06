import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { FIRE_SMOKE_ICE_STEPS } from '../../scripts/tours/chapter-fire-smoke-ice.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fireRoundDue, fireNextLast } from '../../scripts/engines/props/fire-rounds.mjs';
import { fakeWorld } from '../helpers/tour-world.mjs';
import { fakeHand, fakeCanvas, assertCaptions, assertNoForbidden, pressesWhile } from '../helpers/tour-chapter-checks.mjs';

const PANEL = '.an-region-panel';
const NEVER = /data-edges="model"|data-own-add|data-own-art|savePrefab|dropPrefab|placePrefab|animater-breakable-(all|none)/;

// The fake world with what this chapter touches: a drawn canvas showing the practice scene, a sheet on every document
// made (every selector inside an open sheet answers), a region's Animater tab opening the region panel (its Burns switch
// saves `burns` on that region, its Close button closes it), and Animater's debug api, which records what it was asked
// for: a prop set alight (with Fire spreads on it burns, off it breaks), a fire round, a freeze, a thaw and the repair.
// The GM's user flags are spied on.
function fireWorld() {
  const w = fakeWorld();
  const calls = [], flagWrites = [];
  const canvas = Object.assign(globalThis.canvas, fakeCanvas(), { scene: w.scene });
  canvas.dimensions.size = 100;
  w.scene.tiles = [];
  w.scene.lights = [];
  const sheets = [];
  const sheetOf = (id) => { const s = { id, rendered: false, async render() { s.rendered = true; return s; }, async close() { s.rendered = false; } }; sheets.push(s); return s; };
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    for (const d of docs) d.sheet = sheetOf(`${type}Config-${d.id}`);
    if (type === 'Tile') w.scene.tiles.push(...docs);
    if (type === 'AmbientLight') w.scene.lights.push(...docs);
    return docs;
  };
  const tileOf = (id) => w.scene.tiles.find((t) => t.id === id);
  w.game.user.flags = { animater: { prefabs: [{ name: 'Inn' }], ownArt: [{ url: 'mine.webp' }] } };
  w.game.user.setFlag = async (...a) => { flagWrites.push(a); };
  w.game.user.unsetFlag = async (...a) => { flagWrites.push(a); };
  w.game.modules.get('animater').api.debug = {
    breakProp: (id, cause = {}) => {
      calls.push(['breakProp', id, cause]);
      const t = tileOf(id);
      if (t) { if (w.scene.flags.animater?.fireSpreads && t.flags.animater.prop.contents !== 'powder') t.flags.animater.prop.fire = { burning: true, heat: 100 }; else t.flags.animater.prop.broken = { at: 1 }; }
      return true;
    },
    fireRoundHere: () => { calls.push(['round', { ...w.scene.flags.animater }]); return true; },
    freezeIce: (at, radius) => { calls.push(['freezeIce', at, radius]); },
    meltIce: (at, radius) => { calls.push(['meltIce', at, radius]); },
    repairProps: async () => {
      calls.push(['repairProps']);
      for (const t of w.scene.tiles) { delete t.flags.animater.prop.broken; delete t.flags.animater.prop.fire; }
    },
  };
  // The page: open sheets answer every selector under them; a region sheet's open-panel button opens the panel.
  const state = { panel: null };
  const element = (sel) => ({ value: '', checked: false, dataset: {}, click() { if (sel.endsWith('.an-rp-close[aria-label="Close"]')) state.panel = null; }, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null });
  globalThis.document.querySelector = (sel) => {
    if (sel.startsWith(PANEL)) {
      if (!state.panel) return null;
      if (sel.includes('[data-section="ground"][data-open="true"]')) return null;
      return element(sel);
    }
    const sheet = sheets.find((s) => sel.startsWith(`[id="${s.id}"]`));
    if (sheet) return sheet.rendered ? element(sel) : null;
    return null;
  };
  globalThis.document.querySelectorAll = () => [];
  const { hand, did } = fakeHand();
  hand.click = async (sel) => {
    did.push(['click', sel]);
    if (!globalThis.document.querySelector(sel)) throw new Error(`no ${sel}`);
    if (sel.endsWith('[data-animater-open-panel]')) state.panel = w.scene.regions.find((r) => sel.startsWith(`[id="${r.sheet.id}"]`)) ?? null;
    if (sel === `${PANEL} button[role="switch"][aria-label="Burns"]` && state.panel) { const r = state.panel; await r.update({ 'flags.animater.burns': !r.flags.animater.burns }); calls.push(['burns', r.flags.animater.burns]); }
  };
  const tagged = (list, tag) => list.filter((d) => d.flags?.animater?.tourPiece === tag);
  const ids = () => new Set(w.scene.tiles.map((t) => t.id));
  return { ...w, canvas, calls, flagWrites, sheets, state, hand, did, tagged, ids };
}
const square = (doc) => [Math.floor((doc.x - 300) / 100), Math.floor((doc.y - 200) / 100)];

test('fire-smoke-ice claims light.smoke and is show then setup', () => {
  const chapter = chapterById('fire-smoke-ice');
  assert.equal(chapter.steps, FIRE_SMOKE_ICE_STEPS);
  assert.deepEqual([...chapter.claims.surfaces], ['light.smoke']);
  assert.deepEqual(FIRE_SMOKE_ICE_STEPS.map((s) => s.kind), ['show', ...Array(7).fill('setup')]);
  assert.ok(Object.isFrozen(FIRE_SMOKE_ICE_STEPS) && FIRE_SMOKE_ICE_STEPS.every(Object.isFrozen));
  assertCaptions(FIRE_SMOKE_ICE_STEPS);
});

test('its steps run twice, advancing fire only through fireRoundHere on the practice scene', async () => {
  const w = fireWorld();
  try {
    const steps = chapterSteps(chapterById('fire-smoke-ice'), new Map(), w.ctx);
    assert.equal(steps.length, 8);
    for (const step of steps) for (let i = 0; i < 2; i++) await step.show(w.hand);
    assert.deepEqual(w.sets, [], 'no setting is written');
    assert.deepEqual(w.world, [], 'no real document is written');
    assert.deepEqual(w.flagWrites, [], "the GM's user flags are never written");
    const rounds = w.calls.filter(([n]) => n === 'round');
    assert.ok(rounds.length > 10, `fire advanced round by round (${rounds.length})`);
    const lit = w.calls.filter(([n]) => n === 'breakProp');
    for (const [, id, cause] of lit) { assert.ok(w.ids().has(id), `a practice tile (${id})`); assert.equal(cause.damageType, 'fire'); }
    // The pieces, each once, and where the brief's squares moved them (clear of Aria at 7,6 and Brute at 12,6).
    for (const tag of ['crate1', 'crate2', 'crate3', 'keg', 'crate5', 'crate4']) assert.equal(w.tagged(w.scene.tiles, tag).length, 1, `one ${tag}`);
    for (const tag of ['pond', 'field']) assert.equal(w.tagged(w.scene.regions, tag).length, 1, `one ${tag}`);
    const [hearth] = w.tagged(w.scene.lights, 'hearth');
    assert.equal(w.tagged(w.scene.lights, 'hearth').length, 1);
    assert.deepEqual(hearth.config, { bright: 2, dim: 4, color: '#ff9a3c', animation: { type: 'torch' } });
    for (const tag of ['crate1', 'crate2', 'crate3']) { const [c, r] = square(w.tagged(w.scene.tiles, tag)[0]); assert.ok(c > 16 && c < 23 && r > 3 && r < 8, `${tag} inside the room (${c}, ${r})`); }
    const [keg] = w.tagged(w.scene.tiles, 'keg');
    assert.deepEqual(keg.flags.animater.prop, { material: 'wood', contents: 'powder', burst: 2 });
    // The keg with a crate beside it (what it breaks) on bare ground west of the field; the field's own crate (the grass
    // step's fire) well away from the keg, so that fire never sets the keg off before its own step.
    const [kc, kr] = square(keg), [fc, fr] = square(w.tagged(w.scene.tiles, 'crate4')[0]);
    assert.deepEqual([[kc, kr], square(w.tagged(w.scene.tiles, 'crate5')[0]), [fc, fr]], [[10, 12], [11, 12], [16, 12]]);
    assert.ok(Math.max(Math.abs(kc - fc), Math.abs(kr - fr)) >= 3 && kc < 14, 'the keg outside the field, three squares and more from its crate');
    const [pond] = w.tagged(w.scene.regions, 'pond'), [grass] = w.tagged(w.scene.regions, 'field');
    assert.equal(pond.flags.animater.waterKind, 'still');
    assert.equal(grass.flags.animater.floor, 'grass');
    for (const d of [...w.scene.tiles, ...w.scene.lights]) {
      const p = d.config ? { x: d.x, y: d.y } : { x: d.x + 50, y: d.y + 50 };
      for (const t of [w.aria, w.brute]) assert.ok(Math.hypot(p.x - (t.x + 50), p.y - (t.y + 50)) >= 200, `${d.flags.animater.tourPiece} two squares clear of ${t.name}`);
    }
    // What the steps show: Fire spreads off then on, the burn time the default then 8 (the engine only lengthens a burn),
    // the door open, the hearth smoking, the grass burning, the keg, the ice and its thaw.
    assert.ok(rounds.some(([, f]) => f.fireSpreads === false) && rounds.some(([, f]) => f.fireSpreads === true));
    assert.ok(rounds.some(([, f]) => f.fireBurnRounds === null) && rounds.some(([, f]) => f.fireBurnRounds === 8));
    assert.ok(!rounds.some(([, f]) => Number(f.fireBurnRounds) > 0 && Number(f.fireBurnRounds) <= 3), 'no burn time the engine treats as the default');
    for (const [, f] of rounds) assert.deepEqual([f.breakableProps, f.smokeFills, f.coldFreezes], [true, true, true]);
    const [door] = w.tagged(w.scene.walls, 'door');
    assert.ok(w.scene.walls.length >= 6, 'the room');
    assert.equal(door.ds, 0, 'the door shut again by the last stage');
    assert.ok(w.calls.some(([n, on]) => n === 'burns' && on === true), 'Burns turned on in the panel');
    assert.equal(grass.flags.animater.burns, false, 'and off again by the next stage');
    assert.ok(lit.some(([, id]) => id === keg.id), 'the keg set off');
    const at = { x: (300 + 250 + 300 + 850) / 2, y: (200 + 1150 + 200 + 1650) / 2 };
    assert.ok(w.calls.some(([n, p, r]) => n === 'freezeIce' && r === 200 && p.x === at.x && p.y === at.y), 'ice on the pond');
    assert.ok(w.calls.some(([n, p, r]) => n === 'meltIce' && r === 120 && p.x === at.x && p.y === at.y), 'and melted');
    assert.equal(hearth.flags.animater.smokeSource, false, 'the hearth stops smoking');
    assert.ok(w.did.some(([n, s]) => n === 'tick' && /smokeSource/.test(s)), 'Fills the room with smoke ticked in the form');
    assert.ok(w.sheets.every((s) => !s.rendered), 'every sheet closed');
    assert.equal(w.state.panel, null, 'the panel closed');
    assertNoForbidden(w.did);
    for (const [name, sel] of w.did) if (['click', 'tick', 'choose'].includes(name) && typeof sel === 'string') assert.doesNotMatch(sel, NEVER, `${name} on ${sel}`);
  } finally { w.restore(); }
});

// The practice room's box in the fake scene (squares 16 to 23 across, 3 to 8 down, past the 300, 200 corner), and the
// square in its middle insideView stands a token on.
const ROOM = { x0: 1900, y0: 500, x1: 2700, y1: 1100 }, MIDDLE = { x: 2300, y: 800 };
// Each fire round as the hand saw the field: Aria's place and hold, and the door.
function watchRounds(w) {
  const seen = [], debug = w.game.modules.get('animater').api.debug, round = debug.fireRoundHere;
  debug.fireRoundHere = () => {
    const [door] = w.tagged(w.scene.walls, 'door');
    seen.push({ held: w.aria.object.controlled, x: w.aria.x, y: w.aria.y, open: door?.ds === 1 });
    return round();
  };
  return seen;
}

test('the room is a closed painted building with its roof, and indoors to the smoke', async () => {
  const w = fireWorld();
  try {
    await FIRE_SMOKE_ICE_STEPS[0].show(w.hand, w.ctx);
    assert.ok(w.scene.walls.every((d) => d.flags.animater.material === 'timber'), 'painted timber walls');
    assert.deepEqual((w.scene.flags.animater.roofs ?? []).map((r) => r.id), ['tour-room'], 'its painted roof, once');
    const roof = w.scene.regions.filter((r) => r.flags?.animater?.tourPiece === 'room-roof');
    assert.equal(roof.length, 1);
    assert.ok(roof[0].behaviors.some((b) => b.type === 'suppressWeather'), 'the region that makes it indoors to the smoke');
  } finally { w.restore(); }
});

test('the inside steps stand Aria in the room and hold her (the roof fades) while the fire and the smoke play', async () => {
  for (const i of [0, 1, 2, 3, 4]) {
    const w = fireWorld();
    try {
      const seen = watchRounds(w);
      await FIRE_SMOKE_ICE_STEPS[i].show(w.hand, w.ctx);
      const inside = seen.filter((s) => !s.open);
      assert.ok(inside.length >= 4, `step ${i}: rounds played inside (${inside.length})`);
      for (const s of inside) {
        assert.ok(s.held, `step ${i}: Aria held while the inside plays`);
        assert.deepEqual([s.x, s.y], [MIDDLE.x, MIDDLE.y], `step ${i}: Aria on the room's middle square`);
        assert.ok(s.x >= ROOM.x0 && s.x < ROOM.x1 && s.y >= ROOM.y0 && s.y < ROOM.y1);
      }
    } finally { w.restore(); }
  }
});

test('the smoke step lets go of Aria before the door opens, so the roof is back while the smoke drains out', async () => {
  const w = fireWorld();
  try {
    const seen = watchRounds(w);
    await FIRE_SMOKE_ICE_STEPS[3].show(w.hand, w.ctx);
    const shut = seen.filter((s) => !s.open), open = seen.filter((s) => s.open);
    assert.ok(shut.length >= 5 && shut.every((s) => s.held), 'the shut room fills with Aria held inside');
    assert.ok(open.length >= 3, 'rounds with the door open');
    assert.ok(open.every((s) => !s.held), 'nobody held once the door opens: the roof is back');
    assert.ok(seen.findIndex((s) => s.open) > seen.findLastIndex((s) => s.held), 'let go before the door opened');
  } finally { w.restore(); }
});

test('the steps outside hold nobody, and every stage puts Aria back on her square', async () => {
  const w = fireWorld();
  try {
    await FIRE_SMOKE_ICE_STEPS[0].show(w.hand, w.ctx);
    assert.ok(w.aria.object.controlled && w.aria.x === MIDDLE.x, 'the show leaves Aria held inside');
    const seen = watchRounds(w);
    await FIRE_SMOKE_ICE_STEPS[5].show(w.hand, w.ctx);
    assert.ok(seen.length && seen.every((s) => !s.held && s.x === 1000 && s.y === 800), 'the grass step: Aria on her square, not held');
    assert.deepEqual([w.brute.x, w.brute.y], [1500, 800]);
  } finally { w.restore(); }
});

test('each step starts from a repaired field', async () => {
  const w = fireWorld();
  try {
    await FIRE_SMOKE_ICE_STEPS[0].show(w.hand, w.ctx);
    const [crate] = w.tagged(w.scene.tiles, 'crate1');
    assert.ok(crate.flags.animater.prop.fire, 'the show leaves the crate burning');
    const repairs = () => w.calls.filter(([n]) => n === 'repairProps').length, before = repairs();
    await FIRE_SMOKE_ICE_STEPS[6].show(w.hand, w.ctx);
    assert.equal(repairs(), before + 1, 'the stage repaired');
    assert.ok(w.calls.findIndex(([n]) => n === 'repairProps') < w.calls.findLastIndex(([n, id]) => n === 'breakProp' && id === w.tagged(w.scene.tiles, 'keg')[0].id));
    await FIRE_SMOKE_ICE_STEPS[4].show(w.hand, w.ctx);
    assert.equal(repairs(), before + 2, 'what the keg broke is repaired');
    await FIRE_SMOKE_ICE_STEPS[4].show(w.hand, w.ctx);
    assert.equal(repairs(), before + 3, 'the hearth smoked: repaired');
    await FIRE_SMOKE_ICE_STEPS[7].show(w.hand, w.ctx);
    assert.equal(repairs(), before + 4, 'the hearth smoked once more: repaired');
    const from = w.calls.length;
    await FIRE_SMOKE_ICE_STEPS[1].show(w.hand, w.ctx);
    // The stage's repair (the ice laid), then the step's own between Fire spreads off and on.
    const names = w.calls.slice(from).map(([n]) => n);
    assert.equal(names[0], 'repairProps', 'the ice laid: repaired before anything is lit');
    assert.equal(names.filter((n) => n === 'repairProps').length, 2);
  } finally { w.restore(); }
});

test('a stage puts the fire switches back', async () => {
  const w = fireWorld();
  try {
    w.scene.flags.animater = { breakableProps: false, fireSpreads: false, smokeFills: false, coldFreezes: false, fireBurnRounds: 6 };
    await FIRE_SMOKE_ICE_STEPS[0].show(w.hand, w.ctx);
    const [, flags] = w.calls.find(([n]) => n === 'round');
    assert.deepEqual([flags.breakableProps, flags.fireSpreads, flags.smokeFills, flags.coldFreezes, flags.fireBurnRounds], [true, true, true, true, null]);
  } finally { w.restore(); }
});

test('main.mjs gives fireRoundHere, guarded to a tour\'s own scene', () => {
  const src = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  // Async: it lets a round still writing on the scene finish (the ticker passes a scene it holds by, which dropped a round
  // asked for meanwhile), then runs the one asked for and resolves after it, so the chapter can wait on each round.
  const at0 = src.indexOf('fireRoundHere: async () => {');
  assert.ok(at0 > 0, 'fireRoundHere is async');
  const body = src.slice(at0, src.indexOf('\n      },', at0));
  assert.match(body, /const s = canvas\?\.scene;\s+if \(!isTouring\(\) \|\| !s \|\| tourSpares\(s\)\) return false;/, "only on a tour's own scene");
  assert.match(body, /for \(let i = 0; i < 200 && fireRunning\.has\(s\.id\); i\+\+\) await /, 'waits, bounded, for a round still running');
  assert.match(body, /fireLast\.set\(s\.id, \{ at: 0 \}\);\s+await fireRoundsNow\(\)\.catch\(/, 'then runs one round and waits for it');
  assert.match(body, /return true;\s*$/);
  // In api.debug, beside repairProps.
  const at = src.indexOf('fireRoundHere:');
  assert.ok(src.lastIndexOf('repairProps: () => repairAllProps(canvas?.scene),', at) > src.lastIndexOf('debug: {', at));
});

test('a round asked for runs even while a real combat, unlinked from any scene, holds the round', () => {
  // fireCombatOf hands the practice scene a real combat with no scene of its own: { at: 0 } is due whatever its round,
  // so every fireRoundHere still runs a practice round, and the combat itself is only read.
  const combat = Object.freeze({ started: true, round: 4, scene: null });
  let last = fireNextLast({ combat, now: 10 });
  assert.equal(fireRoundDue({ combat, now: 11, last }), false, 'the clock alone waits for the tracker');
  for (let i = 0; i < 3; i++) {
    assert.equal(fireRoundDue({ combat, now: 12 + i, last: { at: 0 } }), true, 'asked for: due');
    last = fireNextLast({ combat, now: 12 + i });
  }
  assert.deepEqual(combat, { started: true, round: 4, scene: null });
});

test('the light sheet is tracked', async () => {
  const w = fireWorld();
  try {
    await FIRE_SMOKE_ICE_STEPS[4].show(w.hand, w.ctx);
    const [hearth] = w.tagged(w.scene.lights, 'hearth');
    assert.ok(w.tracked.includes(hearth.sheet), 'the hearth configuration is with the runner');
    assert.equal(hearth.sheet.rendered, false, 'closed unsaved');
    // A cut step's sheet left open is closed by the next stage.
    hearth.sheet.rendered = true;
    await FIRE_SMOKE_ICE_STEPS[1].show(w.hand, w.ctx);
    assert.equal(hearth.sheet.rendered, false);
  } finally { w.restore(); }
});

test('off the practice scene nothing lights, freezes, opens or writes', async () => {
  const w = fireWorld();
  try {
    w.canvas.scene = { id: 'the-gms-own', update: async () => { throw new Error("the GM's scene is never written"); } };
    for (const s of FIRE_SMOKE_ICE_STEPS) {
      const from = w.did.length;
      await s.show(w.hand, w.ctx);
      assert.ok(w.did.slice(from).some(([n, ms]) => n === 'pause' && ms >= 2000), 'the caption still gets its moment');
    }
    assert.deepEqual(w.calls, [], 'no round, light, freeze or repair');
    assert.deepEqual(w.made, []);
    assert.ok(!w.did.some(([n]) => n === 'click'), 'nothing pressed');
  } finally { w.restore(); }
});

test('the hearth configuration is with the runner before it draws: a Stop mid-render still closes it', async () => {
  const w = fireWorld();
  try {
    await FIRE_SMOKE_ICE_STEPS[0].show(w.hand, w.ctx);
    const [hearth] = w.tagged(w.scene.lights, 'hearth');
    const sheet = hearth.sheet;
    let finish = null;
    sheet.render = () => new Promise((resolve) => { finish = () => { sheet.rendered = true; resolve(sheet); }; });
    const run = FIRE_SMOKE_ICE_STEPS[4].show(w.hand, w.ctx);
    for (let i = 0; i < 50 && !finish; i++) await new Promise((r) => setImmediate(r));
    assert.ok(finish, 'the hearth configuration is drawing');
    const closers = [...w.tracked];
    finish();
    assert.ok(!closers.includes(sheet), 'openSheet had not tracked it yet');
    for (const c of closers) await c?.close?.();
    assert.equal(sheet.rendered, false, 'the hearth configuration closed');
    await run.catch(() => {});
  } finally { w.restore(); }
});

test('each scene fire switch a caption names is shown where it is set: Scene configuration, Animater tab, its row', async () => {
  for (const [i, key] of [[1, 'fireSpreads'], [2, 'fireBurnRounds'], [3, 'smokeFills'], [7, 'coldFreezes']]) {
    const w = fireWorld();
    try {
      const sheet = { id: 'SceneConfig-practice', rendered: false, async render() { sheet.rendered = true; return sheet; }, async close() { sheet.rendered = false; } };
      w.sheets.push(sheet);
      w.scene.sheet = sheet;
      const asked = [];
      const query = globalThis.document.querySelector;
      globalThis.document.querySelector = (sel) => { asked.push(sel); return query(sel); };
      const seen = pressesWhile(w.hand, () => sheet.rendered);
      await FIRE_SMOKE_ICE_STEPS[i].show(w.hand, w.ctx);
      assert.ok(asked.some((s) => s === `[id="${sheet.id}"] [data-scene-row="${key}"]`), `${key}: its row looked for`);
      assert.ok(seen.includes(true), `${key}: the hand pressed while the scene configuration was open`);
      assert.ok(w.did.some(([n, s]) => n === 'click' && s === `[id="${sheet.id}"] nav [data-tab="animater"]`), `${key}: on the Animater tab`);
      assert.ok(!w.did.some(([n, s]) => ['click', 'tick', 'choose'].includes(n) && String(s).includes('data-scene-row')), `${key}: the row is never changed`);
      assert.equal(sheet.rendered, false, `${key}: closed unsaved`);
      assert.ok(w.tracked.length >= 1, `${key}: the sheet goes to the runner`);
    } finally { w.restore(); }
  }
});

test('each fire round asked for is waited on before the next is asked (a round asked while one runs was dropped)', async () => {
  const w = fireWorld();
  try {
    let running = 0, overlapped = 0, asked = 0;
    const finish = [];
    w.game.modules.get('animater').api.debug.fireRoundHere = () => {
      asked++;
      if (running) overlapped++;
      running++;
      return new Promise((done) => finish.push(() => { running--; done(true); }));
    };
    // The round finishes a few tenths of a second after it was asked: the chapter's polls see it end.
    const pause = w.hand.pause, waits = [];
    w.hand.pause = async (ms) => { waits.push(ms); if (ms === 100 && waits.filter((m) => m === 100).length % 3 === 0) finish.shift()?.(); return pause(ms); };
    const steps = chapterSteps(chapterById('fire-smoke-ice'), new Map(), w.ctx);
    for (const step of steps) await step.show(w.hand);
    assert.ok(asked > 5, `rounds were asked for (${asked})`);
    assert.equal(overlapped, 0, 'never a round asked for while the one before still ran');
    assert.ok(waits.includes(100), 'waited a tenth of a second at a time');
  } finally { w.restore(); }
});

test('a round that never ends is waited on only so long, and a round that throws is only noted', async () => {
  const src = readFileSync(new URL('../../scripts/tours/chapter-fire-smoke-ice.mjs', import.meta.url), 'utf8');
  assert.match(src, /const ROUND_WAIT = 8000;/);
  assert.match(src, /for \(let t = 0; !done && t < ROUND_WAIT; t \+= 100\) await hand\.pause\(100\);/);
  const w = fireWorld();
  try {
    w.game.modules.get('animater').api.debug.fireRoundHere = () => new Promise(() => {});
    let polls = 0;
    const pause = w.hand.pause;
    w.hand.pause = async (ms) => { if (ms === 100) polls++; return pause(ms); };
    const warn = console.warn;
    console.warn = () => {};
    try {
      const steps = chapterSteps(chapterById('fire-smoke-ice'), new Map(), w.ctx);
      await steps[0].show(w.hand);
      assert.ok(polls > 0 && polls % 80 === 0, `bounded at 80 polls a round (${polls})`);
      w.game.modules.get('animater').api.debug.fireRoundHere = () => { throw new Error('boom'); };
      await steps[0].show(w.hand);
    } finally { console.warn = warn; }
  } finally { w.restore(); }
});
