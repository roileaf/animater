import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chapterById } from '../../scripts/tours/chapters.mjs';
import { DECORATIONS_STEPS } from '../../scripts/tours/chapter-decorations.mjs';
import { rememberedChoices, restoreChoices, setBrushLift, brushChoices } from '../../scripts/ui/decor-brush-bar.mjs';
import { fakeWorld, runTwice } from '../helpers/tour-world.mjs';
import { fakeHand, fakeCanvas, assertCaptions, assertNoForbidden, withGlobals } from '../helpers/tour-chapter-checks.mjs';

const BAR = '#an-decor-brush';
const TOOL = '[data-tool="animaterDecorate"]';
const CLOSE = `${BAR} .an-db-close`;
const PANEL = '.an-region-panel';
const PANEL_CLOSE = `${PANEL} .an-rp-close[aria-label="Close"]`;
const BRUSH = `${PANEL} [data-decor-brush]`;
const REPAIR = `${PANEL} [data-decor-repair]`;
const SEARCH = `${BAR} .an-db-search`;
const LIFT = `${BAR} [data-decor-mode="lift"]`, LAY = `${BAR} [data-decor-mode="lay"]`;
// What writes outside the practice scene (Global Constraints, "Never press").
const NEVER = /data-edges="model"|data-own-add|data-own-art|savePrefab|dropPrefab|placePrefab|data-build-map|Read the whole map/;

