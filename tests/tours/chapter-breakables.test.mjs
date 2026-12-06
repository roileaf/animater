import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { BREAKABLES_STEPS } from '../../scripts/tours/chapter-breakables.mjs';
import { chapterSteps } from '../../scripts/shell/tour-chapter.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { Interrupted } from '../../scripts/ui/tour-engine.mjs';
import { fakeHand, fakeCanvas, assertCaptions, assertNoForbidden } from '../helpers/tour-chapter-checks.mjs';

const TIDY = 'Tidy up (Animater)', REPAIR = 'Repair broken props';
const HUD_BTN = '#tile-hud .animater-prop-break';
const BREACH = '[data-tool="animaterBreachWall"]', TIDY_TOOL = '[data-tool="animaterTidy"]';
// What writes outside the practice scene or makes a roll whose chat message outlives the tour.
const NEVER = /data-edges="model"|data-own-add|data-own-art|savePrefab|dropPrefab|placePrefab|animater-breakable-(all|none)/;

// The fake world with what this chapter touches: a drawn canvas showing the practice scene (its view records the pointer
// events; the tiles layer has a HUD), the Animater controls' buttons (Breach wall arms an aim that a press on the view
// ends; the Tidy up palette and the Repair confirm are DialogV2s found by their titles), a sheet on the scene and on
// every wall and tile made (every selector inside an open sheet answers; the wall's Repair button closes its sheet), and
// Animater's debug api, which records the ids it was given and marks the tile or wall broken. The GM's user flags are
// spied on.
function breakWorld({ systemId = 'pf2e' } = {}) {
  const w = fakeWorld({ systemId, values: { toolRepairProps: false, toolBreachWall: false } });
  const log = [], calls = [], flagWrites = [], renders = [], layers = [];
  const canvas = Object.assign(globalThis.canvas, fakeCanvas(), { scene: w.scene });
  canvas.dimensions.size = 100;
  const view = canvas.app.view, dispatch = view.dispatchEvent.bind(view);
  const state = { aim: false, hud: null, tidyPressed: 0 };
  view.dispatchEvent = (e) => {
    log.push(['view', e.type, e.button, e.shiftKey === true]);
    if (e.type === 'pointerdown' && state.aim) { state.aim = false; if (e.button === 0) calls.push(['breach']); }
    return dispatch(e);
  };
  canvas.tiles = {
    activate() { layers.push('tiles'); },
    hud: { bind(o) { state.hud = o; }, close() { state.hud = null; } },
  };
  canvas.tokens.activate = () => { layers.push('tokens'); };
  w.scene.tiles = [];
  w.scene.tiles.get = (id) => w.scene.tiles.find((t) => t.id === id);
  const deleted = [];
  w.scene.deleteEmbeddedDocuments = async (type, ids) => {
    deleted.push([type, ids]);
    if (type === 'Region') w.scene.regions = w.scene.regions.filter((d) => !ids.includes(d.id));
    return ids;
  };
  const sheets = [];
  const sheetOf = (id) => { const s = { id, rendered: false, async render() { s.rendered = true; return s; }, async close() { s.rendered = false; } }; sheets.push(s); return s; };
  w.scene.sheet = sheetOf('SceneConfig-practice');
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    for (const d of docs) { d.sheet = sheetOf(`${type}Config-${d.id}`); d.object = { document: d }; }
    if (type === 'Tile') w.scene.tiles.push(...docs);
    return docs;
  };
  const ids = () => new Set([...w.scene.tiles, ...w.scene.walls].map((d) => d.id));
  const tileOf = (id) => w.scene.tiles.find((t) => t.id === id), wallOf = (id) => w.scene.walls.find((d) => d.id === id);
  w.game.user.flags = { animater: { prefabs: [{ name: 'Inn' }], ownArt: [{ url: 'mine.webp' }] } };
  w.game.user.setFlag = async (...a) => { flagWrites.push(a); };
  w.game.user.unsetFlag = async (...a) => { flagWrites.push(a); };
  w.game.modules.get('animater').api.debug = {
    breakProp: (id, cause = {}) => { calls.push(['breakProp', id, cause]); const t = tileOf(id); if (t) { t.flags.animater.prop.broken = { at: 1 }; t.hidden = true; } return true; },
    breakWall: (id, cause = {}) => { calls.push(['breakWall', id, cause]); const d = wallOf(id); if (d) d.flags.animater.breakWall.broken = { at: 1 }; return true; },
    repairProps: () => {
      calls.push(['repairProps']);
      for (const t of w.scene.tiles) { delete t.flags.animater.prop.broken; t.hidden = false; }
      for (const d of w.scene.walls) if (d.flags.animater?.breakWall) delete d.flags.animater.breakWall.broken;
    },
  };
  // Dialogs: the palette comes on the Tidy up press, the confirm on its Repair button or the scene's.
  const dialog = (id, title) => { const d = { id, options: { window: { title } }, rendered: false, closes: 0, async close() { d.rendered = false; d.closes++; } }; return d; };
  const tidy = dialog('tidy-dialog', TIDY), confirm = dialog('repair-dialog', REPAIR);
  const show = (d) => { d.rendered = true; globalThis.foundry.applications.instances.set(d.id, d); };
  const element = (sel) => ({ value: '', checked: true, dataset: {}, click() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null });
  globalThis.document.querySelector = (sel) => {
    for (const d of [tidy, confirm]) if (sel.startsWith(`[id="${d.id}"]`)) return d.rendered ? element(sel) : null;
    const sheet = sheets.find((s) => sel.startsWith(`[id="${s.id}"]`));
    if (sheet) {
      if (!sheet.rendered) return null;
      if (sel.endsWith('[data-action="animater-repair-wall"]')) {
        const d = w.scene.walls.find((x) => x.sheet === sheet);
        return d?.flags.animater.breakWall?.broken ? element(sel) : null;
      }
      return element(sel);
    }
    if (sel.startsWith('#tile-hud')) return state.hud ? element(sel) : null;
    return element(sel);
  };
  globalThis.document.querySelectorAll = () => [];
  const { hand, did } = fakeHand();
  hand.click = async (sel) => {
    did.push(['click', sel]);
    log.push(['click', sel]);
    if (!globalThis.document.querySelector(sel)) throw new Error(`no ${sel}`);
    if (sel === BREACH) state.aim = true;
    if (sel === TIDY_TOOL) { state.tidyPressed++; show(tidy); }
    if (sel === `[id="${tidy.id}"] button[data-action="toolRepairProps"]`) { tidy.rendered = false; show(confirm); }
    if (sel.endsWith('[data-action="animater-repair-props"]')) show(confirm);
    if (sel === `[id="${confirm.id}"] button[data-action="yes"]`) { confirm.rendered = false; w.game.modules.get('animater').api.debug.repairProps(); calls.push(['confirmed']); }
    if (sel === HUD_BTN && state.hud) {
      const t = state.hud.document;
      if (t.flags.animater.prop.broken) { delete t.flags.animater.prop.broken; t.hidden = false; calls.push(['hudBack', t.id]); } else { t.flags.animater.prop.broken = { at: 1 }; t.hidden = true; calls.push(['hudBreak', t.id]); }
    }
    if (sel.endsWith('[data-action="animater-repair-wall"]')) {
      const s = sheets.find((x) => sel.startsWith(`[id="${x.id}"]`)), d = w.scene.walls.find((x) => x.sheet === s);
      if (d) { delete d.flags.animater.breakWall.broken; calls.push(['wallRepaired', d.id]); }
      s.rendered = false;
    }
  };
  const ui = { controls: { render: async (o) => { renders.push(o); } }, notifications: { info() {}, warn() {} } };
  const savedUi = Object.getOwnPropertyDescriptor(globalThis, 'ui');
  Object.defineProperty(globalThis, 'ui', { value: ui, configurable: true, writable: true });
  const restore = () => { if (savedUi) Object.defineProperty(globalThis, 'ui', savedUi); else delete globalThis.ui; w.restore(); };
  const tagged = (list, tag) => list.filter((d) => d.flags?.animater?.tourPiece === tag);
  return { ...w, canvas, log, calls, deleted, flagWrites, renders, layers, state, sheets, tidy, confirm, hand, did, ids, tagged, restore };
}
const clicksOf = (w) => w.did.filter(([n]) => n === 'click').map(([, s]) => s);

test('breakables claims its tools and surfaces, without wall.burst', () => {
  const chapter = chapterById('breakables');
  assert.equal(chapter.steps, BREAKABLES_STEPS);
  assert.deepEqual([...chapter.claims.tools], ['toolRepairProps', 'toolBreachWall']);
  assert.deepEqual([...chapter.claims.surfaces], ['scene.breaking', 'tile.prop', 'wall.breakable', 'hud.propBreak', 'door.rightClick']);
  assert.ok(chapterById('animals').claims.surfaces.includes('wall.burst'), 'wall.burst goes with doorBurst, in Animals');
  assert.deepEqual(BREAKABLES_STEPS.map((s) => s.kind), ['show', ...Array(11).fill('setup')]);
  assert.ok(Object.isFrozen(BREAKABLES_STEPS) && BREAKABLES_STEPS.every(Object.isFrozen));
  assert.equal(BREAKABLES_STEPS[4].explainOnly, true, 'the door stats need a real Strike');
  assertCaptions(BREAKABLES_STEPS);
});

for (const systemId of ['pf2e', 'dnd5e']) {
  test(`its steps run twice on ${systemId}, writing only through ctx and the practice scene`, async () => {
    const w = breakWorld({ systemId });
    try {
      const steps = chapterSteps(chapterById('breakables'), new Map(), w.ctx);
      for (const step of steps) for (let i = 0; i < 2; i++) await step.show(w.hand);
      assert.deepEqual(w.world, [], 'no real document is written');
      assert.deepEqual(w.flagWrites, [], "the GM's user flags are never written");
      assert.deepEqual(w.sets.map(([k]) => k).sort(), ['toolBreachWall', 'toolRepairProps'], 'only the two buttons, through ctx.set');
      assert.deepEqual([w.scene.flags.animater.breakableProps, w.scene.flags.animater.breakWalls, w.scene.flags.animater.propMissChance], [true, true, 25]);
      const made = w.ids();
      const hits = w.calls.filter(([n]) => n === 'breakProp' || n === 'breakWall');
      assert.ok(hits.length >= 10, 'props, doors, the window and the wall broken');
      for (const [n, id] of hits) assert.ok(made.has(id), `${n} on a practice piece (${id})`);
      for (const tag of ['room-n', 'room-w', 'door', 'window']) assert.equal(w.tagged(w.scene.walls, tag).length, 1, `one ${tag} wall`);
      for (const tag of ['room-e', 'room-s']) assert.equal(w.tagged(w.scene.walls, tag).length, 2, `${tag} in two pieces round its opening`);
      for (const tag of ['barrel', 'bottle', 'crate', 'brazier', 'statue']) assert.equal(w.tagged(w.scene.tiles, tag).length, 1, `one ${tag}`);
      const [statue] = w.tagged(w.scene.tiles, 'statue');
      assert.deepEqual([statue.width, statue.height, statue.flags.animater.prop.style], [100, 200, 'topple']);
      // The causes the brief names.
      const [barrel] = w.tagged(w.scene.tiles, 'barrel'), [door] = w.tagged(w.scene.walls, 'door'), [win] = w.tagged(w.scene.walls, 'window'), [west] = w.tagged(w.scene.walls, 'room-w');
      const [brazier] = w.tagged(w.scene.tiles, 'brazier');
      assert.ok(hits.some(([n, id, c]) => n === 'breakProp' && id === barrel.id && c.damageType === 'fire'));
      assert.ok(hits.some(([n, id, c]) => n === 'breakProp' && id === brazier.id && c.kind === 'shove'));
      assert.ok(hits.some(([n, id, c]) => n === 'breakWall' && id === win.id && c.damageType === 'piercing'));
      assert.ok(hits.some(([n, id, c]) => n === 'breakWall' && id === west.id && c.kind === 'breach'));
      assert.ok(hits.some(([n, id, c]) => n === 'breakWall' && id === door.id && c.kind === 'smash'));
      assert.ok(w.calls.some(([n]) => n === 'breach'), 'Breach wall breached with a click on the view');
      assert.ok(w.calls.some(([n, id]) => n === 'hudBreak' && id === barrel.id) && w.calls.some(([n, id]) => n === 'hudBack' && id === barrel.id), 'the HUD hammer breaks and puts back');
      assert.ok(w.calls.some(([n, id]) => n === 'wallRepaired' && id === door.id), "the door's own Repair");
      assert.ok(w.calls.filter(([n]) => n === 'confirmed').length >= 2, 'Tidy up and the scene Repair both confirmed');
      assert.ok(w.log.some(([n, type, button, shift]) => n === 'view' && type === 'pointerdown' && button === 2 && shift), "the GM's Shift+right-click on the door");
      assert.equal(brazier.hidden, false, 'shown again');
      assert.ok(w.layers.includes('tiles') && w.layers.at(-1) === 'tokens', 'back on the tokens layer');
      // The forms: the scene's switches, the tile's choices, the door's, the window's and the wall's.
      const chosen = w.did.filter(([n]) => n === 'choose').map(([, s, v]) => `${s.replace(/^\[id="[^"]+"\] /, '')}=${v}`);
      for (const pair of ['fieldset[data-animater-prop] select[name="flags.animater.prop.material"]=glass', 'fieldset[data-animater-prop] select[name="flags.animater.prop.contents"]=powder',
        'fieldset[data-animater-prop] select[name="flags.animater.prop.contents"]=wine', 'fieldset[data-animater-prop] select[name="flags.animater.prop.tips"]=yes',
        'fieldset[data-animater-break-wall] select[name="flags.animater.breakWall.material"]=reinforced', 'fieldset[data-animater-break-wall] select[name="flags.animater.breakWall.spells"]=no',
        'fieldset[data-animater-break-wall] select[name="flags.animater.breakWall.windowMaterial"]=glass', 'fieldset[data-animater-break-wall] select[name="flags.animater.breakWall.wallMaterial"]=brick']) assert.ok(chosen.includes(pair), pair);
      const pointed = w.did.filter(([n]) => n === 'moveTo').length;
      assert.ok(pointed > 20, 'the hand points along the rows');
      assert.ok(w.did.some(([n, s]) => n === 'tick' && /breakableProps/.test(s)), 'Breakable props ticked in the form');
      // Every sheet, dialog and HUD put away.
      assert.ok(w.sheets.every((s) => !s.rendered), 'every sheet closed');
      assert.deepEqual([w.tidy.rendered, w.confirm.rendered, w.state.hud, w.state.aim], [false, false, null, false]);
      assertNoForbidden(w.did);
      for (const [name, sel] of w.did) if (['click', 'tick', 'choose'].includes(name) && typeof sel === 'string') assert.doesNotMatch(sel, NEVER, `${name} on ${sel}`);
    } finally { w.restore(); }
  });
}