// The fake world with what this chapter touches: a drawn canvas showing the practice scene (its view records the pointer
// events), the Animater controls with the Map painting button and the bar it opens (every selector inside the bar answers
// while it is open; its close button puts it away), a sheet on every region made (its panel button opens the floated
// region panel, whose own brush button opens the bar locked to the region and whose Repair button opens a DialogV2
// confirm titled "Repair decorations"), and Animater's debug api (decorKeys, breakDecor). A GM with their own pictures and
// prefabs: their user flags, the file picker and localStorage are spied on. `log` holds the hand's clicks and the view's
// events in order.
function decorWorld({ values = {} } = {}) {
  const w = fakeWorld({ values: { mapMaking: false, toolDecorate: false, ...values } });
  const canvas = Object.assign(globalThis.canvas, fakeCanvas(), { scene: w.scene, level: { id: 'level1' } });
  const log = [];
  const view = canvas.app.view, dispatch = view.dispatchEvent.bind(view);
  view.dispatchEvent = (e) => { log.push(['view', e.type, e.shiftKey === true, brushChoices().lift === true]); return dispatch(e); };
  const deleted = [];
  w.scene.tiles = [];
  w.scene.deleteEmbeddedDocuments = async (type, ids) => {
    deleted.push([type, ids]);
    const key = { Region: 'regions', Wall: 'walls', Tile: 'tiles' }[type];
    if (key) w.scene[key] = w.scene[key].filter((d) => !ids.includes(d.id));
    return ids;
  };
  const sheets = [];
  const sheetOf = (id) => { const s = { id, rendered: false, async render() { s.rendered = true; return s; }, async close() { s.rendered = false; } }; sheets.push(s); return s; };
  const make = w.scene.createEmbeddedDocuments;
  w.scene.createEmbeddedDocuments = async (type, data) => {
    const docs = await make.call(w.scene, type, data);
    for (const d of docs) d.sheet = sheetOf(`${type}Config-${d.id}`);
    return docs;
  };
  const flagWrites = [], picker = [], stored = [], renders = [], keys = [], calls = [], events = [];
  w.game.user.flags = { animater: { prefabs: [{ name: 'Inn', items: [] }], ownArt: [{ what: 'decor', url: 'mine.webp' }] } };
  w.game.user.getFlag = (scope, key) => w.game.user.flags[scope]?.[key];
  w.game.user.setFlag = async (...args) => { flagWrites.push(args); };
  w.game.user.unsetFlag = async (...args) => { flagWrites.push(args); };
  class FilePicker { constructor(...a) { picker.push(['new', ...a]); } static upload(...a) { picker.push(['upload', ...a]); } browse() { picker.push(['browse']); } }
  globalThis.foundry.applications.apps = { FilePicker };
  w.game.modules.get('animater').api.debug = {
    decorKeys: (id) => { calls.push(['decorKeys', id]); return [{ key: 'oak:1', kind: 'oak', x: 500, y: 500 }]; },
    breakDecor: (id, key) => { calls.push(['breakDecor', id, key]); return true; },
  };
  // The Repair decorations confirm: a DialogV2 found by its title.
  const repair = { id: 'repair-dialog', options: { window: { title: 'Repair decorations' } }, rendered: false, closes: 0, async close() { repair.rendered = false; repair.closes++; } };
  const state = { bar: false, panel: false, region: null };
  const element = (sel) => ({
    value: '', dataset: {},
    click() {
      if (sel === CLOSE) state.bar = false;
      if (sel === TOOL) state.bar = !state.bar;
      if (sel === PANEL_CLOSE) state.panel = false;
    },
    dispatchEvent(e) { events.push([sel, e.type, e.key, e.ctrlKey === true]); return true; },
    getAttribute: (name) => (name === 'data-decor-kind' ? 'rock' : null),
    focus() {}, scrollIntoView() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }), closest: () => null,
  });
  globalThis.document.querySelector = (sel) => {
    if (sel.startsWith(BAR)) return state.bar ? element(sel) : null;
    if (sel.startsWith(PANEL)) return state.panel ? element(sel) : null;
    if (sel.startsWith(`[id="${repair.id}"]`)) return repair.rendered ? element(sel) : null;
    const sheet = sheets.find((s) => sel.startsWith(`[id="${s.id}"]`));
    if (sheet) return sheet.rendered ? element(sel) : null;
    return element(sel);
  };
  globalThis.document.querySelectorAll = () => [];
  const { hand, did } = fakeHand();
  // The engine's hand clicks the element it finds (a missing one ends the step).
  hand.click = async (sel) => {
    did.push(['click', sel]);
    log.push(['click', sel]);
    const el = globalThis.document.querySelector(sel);
    if (!el) throw new Error(`no ${sel}`);
    const opener = sheets.find((s) => s.rendered && sel === `[id="${s.id}"] [data-animater-open-panel]`);
    if (opener) { state.region = w.scene.regions.find((r) => r.sheet === opener) ?? null; state.panel = true; }
    if (sel === BRUSH) state.bar = true;
    if (sel === LIFT) setBrushLift(true);
    if (sel === LAY) setBrushLift(false);
    if (sel === REPAIR) { repair.rendered = true; globalThis.foundry.applications.instances.set(repair.id, repair); }
    if (sel === `[id="${repair.id}"] button[data-action="yes"]`) { repair.rendered = false; calls.push(['repaired']); }
    el.click();
  };
  const extra = {
    ui: { controls: { render: async (o) => { renders.push(o); } }, notifications: { info() {}, warn() {} } },
    localStorage: { setItem: (...a) => { stored.push(a); }, getItem: () => null },
    window: { dispatchEvent: (e) => { keys.push(e); return true; } },
  };
  const saved = Object.fromEntries(Object.keys(extra).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const [k, v] of Object.entries(extra)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  const restore = () => {
    for (const k of Object.keys(extra)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
    w.restore();
  };
  const meadows = () => w.scene.regions.filter((r) => r.flags?.animater?.tourPiece === 'meadow');
  return { ...w, canvas, log, deleted, sheets, flagWrites, picker, stored, renders, keys, calls, events, repair, state, hand, did, meadows, restore };
}
const clicksOf = (w) => w.did.filter(([n]) => n === 'click').map(([, s]) => s);

test('decorations claims the decor section and is show then setup', () => {
  const chapter = chapterById('decorations');
  assert.equal(chapter.steps, DECORATIONS_STEPS);
  assert.deepEqual([...chapter.claims.regionSections], ['decor']);
  assert.deepEqual(DECORATIONS_STEPS.map((s) => s.kind), ['show', 'setup', 'setup', 'setup', 'setup', 'setup', 'setup']);
  for (const s of DECORATIONS_STEPS) assert.equal(typeof s.show, 'function');
  assert.ok(Object.isFrozen(DECORATIONS_STEPS) && DECORATIONS_STEPS.every(Object.isFrozen));
  assert.equal(DECORATIONS_STEPS[4].explainOnly, true, 'Lift from map is only explained: the field has no picture');
  assertCaptions(DECORATIONS_STEPS);
});

test('its steps run twice writing only through ctx and the practice scene', async () => {
  const w = decorWorld();
  const before = rememberedChoices();
  try {
    await runTwice(DECORATIONS_STEPS, w.hand, w.ctx);
    assert.deepEqual(w.world, [], 'no real document is written');
    assert.deepEqual(w.flagWrites, [], "the GM's user flags (prefabs, own pictures) are never written");
    assert.deepEqual(w.picker, [], 'no file picker');
    assert.deepEqual(w.stored, [], 'nothing in localStorage');
    assert.ok(w.sets.some(([k, v]) => k === 'mapMaking' && v === true), 'map making turned on through ctx.set');
    assert.ok(w.sets.some(([k, v]) => k === 'toolDecorate' && v === true), 'the hidden button shown through ctx.set');
    assert.equal(w.scene.flags.animater.breakableProps, true, "the practice scene's Breakable props on");
    const meadows = w.meadows();
    assert.equal(meadows.length, 1, 'one meadow region, made once');
    assert.equal(meadows[0].name, 'Animater practice meadow');
    assert.equal(meadows[0].flags.animater.floor, 'grass');
    assert.equal(meadows[0].flags.animater.decor.on, true);
    assert.equal(meadows[0].flags.animater.decor.where, 'surface');
    assert.ok(w.calls.some(([n, id]) => n === 'breakDecor' && id === meadows[0].id), 'breakDecor on the meadow');
    assert.ok(w.calls.some(([n]) => n === 'repaired'), 'the repair confirmed');
    // The bar: places, search and Enter on the search itself, a Ctrl-click mix, sliders, turns, break rows, Lift's choices.
    const clicks = clicksOf(w);
    for (const sel of [`${BAR} [data-tab="decor"]`, LAY, LIFT, `${BAR} [data-kind="barrel"]`, `${BAR} [data-turn="right"]`, `${BAR} [data-turn="random"]`,
      `${BAR} [data-lift-stands="tree"]`, `${BAR} [data-lift-tree="pine"]`, `${BAR} [data-lift-breaks="plant"]`, `${BAR} [data-lift-stands="waist"]`, `${BAR} [data-lift-breaks="wood"]`,
      `${PANEL} .an-rp-seg[aria-label="Where"] button[data-value="cave"]`, `${PANEL} .an-rp-seg[aria-label="Where"] button[data-value="surface"]`,
      `${PANEL} [data-decor-kind="rock"]`, BRUSH, REPAIR, `${PANEL} button[role="switch"][aria-label="Decorations can break"][aria-checked="false"]`]) assert.ok(clicks.includes(sel), sel);
    const chosen = w.did.filter(([n]) => n === 'choose').map(([, s, v]) => `${s}=${v}`);
    for (const place of ['town', 'indoor', 'water', 'cave', 'surface']) assert.ok(chosen.includes(`${BAR} [data-place]=${place}`), place);
    for (const pair of [`${BAR} [data-slider="thick"]=2`, `${BAR} [data-slider="scale"]=1.6`, `${BAR} [data-slider="tall"]=1.5`, `${BAR} [data-prop="material"]=glass`, `${BAR} [data-prop="contents"]=wine`,
      `${BAR} [data-prop="material"]=`, `${BAR} [data-prop="contents"]=`, `${PANEL} input[aria-label="How dense"]=1.2`, `${PANEL} input[aria-label="Size"]=1.4`, `${PANEL} input[aria-label="Height"]=1.3`]) assert.ok(chosen.includes(pair), pair);
    assert.ok(w.did.some(([n, s, v]) => n === 'type' && s === SEARCH && v === 'tree'), 'tree typed in the search');
    assert.ok(w.events.some(([s, type, key]) => s === SEARCH && type === 'keydown' && key === 'Enter'), 'Enter on the search, where it listens');
    assert.ok(w.events.some(([s, type, , ctrl]) => s === `${BAR} [data-kind="birch"]` && type === 'click' && ctrl), 'birch Ctrl-clicked into the mix');
    assert.ok(!w.keys.some((e) => e.key === 'Escape'), 'Escape is never sent (it is Stop)');
    assert.ok(w.log.some(([n, type, shift]) => n === 'view' && type === 'pointerdown' && shift), 'a Shift-stroke rubs out');
    assert.equal(w.state.bar, false, 'the bar is put away');
    assert.equal(w.state.panel, false, 'the panel is closed');
    assertNoForbidden(w.did);
    for (const [name, sel] of w.did) if (['click', 'tick', 'choose'].includes(name) && typeof sel === 'string') assert.doesNotMatch(sel, NEVER, `${name} on ${sel}`);
  } finally { restoreChoices(before); w.restore(); }
});

test('no canvas gesture while Lift from map is picked', async () => {
  const w = decorWorld();
  try {
    await runTwice(DECORATIONS_STEPS, w.hand, w.ctx);
    let lifting = false, seen = 0;
    for (const entry of w.log) {
      if (entry[0] === 'click' && entry[1] === LIFT) { lifting = true; seen++; }
      if (entry[0] === 'click' && entry[1] === LAY) lifting = false;
      if (lifting) assert.ok(!(entry[0] === 'view' && entry[1] === 'pointerdown'), 'no press on the map with Lift picked');
    }
    assert.ok(seen >= 2, 'Lift was picked on each run');
  } finally { w.restore(); }
});

test('the Repair decorations confirm is tracked', async () => {
  const w = decorWorld();
  try {
    const press = w.hand.click;
    let before = null;
    w.hand.click = async (sel) => { if (sel === REPAIR) before = [...w.tracked]; return press(sel); };
    await DECORATIONS_STEPS[6].show(w.hand, w.ctx);
    // What the runner held before the press closes a confirm that came after it (a Stop in between).
    assert.ok(before, 'Repair was pressed');
    w.repair.rendered = true;
    for (const c of before) await c.close?.();
    assert.equal(w.repair.rendered, false, 'a closer is with the runner before Repair is pressed');
    assert.ok(w.tracked.includes(w.repair), 'the confirm itself is tracked');
    assert.equal(w.repair.rendered, false);
    // A confirm still open when the runner stops (its step cut): the closers close it.
    w.repair.rendered = true;
    for (const c of w.tracked.filter((t) => typeof t?.close === 'function')) await c.close();
    assert.equal(w.repair.rendered, false);
  } finally { w.restore(); }
});

test("the panel's own brush is tracked before its button is pressed, and put away", async () => {
  const w = decorWorld();
  try {
    const press = w.hand.click;
    let before = null;
    w.hand.click = async (sel) => { if (sel === BRUSH) before = [...w.tracked]; return press(sel); };
    await DECORATIONS_STEPS[6].show(w.hand, w.ctx);
    assert.ok(before, 'the brush button was pressed');
    assert.ok(clicksOf(w).includes(BRUSH) && w.log.some(([n, type]) => n === 'view' && type === 'pointerdown'), 'strokes in the meadow');
    assert.equal(w.state.bar, false, 'put away by the step');
    // What the runner held before the press puts away a bar that came after it.
    w.state.bar = true;
    for (const c of before) await c.close?.();
    assert.equal(w.state.bar, false, 'a closer is with the runner before the brush button is pressed');
  } finally { w.restore(); }
});

test('the brush bar is put away when Stop cuts a stroke', async () => {
  const w = decorWorld();
  try {
    let n = 0;
    w.hand.pause = async () => { if (w.state.bar && ++n === 12) throw new Error('stopped'); };
    await assert.rejects(DECORATIONS_STEPS[1].show(w.hand, w.ctx), /stopped/);
    assert.equal(w.state.bar, false, 'the step put its bar away by its close button');
    const closers = w.tracked.filter((t) => typeof t?.close === 'function');
    assert.equal(closers.length, 1, 'one closer with the runner');
    w.state.bar = true;
    for (const c of closers) await c.close();
    assert.equal(w.state.bar, false);
  } finally { w.restore(); }
});

test('off the practice scene nothing touches the map, the brush, the panel or a scene', async () => {
  const w = decorWorld();
  try {
    w.canvas.scene = { id: 'the-gms-own', update: async () => { throw new Error("the GM's scene is never written"); } };
    for (const s of DECORATIONS_STEPS) {
      const from = w.did.length;
      await s.show(w.hand, w.ctx);
      assert.ok(w.did.slice(from).some(([n, ms]) => n === 'pause' && ms >= 2000), 'the caption still gets its moment');
    }
    assert.equal(w.canvas.app.view.dispatched.length, 0, 'no gesture');
    const clicks = clicksOf(w);
    assert.ok(!clicks.includes(TOOL) && !clicks.includes(BRUSH), 'the brush is never taken out');
    assert.ok(!w.calls.some(([n]) => n === 'breakDecor'), 'nothing broken');
    assert.equal(w.keys.length, 0, 'no key');
    assert.deepEqual(w.made, []);
    assert.deepEqual(w.deleted, []);
  } finally { w.restore(); }
});

test('each step starts from the same meadow, and what the brush laid outside it goes', async () => {
  const w = decorWorld({ values: { mapMaking: true, toolDecorate: true } });
  try {
    await DECORATIONS_STEPS[0].show(w.hand, w.ctx);
    const [meadow] = w.meadows();
    await meadow.update({ 'flags.animater.decor.density': 1.2, 'flags.animater.decor.scale': 1.4, 'flags.animater.decor.height': 1.3, 'flags.animater.decor.where': 'cave',
      'flags.animater.decor.canBreak': true, 'flags.animater.decor.kinds.rock.off': true, 'flags.animater.decor.brushed': [{ kind: 'oak', x: 1, y: 1 }], 'flags.animater.decorBroken': ['oak:1'] });
    await w.scene.createEmbeddedDocuments('Region', [{ name: 'Decorations', flags: { animater: { decor: { on: true, brushed: [{ kind: 'oak' }] } } } }, { name: 'The GM\'s weather', flags: { animater: { weather: 'rain' } } }]);
    await DECORATIONS_STEPS[1].show(w.hand, w.ctx);
    const decor = meadow.flags.animater.decor;
    assert.deepEqual([decor.on, decor.where, decor.density, decor.scale, decor.height, decor.canBreak, decor.kinds.rock.off, decor.brushed.length], [true, 'surface', 0.6, 1, 1, false, false, 0]);
    assert.deepEqual(meadow.flags.animater.decorBroken, []);
    assert.deepEqual(w.scene.regions.map((r) => r.name).sort(), ['Animater practice meadow', 'The GM\'s weather'], 'the painted decorations went, other regions stayed');
    assert.equal(w.meadows().length, 1);
  } finally { w.restore(); }
});

test('a step cut with Lift picked leaves Lay: the meadow brush never presses the map while Lift is remembered', async () => {
  const w = decorWorld();
  const before = rememberedChoices();
  try {
    // Next right after the Lift click: the step's next pause throws out of it.
    const pause = w.hand.pause;
    let cut = false;
    w.hand.pause = async (ms) => { if (!cut && w.log.some(([n, s]) => n === 'click' && s === LIFT)) { cut = true; throw new Error('next'); } return pause(ms); };
    await assert.rejects(DECORATIONS_STEPS[4].show(w.hand, w.ctx), /next/);
    assert.ok(cut, 'cut after Lift was picked');
    assert.equal(brushChoices().lift, false, "the step's finally put Lay back");
    // Even with Lift left remembered (a late finally that no longer counts), step 7 turns it off before its strokes.
    setBrushLift(true);
    const from = w.log.length;
    await DECORATIONS_STEPS[6].show(w.hand, w.ctx);
    const downs = w.log.slice(from).filter(([n, type]) => n === 'view' && type === 'pointerdown');
    assert.ok(downs.length >= 2, 'the meadow was stroked');
    assert.ok(downs.every(([, , , lift]) => lift === false), 'no press on the map while Lift is remembered');
  } finally { restoreChoices(before); w.restore(); }
});

test('a stroke is refused while Lift is remembered', async () => {
  const w = decorWorld();
  const before = rememberedChoices();
  try {
    // Lift picked mid-step by something the chapter did not see: the bar steps lay nothing.
    w.hand.click = ((press) => async (sel) => { await press(sel); if (sel.startsWith(BAR)) setBrushLift(true); })(w.hand.click);
    await DECORATIONS_STEPS[1].show(w.hand, w.ctx);
    assert.ok(!w.log.some(([n, type]) => n === 'view' && type === 'pointerdown'), 'no press while Lift is remembered');
  } finally { restoreChoices(before); w.restore(); }
});

test('the break uses the keys this screen can break when the debug api lists them', async () => {
  const w = decorWorld();
  try {
    w.game.modules.get('animater').api.debug.decorBreakable = (id) => { w.calls.push(['decorBreakable', id]); return ['bush:3']; };
    await DECORATIONS_STEPS[6].show(w.hand, w.ctx);
    const [meadow] = w.meadows();
    assert.ok(w.calls.some(([n, id, key]) => n === 'breakDecor' && id === meadow.id && key === 'bush:3'));
    assert.ok(!w.calls.some(([n]) => n === 'decorKeys'), 'decorKeys only as the fallback');
  } finally { w.restore(); }
});

// ---- the attributes the chapter finds the region panel's Decorations buttons by (ui/region-panel-sections.mjs)
const fakeDom = () => {
  const make = (tag) => ({
    tagName: tag.toUpperCase(), className: '', textContent: '', children: [], attrs: {}, listeners: {}, style: {}, dataset: {}, value: '', type: '',
    append(...k) { for (const c of k) if (c && typeof c === 'object') { this.children.push(c); c.parent = this; } },
    setAttribute(k, v) { this.attrs[k] = String(v); }, addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); },
  });
  return { createElement: make };
};
const walk = function* (n) { yield n; for (const c of n.children ?? []) yield* walk(c); };