test('the PF2e door step is left out off PF2e', () => {
  const count = (systemId) => {
    const w = fakeWorld({ systemId });
    try { return chapterSteps(chapterById('breakables'), new Map(), {}).length; } finally { w.restore(); }
  };
  assert.equal(count('dnd5e'), count('pf2e') - 1);
  assert.equal(count('pf2e'), 12);
});

test('the Breach wall aim and the confirms are tracked', async () => {
  const w = breakWorld();
  try {
    const press = w.hand.click;
    const before = {};
    w.hand.click = async (sel) => { if ([BREACH, TIDY_TOOL].includes(sel) || sel.endsWith('animater-repair-props"]')) before[sel] ??= [...w.tracked]; return press(sel); };
    // A Stop while the step sleeps between the press and the click (its finally runs only when the pause wakes): what
    // the runner held before the press cancels the aim with a right press on the view.
    const pause = w.hand.pause;
    let armedNow = false, wake = null;
    w.hand.pause = (...a) => (armedNow && !wake ? new Promise((_, reject) => { wake = reject; }) : pause(...a));
    w.hand.click = ((press) => async (sel) => { await press(sel); if (sel === BREACH) armedNow = true; })(w.hand.click);
    const run = BREAKABLES_STEPS[9].show(w.hand, w.ctx);
    for (let i = 0; i < 50 && !wake; i++) await new Promise((r) => setImmediate(r));
    assert.ok(before[BREACH] && wake, 'Breach wall pressed, the step asleep');
    assert.equal(w.state.aim, true);
    for (const c of before[BREACH]) await c.close?.();
    assert.equal(w.state.aim, false, 'a closer is with the runner before Breach wall is pressed');
    assert.ok(w.log.some(([n, type, button]) => n === 'view' && type === 'pointerdown' && button === 2), 'cancelled with a right press on the view');
    wake(new Error('stopped'));
    await assert.rejects(run, /stopped/);
    w.hand.pause = pause;
    await BREAKABLES_STEPS[10].show(w.hand, w.ctx);
    assert.ok(before[TIDY_TOOL], 'Tidy up pressed');
    w.tidy.rendered = true; w.confirm.rendered = true;
    for (const c of before[TIDY_TOOL]) await c.close?.();
    assert.deepEqual([w.tidy.rendered, w.confirm.rendered], [false, false], 'a closer is with the runner before Tidy up is pressed');
    assert.ok(w.tracked.includes(w.tidy) && w.tracked.includes(w.confirm), 'the palette and the confirm themselves are tracked');
    await BREAKABLES_STEPS[11].show(w.hand, w.ctx);
    assert.ok(Object.keys(before).some((s) => s.endsWith('animater-repair-props"]')), "the scene's Repair pressed");
    assert.ok(w.tracked.includes(w.scene.sheet), 'the scene sheet is tracked');
  } finally { w.restore(); }
});

test("the GM's own Tidy up palette is left alone", async () => {
  const w = breakWorld();
  try {
    w.tidy.rendered = true;
    globalThis.foundry.applications.instances.set(w.tidy.id, w.tidy);
    await BREAKABLES_STEPS[10].show(w.hand, w.ctx);
    assert.equal(w.state.tidyPressed, 0, 'not pressed while theirs is open');
    assert.ok(!clicksOf(w).some((s) => s.startsWith(`[id="${w.tidy.id}"]`)), 'none of its buttons pressed');
    assert.equal(w.tidy.rendered, true, 'theirs stays open');
  } finally { w.restore(); }
});

test('no real door roll is made', async () => {
  const w = breakWorld();
  try {
    await runTwice(BREAKABLES_STEPS, w.hand, w.ctx);
    for (const sel of clicksOf(w)) {
      if (/name="flags\.animater\.breakWall\./.test(sel)) continue;
      assert.doesNotMatch(sel, /forceOpen|pickLock|attack/i, sel);
    }
    // The door's right press always carries Shift (without it a right-click is a Force open for a player).
    for (const [n, type, button, shift] of w.log) if (n === 'view' && type === 'pointerdown' && button === 2 && !shift) assert.fail('a right press without Shift');
  } finally { w.restore(); }
});

test('off the practice scene nothing touches the map, a tool, a prop or a scene', async () => {
  const w = breakWorld();
  try {
    w.canvas.scene = { id: 'the-gms-own', update: async () => { throw new Error("the GM's scene is never written"); } };
    for (const s of BREAKABLES_STEPS) {
      const from = w.did.length;
      await s.show(w.hand, w.ctx);
      assert.ok(w.did.slice(from).some(([n, ms]) => n === 'pause' && ms >= 2000), 'the caption still gets its moment');
    }
    assert.equal(w.canvas.app.view.dispatched.length, 0, 'no gesture');
    assert.ok(!clicksOf(w).some((s) => s.startsWith('[data-tool=')), 'no tool pressed');
    assert.deepEqual(w.calls, [], 'nothing broken or repaired');
    assert.deepEqual(w.made, []);
    assert.deepEqual(w.sets, []);
  } finally { w.restore(); }
});

// The practice room's middle square in the fake scene (its box 1900..2700 by 500..1100, past the 300, 200 corner).
const MIDDLE = { x: 2300, y: 800 };
// Every break asked of the debug api as the field stood then: Aria's place and hold, and Brute's.
function watchBreaks(w) {
  const seen = [], debug = w.game.modules.get('animater').api.debug;
  for (const name of ['breakProp', 'breakWall']) {
    const own = debug[name];
    debug[name] = (id, cause = {}) => {
      seen.push({ name, id, cause, held: w.aria.object.controlled, aria: [w.aria.x, w.aria.y], brute: [w.brute.x, w.brute.y] });
      return own(id, cause);
    };
  }
  return seen;
}

test('the room is a closed painted building with its roof', async () => {
  const w = breakWorld();
  try {
    await BREAKABLES_STEPS[1].show(w.hand, w.ctx);
    assert.ok(w.scene.walls.every((d) => d.flags.animater.material === 'timber'), 'painted timber walls');
    assert.ok(w.tagged(w.scene.walls, 'door')[0].flags.animater.door, 'a painted door');
    assert.ok(w.tagged(w.scene.walls, 'window')[0].flags.animater.window, 'a painted window');
    assert.deepEqual((w.scene.flags.animater.roofs ?? []).map((r) => r.id), ['tour-room'], 'its painted roof, once');
    assert.equal(w.aria.object.controlled, false, 'the scene switches step leaves the roofed building as it stands from outside');
  } finally { w.restore(); }
});

test('every break plays with Aria stood inside the room and held, so its roof is out of the way', async () => {
  const w = breakWorld();
  try {
    const seen = watchBreaks(w);
    for (const s of BREAKABLES_STEPS) await s.show(w.hand, w.ctx);
    assert.ok(seen.length >= 10, `breaks seen (${seen.length})`);
    for (const b of seen) {
      assert.ok(b.held, `${b.name} ${b.id}: Aria held`);
      assert.deepEqual(b.aria, [MIDDLE.x, MIDDLE.y], `${b.name} ${b.id}: Aria on the room's middle square`);
    }
  } finally { w.restore(); }
});

test('the creature slammed into a wall: Brute charges the west wall from outside and it breaches where he struck', async () => {
  const w = breakWorld();
  try {
    const seen = watchBreaks(w);
    await BREAKABLES_STEPS[6].show(w.hand, w.ctx);
    const [west] = w.tagged(w.scene.walls, 'room-w');
    const breach = seen.find((b) => b.id === west.id);
    assert.equal(breach.cause.kind, 'breach');
    // Brute's square is the one west of the wall, on the room's middle row: his centre is where the breach is aimed.
    assert.deepEqual(breach.brute, [1800, 800], 'Brute beside the west wall when it breaks');
    assert.deepEqual(breach.cause.at, { x: 1850, y: 850 }, 'aimed from his side');
    assert.ok(Math.abs(breach.cause.at.x - west.c[0]) <= 100, 'within the breach reach of the wall');
    await BREAKABLES_STEPS[7].show(w.hand, w.ctx);
    assert.deepEqual([w.brute.x, w.brute.y], [1500, 800], 'the next stage puts him back');
  } finally { w.restore(); }
});

test('each step starts from a mended room', async () => {
  const w = breakWorld();
  try {
    await BREAKABLES_STEPS[6].show(w.hand, w.ctx);
    assert.ok(w.scene.walls.some((d) => d.flags.animater.breakWall?.broken), 'step 7 leaves things broken');
    const repairs = w.calls.filter(([n]) => n === 'repairProps').length;
    await BREAKABLES_STEPS[1].show(w.hand, w.ctx);
    assert.equal(w.calls.filter(([n]) => n === 'repairProps').length, repairs + 1, 'the stage repaired');
    assert.ok(!w.scene.walls.some((d) => d.flags.animater.breakWall?.broken) && !w.scene.tiles.some((t) => t.flags.animater.prop.broken));
    await BREAKABLES_STEPS[1].show(w.hand, w.ctx);
    assert.equal(w.calls.filter(([n]) => n === 'repairProps').length, repairs + 1, 'nothing broken: no repair');
  } finally { w.restore(); }
});

test('a Breach wall aim a cut step left armed is cancelled by the next stage', async () => {
  const w = breakWorld();
  try {
    let n = 0;
    const pause = w.hand.pause;
    // Next right after Breach wall is pressed: the next step's stage runs while the cut step still sleeps, and the cut
    // step's late finally no longer counts.
    w.hand.click = ((press) => async (sel) => { await press(sel); if (sel === BREACH) n = 1; })(w.hand.click);
    w.hand.pause = async (...a) => {
      if (n !== 1) return pause(...a);
      n = 2;
      assert.equal(w.state.aim, true);
      await BREAKABLES_STEPS[0].show(w.hand, w.ctx);
      assert.equal(w.state.aim, false, 'the next stage cancelled it');
      throw new Error('cut');
    };
    await assert.rejects(BREAKABLES_STEPS[9].show(w.hand, w.ctx), /cut/);
    assert.equal(w.state.aim, false);
    assert.equal(w.log.filter(([k, type, button]) => k === 'view' && type === 'pointerdown' && button === 2).length, 1, 'cancelled once: the late finally leaves it');
  } finally { w.restore(); }
});

// ---- fix round 1
test('a config sheet is with the runner before it draws: a Stop mid-render still closes it', async () => {
  const w = breakWorld();
  try {
    await BREAKABLES_STEPS[0].show(w.hand, w.ctx);
    const [door] = w.tagged(w.scene.walls, 'door');
    const sheet = door.sheet;
    let finish = null;
    sheet.render = () => new Promise((resolve) => { finish = () => { sheet.rendered = true; resolve(sheet); }; });
    const run = BREAKABLES_STEPS[3].show(w.hand, w.ctx);
    for (let i = 0; i < 50 && !finish; i++) await new Promise((r) => setImmediate(r));
    assert.ok(finish, 'the door config is drawing');
    const closers = [...w.tracked];
    finish();
    // Stop: the runner closes what it held while the sheet drew (openSheet tracks it only after the render).
    assert.ok(!closers.includes(sheet), 'openSheet had not tracked it yet');
    for (const c of closers) await c?.close?.();
    assert.equal(sheet.rendered, false, 'the door config closed');
    await run.catch(() => {});
  } finally { w.restore(); }
});

test("the stage takes the Decorations brush strokes off the field, keeping tour pieces and the GM's regions", async () => {
  const w = breakWorld();
  try {
    await w.scene.createEmbeddedDocuments('Region', [
      { name: 'Decorations', flags: { animater: { decor: { on: true, brushed: [{ kind: 'oak' }] } } } },
      { name: 'Animater practice meadow', flags: { animater: { decor: { on: true }, tourPiece: 'meadow' } } },
      { name: "The GM's weather", flags: { animater: { weather: 'rain' } } },
    ]);
    await BREAKABLES_STEPS[0].show(w.hand, w.ctx);
    // (Besides them, the practice room's own floor and roof regions, made by the stage: tour pieces too.)
    assert.deepEqual(w.scene.regions.map((r) => r.name).sort(), ['Animater practice meadow', 'Practice building floor', 'Practice roof', "The GM's weather"]);
    assert.equal(w.deleted.length, 1);
  } finally { w.restore(); }
});

test('the repair, the presses on the map and the aim cancel wait for the practice scene', async () => {
  const w = breakWorld();
  try {
    await BREAKABLES_STEPS[6].show(w.hand, w.ctx);
    // The scene changes while the stage makes its pieces: no repairProps on whatever is on screen then.
    const make = w.scene.createEmbeddedDocuments, gm = { id: 'the-gms-own' };
    w.scene.createEmbeddedDocuments = async (...a) => make(...a);
    const before = w.calls.filter(([n]) => n === 'repairProps').length;
    const place = w.canvas.dimensions;
    w.canvas.animatePan = async () => {};
    const field = w.scene.walls;
    Object.defineProperty(w.scene, 'walls', { configurable: true, get() { w.canvas.scene = gm; return field; } });
    await BREAKABLES_STEPS[1].show(w.hand, w.ctx);
    assert.equal(w.calls.filter(([n]) => n === 'repairProps').length, before, 'no repair off the practice scene');
    Object.defineProperty(w.scene, 'walls', { configurable: true, writable: true, value: field });
    w.canvas.scene = w.scene;
    w.canvas.dimensions = place;
    // The scene changes while the hand travels to the door: no right press.
    const presses = () => w.log.filter(([k, type]) => k === 'view' && type === 'pointerdown').length;
    let n = presses();
    w.hand.moveTo = async () => { w.canvas.scene = gm; };
    await BREAKABLES_STEPS[8].show(w.hand, w.ctx);
    assert.equal(presses(), n, 'no press once the scene changed');
    // Breach wall: the scene changes on the way to the wall: no left press, and no right press to cancel either (a
    // scene change tears the aim down by itself).
    w.canvas.scene = w.scene;
    n = presses();
    await BREAKABLES_STEPS[9].show(w.hand, w.ctx);
    assert.equal(presses(), n, 'no press off the practice scene');
  } finally { w.restore(); }
});

test('the Tile HUD step cut short gives the tokens layer back only while the play is still on', async () => {
  const step = BREAKABLES_STEPS.find((s) => /Tile HUD's hammer/.test(s.say));
  for (const [stopped, back] of [[false, true], [true, false]]) {
    const w = breakWorld();
    try {
      // ctx.hold throws once the play has stopped (tour-chapter's alive guard): the GM may be on their own scene by then.
      w.ctx.hold = () => { if (stopped) throw new Interrupted(); };
      const pause = w.hand.pause;
      w.hand.pause = async (ms) => { if (ms === 1500) throw new Interrupted(); return pause(ms); };
      await assert.rejects(step.show(w.hand, w.ctx), Interrupted);
      assert.equal(w.layers.includes('tokens'), back, stopped ? 'the GM\'s active layer is left alone' : 'the tokens layer back');
      assert.equal(w.state.hud, null, 'the HUD is closed either way');
    } finally { w.restore(); }
  }
});