test('the Decorations section marks its brush and repair buttons', async () => {
  await withGlobals({ document: fakeDom() }, async () => {
    const { SECTIONS } = await import('../../scripts/ui/region-panel-sections.mjs');
    const doc = { id: 'r1', parent: { flags: { animater: { breakableProps: true } } } };
    const own = { decor: { on: true, where: 'surface', canBreak: true, kinds: { rock: { size: 1, amount: 1 } } } };
    const brushed = [], repaired = [];
    const parts = SECTIONS.decor({ doc, own, kind: 'ground', act() {}, brush: (d) => brushed.push(d), repairDecor: (d) => repaired.push(d) });
    const all = parts.flatMap((p) => [...walk(p)]);
    const paint = all.filter((n) => 'data-decor-brush' in n.attrs), mend = all.filter((n) => 'data-decor-repair' in n.attrs);
    assert.equal(paint.length, 1, 'Paint or rub out here');
    assert.equal(paint[0].textContent, 'Paint or rub out here');
    assert.equal(mend.length, 1, 'Repair decorations');
    assert.equal(mend[0].textContent, 'Repair decorations');
    paint[0].listeners.click[0](); mend[0].listeners.click[0]();
    assert.deepEqual([brushed, repaired], [[doc], [doc]]);
  });
});

// Seen live: trees laid at the bar's top edge, half behind it, the tokens gone off the top of the screen.
test('a bar step frames what it lays with the tokens before its strokes', async () => {
  const w = decorWorld();
  const log = [];
  w.canvas.animatePan = async (t) => { log.push(['pan', t]); };
  const view = w.canvas.app.view, dispatch = view.dispatchEvent.bind(view);
  view.dispatchEvent = (e) => { if (e.type === 'pointerdown') log.push(['down', e]); return dispatch(e); };
  try {
    await DECORATIONS_STEPS[1].show(w.hand, w.ctx);
    const firstDown = log.findIndex(([k]) => k === 'down');
    assert.ok(firstDown > 0, 'a stroke went out');
    // The stage's frame, then the step's own look at the strokes and the tokens before the first press.
    const pans = log.slice(0, firstDown).filter(([k]) => k === 'pan');
    assert.ok(pans.length >= 2, 'framed before the stroke');
    assert.ok(Number.isFinite(pans.at(-1)[1].scale), 'at a zoom that fits them');
  } finally { w.restore(); }
});
